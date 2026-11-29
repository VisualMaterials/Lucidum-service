// Dry-run planning and the cost guard. Everything here is an ESTIMATE made
// without calling any API: token counts use a chars/4 heuristic and a fixed
// allowance per tool round trip. Real usage is recorded per run from the API's
// own `usage` field and reported separately.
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
  /** API requests per run. 1 with the MCP connector (Anthropic runs the tool loop); more with local tools. */
  requests_per_run: number;
  /** Tool round trips per run (each adds a tool result to the context). */
  tool_rounds_per_run: number;
  /** Tokens added to the context by one tool result. */
  tokens_per_tool_result: number;
  /** Output tokens per request, including thinking. */
  output_tokens_per_request: number;
}

export const DEFAULT_ASSUMPTIONS: Record<"mcp" | "local", PlanAssumptions> = {
  mcp: { requests_per_run: 1, tool_rounds_per_run: 4, tokens_per_tool_result: 1500, output_tokens_per_request: 3000 },
  local: { requests_per_run: 5, tool_rounds_per_run: 4, tokens_per_tool_result: 1500, output_tokens_per_request: 800 },
};

export interface RunPlan {
  model: string;
  prompts: number;
  repeats: number;
  conditions: Condition[];
  runs: number;
  api_requests: number;
  estimated_input_tokens: number;
  estimated_output_tokens: number;
  /** null when the model has no entry in PRICES_USD_PER_MTOK. */
  estimated_cost_usd: number | null;
  assumptions: PlanAssumptions;
}

export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);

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
    // Each later request in a run re-sends earlier tool results and output.
    let perRun = 0;
    for (let r = 0; r < a.requests_per_run; r++) {
      const roundsSoFar = a.requests_per_run === 1 ? a.tool_rounds_per_run : Math.min(r, a.tool_rounds_per_run);
      perRun += base + roundsSoFar * (a.tokens_per_tool_result + a.output_tokens_per_request);
    }
    input += perRun * runsPerPrompt;
  }
  const runs = opts.prompts.length * runsPerPrompt;
  const requests = runs * a.requests_per_run;
  const output = requests * a.output_tokens_per_request;
  const price = PRICES_USD_PER_MTOK[opts.model];
  return {
    model: opts.model,
    prompts: opts.prompts.length,
    repeats: opts.repeats,
    conditions: opts.conditions,
    runs,
    api_requests: requests,
    estimated_input_tokens: input,
    estimated_output_tokens: output,
    estimated_cost_usd: price ? round2((input * price.input + output * price.output) / 1e6) : null,
    assumptions: a,
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Returns a reason to refuse, or null if the run may start. */
export function budgetRefusal(plan: RunPlan, budgetUsd: number | undefined): string | null {
  if (budgetUsd === undefined || Number.isNaN(budgetUsd)) {
    return "No budget set. Pass --budget-usd or set EVALS_BUDGET_USD.";
  }
  if (plan.estimated_cost_usd === null) {
    return `No price for model ${plan.model} in PRICES_USD_PER_MTOK, so the run cannot be budgeted.`;
  }
  if (plan.estimated_cost_usd > budgetUsd) {
    return `Estimated cost $${plan.estimated_cost_usd.toFixed(2)} is above the budget of $${budgetUsd.toFixed(2)}.`;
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
    `API requests:       ${plan.api_requests} (${a.requests_per_run} per run)`,
    `Est. input tokens:  ${plan.estimated_input_tokens.toLocaleString("en-GB")}`,
    `Est. output tokens: ${plan.estimated_output_tokens.toLocaleString("en-GB")}`,
    `Est. cost (USD):    ${plan.estimated_cost_usd === null ? "unknown (model not in price table)" : `$${plan.estimated_cost_usd.toFixed(2)}`}`,
    `Assumptions:        chars/4 tokens; ${a.tool_rounds_per_run} tool rounds/run at ${a.tokens_per_tool_result} tokens each; ${a.output_tokens_per_request} output tokens/request`,
  ].join("\n");
}
