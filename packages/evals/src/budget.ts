// Dry-run planning and the cost guard. Everything here is an ESTIMATE made
// without calling any API: token counts use a chars/4 heuristic and a fixed
// number of model turns per run. Real usage is recorded per run from the API's
// own `usage` field; the runner also stops starting runs once recorded usage
// costs more than the budget (see runner.ts).
//
// Both transports are estimated the same way. With the MCP connector,
// Anthropic runs the tool loop server-side, but every internal model turn still
// re-reads the whole context and is billed for it, exactly as when the client
// runs the loop. Output is budgeted at the configured max_tokens on every turn
// (the worst case), so the guard errs high, never low.
import type { ToolDefinition } from "@agent-ready/contracts";
import type { Condition, EvalPrompt } from "./types.ts";

/**
 * USD per million tokens, copied from Anthropic's published price list as
 * cached in the claude-api skill on 2026-11-03. Verify before relying on it.
 * A model missing here cannot be budgeted, so a real run refuses to start.
 */
export const PRICES_USD_PER_MTOK: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};

export interface PlanAssumptions {
  /** Model turns per run: each tool round adds one, plus the final answer. Each turn re-reads the context. */
  turns_per_run: number;
  /** Tokens one tool result adds to the context. */
  tokens_per_tool_result: number;
  /** max_tokens sent with each request. Output is budgeted at this on every turn. */
  max_tokens: number;
}

/** Default max_tokens per request for eval runs (answers are short; thinking needs room). */
export const DEFAULT_MAX_TOKENS = 8000;

export const defaultAssumptions = (maxTokens: number = DEFAULT_MAX_TOKENS): PlanAssumptions => ({
  turns_per_run: 5,
  tokens_per_tool_result: 1500,
  max_tokens: maxTokens,
});

export interface RunPlan {
  model: string;
  prompts: number;
  repeats: number;
  conditions: Condition[];
  runs: number;
  model_turns: number;
  estimated_input_tokens: number;
  /** Worst case: max_tokens on every turn. */
  max_output_tokens: number;
  /** null when the model has no entry in PRICES_USD_PER_MTOK. */
  max_cost_usd: number | null;
  assumptions: PlanAssumptions;
}

export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);

export function costUsd(model: string, usage: { input_tokens: number; output_tokens: number }): number | null {
  const price = PRICES_USD_PER_MTOK[model];
  return price ? (usage.input_tokens * price.input + usage.output_tokens * price.output) / 1e6 : null;
}

export function planRun(opts: {
  model: string;
  prompts: EvalPrompt[];
  repeats: number;
  conditions: Condition[];
  systemPrompt: string;
  tools: ToolDefinition[];
  assumptions: PlanAssumptions;
}): RunPlan {
  const a = opts.assumptions;
  const fixed = estimateTokens(opts.systemPrompt) + estimateTokens(JSON.stringify(opts.tools));
  const runsPerPrompt = opts.repeats * opts.conditions.length;
  let input = 0;
  for (const p of opts.prompts) {
    const base = fixed + estimateTokens(p.text) + 50;
    // Turn t re-reads everything before it: t tool results and t earlier outputs.
    let perRun = 0;
    for (let t = 0; t < a.turns_per_run; t++) perRun += base + t * (a.tokens_per_tool_result + a.max_tokens);
    input += perRun * runsPerPrompt;
  }
  const runs = opts.prompts.length * runsPerPrompt;
  const turns = runs * a.turns_per_run;
  const output = turns * a.max_tokens;
  const cost = costUsd(opts.model, { input_tokens: input, output_tokens: output });
  return {
    model: opts.model,
    prompts: opts.prompts.length,
    repeats: opts.repeats,
    conditions: opts.conditions,
    runs,
    model_turns: turns,
    estimated_input_tokens: input,
    max_output_tokens: output,
    max_cost_usd: cost === null ? null : Math.round(cost * 100) / 100,
    assumptions: a,
  };
}

/** Returns a reason to refuse, or null if the run may start. */
export function budgetRefusal(plan: RunPlan, budgetUsd: number | undefined): string | null {
  if (budgetUsd === undefined || Number.isNaN(budgetUsd)) {
    return "No budget set. Pass --budget-usd or set EVALS_BUDGET_USD.";
  }
  if (plan.max_cost_usd === null) {
    return `No price for model ${plan.model} in PRICES_USD_PER_MTOK, so the run cannot be budgeted.`;
  }
  if (plan.max_cost_usd > budgetUsd) {
    return `Worst-case cost $${plan.max_cost_usd.toFixed(2)} is above the budget of $${budgetUsd.toFixed(2)}. Lower --max-tokens, --repeats or --limit, or raise the budget.`;
  }
  return null;
}

export function formatPlan(plan: RunPlan): string {
  const a = plan.assumptions;
  return [
    `Model:              ${plan.model}`,
    `Prompts:            ${plan.prompts}`,
    `Runs per prompt:    ${plan.repeats} x ${plan.conditions.length} condition(s) (${plan.conditions.join(", ")})`,
    `Total runs:         ${plan.runs}`,
    `Model turns:        ${plan.model_turns} (${a.turns_per_run} per run; each re-reads the context)`,
    `Est. input tokens:  ${plan.estimated_input_tokens.toLocaleString("en-GB")}`,
    `Max output tokens:  ${plan.max_output_tokens.toLocaleString("en-GB")} (max_tokens ${a.max_tokens} on every turn)`,
    `Worst-case cost:    ${plan.max_cost_usd === null ? "unknown (model not in price table)" : `$${plan.max_cost_usd.toFixed(2)}`}`,
    `Assumptions:        chars/4 tokens; ${a.tokens_per_tool_result} tokens per tool result; prices copied 2026-11-03`,
  ].join("\n");
}
