// Shared types for the eval harness (spec 03).
import type { ToolName } from "@agent-ready/contracts";

export const INTENTS = [
  "specific_item",
  "budget",
  "comparison",
  "availability",
  "shipping_country",
  "uk_vs_us",
] as const;
export type Intent = (typeof INTENTS)[number];

/** A value an argument must equal, or a regex it must match. */
export type ArgMatcher = string | number | boolean | { pattern: string };

export interface ExpectedToolCall {
  /** Tool name, or a list of names any one of which satisfies the expectation. */
  tool: ToolName | ToolName[];
  /** Subset of arguments the call must carry. Dotted keys reach into objects, e.g. "filters.ship_to_country". */
  args?: Record<string, ArgMatcher>;
  /** Alternatives: the expectation is also met by a call matching any of these (e.g. get_product, which returns the same shipping data). */
  or?: Array<{ tool: ToolName | ToolName[]; args?: Record<string, ArgMatcher> }>;
}

/** One line of evals/prompts/*.jsonl. */
export interface EvalPrompt {
  id: string;
  intent: Intent;
  /** What the shopper types. */
  text: string;
  /** ISO 3166-1 alpha-2 country the shopper is in. Given to the model as context. */
  shopper_country: string;
  expected: {
    /** Product ids that count as a correct recommendation. Empty means "nothing in the catalogue fits". */
    acceptable: string[];
    /** If true, recommending nothing also passes. Always true when `acceptable` is empty. */
    allow_none: boolean;
  };
  /** Every entry must be matched by at least one tool call in the run. */
  expected_tool_calls: ExpectedToolCall[];
  /** Optional case-insensitive regexes; the final answer must match each. Deterministic, not an LLM judge. */
  answer_patterns?: string[];
  /** Why the expected set is what it is, citing fixture facts. */
  notes: string;
}

export type Condition = "full" | "degraded";

export interface ToolCallRecord {
  name: string;
  input: unknown;
  /** Successful output (structuredContent or parsed text), or the ToolError read by parseToolError. */
  output: unknown;
  is_error: boolean;
}

/** Everything one model run produced. Written verbatim to the transcripts file. */
export interface Transcript {
  run_id: string;
  condition: Condition;
  prompt_id: string;
  repeat: number;
  model: string;
  provider: string;
  started_at: string;
  tool_calls: ToolCallRecord[];
  final_answer: string;
  stop_reason: string | null;
  usage: { input_tokens: number; output_tokens: number } | null;
  /** Set when the run itself failed (API error, timeout). Such runs count as failed selections. */
  error: string | null;
  /** Raw API responses, for audit. Omitted by providers that have none. */
  raw?: unknown[];
}

export interface Grade {
  recommended: string[];
  selection_pass: boolean;
  tool_calls: number;
  /** Calls that returned isError, of any code. */
  tool_call_errors: number;
  /** Error count per ToolError code ("UNPARSED" when the error text was not a ToolError). */
  tool_call_errors_by_code: Record<string, number>;
  expected_tools_pass: boolean;
  /** null when the prompt has no answer_patterns. */
  answer_patterns_pass: boolean | null;
  run_error: boolean;
  /**
   * The run failed for a reason outside the model's answer (connection error,
   * timeout, API error). A refusal is the model's own answer and does not count.
   * Any such run makes the report INCOMPLETE.
   */
  api_error: boolean;
}

export interface GradedRun {
  prompt_id: string;
  intent: Intent;
  condition: Condition;
  repeat: number;
  grade: Grade;
  /** "<file relative to repo root>#<line number>" of the transcript this grade came from. */
  transcript_ref: string;
}
