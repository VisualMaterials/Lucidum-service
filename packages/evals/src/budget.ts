// Dry-run planning and the cost guard. Everything here is an ESTIMATE made
// without calling any API: token counts use a chars/4 heuristic and a fixed
// number of model turns per run. Real usage is recorded per run from the API's
// own `usage` field; the runner also stops starting runs once recorded usage
// costs more than the budget (see runner.ts).
//
// Both transports are estimated the same way. With the MCP connector,
// Anthropic runs the tool loop server-side, but every internal model turn still
// re-reads the whole context and is billed for it, exactly as when the client
// runs the loop. By default output is budgeted at the configured max_tokens on
// every turn (the worst case), so the guard errs high, never low.
//
// --assume-output-tokens lets the guard use a measured output size per turn
// instead (e.g. from an earlier run's recorded usage). The estimate is then no
// longer a worst case; the worst case is still computed and printed, and the
// runner's stop on recorded usage still applies.
import type { ToolDefinition } from "@agent-ready/contracts";
import type { Condition, EvalPrompt, Usage } from "./types.ts";

/**
 * USD per million tokens, copied from Anthropic's published price list as
 * cached in the claude-api skill on 2026-11-03. Verify before relying on it.
 * A model missing here cannot be budgeted, so a real run refuses to start.
 */
export const PRICES_USD_PER_MTOK: Record<string, { input: number; output: number; cache_read?: number }> = {
  "claude-opus-5-5": { input: 4, output: 20, cache_read: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cache_read: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};

/** A 5-minute cache write costs 1.25x the input price (same source and date as the table above). */
export const CACHE_WRITE_MULTIPLIER = 1.25;

export interface PlanAssumptions {
  /** Model turns per run: each tool round adds one, plus the final answer. Each turn re-reads the context. */
  turns_per_run: number;
  /** Tokens one tool result adds to the context. */
  tokens_per_tool_result: number;
  /** max_tokens sent with each request: the most one turn can output. */
  max_tokens: number;
  /**
   * Output tokens per turn the estimate assumes. Equal to max_tokens (worst case)
   * unless set from measured usage with --assume-output-tokens.
   */
  assumed_output_tokens: number;
}

/** Default max_tokens per request for eval runs (answers are short; thinking needs room). */
export const DEFAULT_MAX_TOKENS = 8000;

export const defaultAssumptions = (
  maxTokens: number = DEFAULT_MAX_TOKENS,
  assumedOutputTokens: number = maxTokens,
): PlanAssumptions => {
  if (assumedOutputTokens > maxTokens) {
    throw new Error(`--assume-output-tokens (${assumedOutputTokens}) cannot be above --max-tokens (${maxTokens})`);
  }
  return {
    turns_per_run: 5,
    tokens_per_tool_result: 1500,
    max_tokens: maxTokens,
    assumed_output_tokens: assumedOutputTokens,
  };
};

export interface RunPlan {
  model: string;
  prompts: number;
  repeats: number;
  conditions: Condition[];
  runs: number;
  model_turns: number;
  estimated_input_tokens: number;
  /** Output at assumed_output_tokens per turn. */
  estimated_output_tokens: number;
  /** Cost at the assumed output size; what the guard compares with the budget. null when the model has no price. */
  estimated_cost_usd: number | null;
  /** Worst case: max_tokens on every turn. */
  max_output_tokens: number;
  /** Worst-case cost (max_tokens on every turn). null when the model has no entry in PRICES_USD_PER_MTOK. */
  max_cost_usd: number | null;
  /** True when the estimate uses a measured output size rather than max_tokens. */
  uses_assumed_output: boolean;
  assumptions: PlanAssumptions;
}

export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);

export function costUsd(model: string, usage: Usage): number | null {
  const price = PRICES_USD_PER_MTOK[model];
  if (!price) return null;
  const input =
    usage.input_tokens * price.input +
    (usage.cache_creation_input_tokens ?? 0) * price.input * CACHE_WRITE_MULTIPLIER +
    // No cache-read price listed: charge the full input price, so the figure errs high.
    (usage.cache_read_input_tokens ?? 0) * (price.cache_read ?? price.input);
  return (input + usage.output_tokens * price.output) / 1e6;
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
  // Turn t re-reads everything before it: t tool results and t earlier outputs.
  const inputFor = (outputPerTurn: number): number => {
    let input = 0;
    for (const p of opts.prompts) {
      const base = fixed + estimateTokens(p.text) + 50;
      let perRun = 0;
      for (let t = 0; t < a.turns_per_run; t++) perRun += base + t * (a.tokens_per_tool_result + outputPerTurn);
      input += perRun * runsPerPrompt;
    }
    return input;
  };
  const runs = opts.prompts.length * runsPerPrompt;
  const turns = runs * a.turns_per_run;
  const round = (c: number | null) => (c === null ? null : Math.round(c * 100) / 100);
  const worstInput = inputFor(a.max_tokens);
  const worstOutput = turns * a.max_tokens;
  const estInput = inputFor(a.assumed_output_tokens);
  const estOutput = turns * a.assumed_output_tokens;
  return {
    model: opts.model,
    prompts: opts.prompts.length,
    repeats: opts.repeats,
    conditions: opts.conditions,
    runs,
    model_turns: turns,
    estimated_input_tokens: estInput,
    estimated_output_tokens: estOutput,
    estimated_cost_usd: round(costUsd(opts.model, { input_tokens: estInput, output_tokens: estOutput })),
    max_output_tokens: worstOutput,
    max_cost_usd: round(costUsd(opts.model, { input_tokens: worstInput, output_tokens: worstOutput })),
    uses_assumed_output: a.assumed_output_tokens !== a.max_tokens,
    assumptions: a,
  };
}

/** Returns a reason to refuse, or null if the run may start. */
export function budgetRefusal(plan: RunPlan, budgetUsd: number | undefined): string | null {
  if (budgetUsd === undefined || Number.isNaN(budgetUsd)) {
    return "No budget set. Pass --budget-usd or set EVALS_BUDGET_USD.";
  }
  if (plan.estimated_cost_usd === null) {
    return `No price for model ${plan.model} in PRICES_USD_PER_MTOK, so the run cannot be budgeted.`;
  }
  if (plan.estimated_cost_usd > budgetUsd) {
    const what = plan.uses_assumed_output
      ? `Estimated cost $${plan.estimated_cost_usd.toFixed(2)} (at ${plan.assumptions.assumed_output_tokens} output tokens per turn)`
      : `Worst-case cost $${plan.estimated_cost_usd.toFixed(2)}`;
    return `${what} is above the budget of $${budgetUsd.toFixed(2)}. Lower --max-tokens, --repeats or --limit, set --assume-output-tokens from measured usage, or raise the budget.`;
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
    ...(plan.uses_assumed_output
      ? [
          `Estimated cost:     ${plan.estimated_cost_usd === null ? "unknown" : `$${plan.estimated_cost_usd.toFixed(2)}`} (assuming ${a.assumed_output_tokens} output tokens per turn; NOT a worst case; the budget guard uses this)`,
        ]
      : []),
    `Assumptions:        chars/4 tokens; ${a.tokens_per_tool_result} tokens per tool result; prices copied 2026-11-03`,
  ].join("\n");
}
