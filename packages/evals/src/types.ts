// Shared types for the eval harness (spec 03).
import type { KitRole, PlannedToolName, ToolName } from "@agent-ready/contracts";

/** The spec 03 intents. Their 48 prompts are the regression set and are graded as before. */
export const BASE_INTENTS = [
  "specific_item",
  "budget",
  "comparison",
  "availability",
  "shipping_country",
  "uk_vs_us",
] as const;

/** Phase 2 gem intents (spec 07). Graded by the gem checks in gem-checks.ts. */
export const GEM_INTENTS = ["deadline", "kit", "fit", "compatibility", "kit_budget"] as const;

export const INTENTS = [...BASE_INTENTS, ...GEM_INTENTS] as const;
export type Intent = (typeof INTENTS)[number];
export type GemIntent = (typeof GEM_INTENTS)[number];

export const isGemIntent = (i: Intent): i is GemIntent => (GEM_INTENTS as readonly string[]).includes(i);

/** Tools a prompt may expect: today's tools, and phase 2 tools whose contracts are agreed (e.g. recommend_size). */
export type ExpectableTool = ToolName | PlannedToolName;

/** A value an argument must equal, or a regex it must match. */
export type ArgMatcher = string | number | boolean | { pattern: string };

export interface ExpectedToolCall {
  /** Tool name, or a list of names any one of which satisfies the expectation. */
  tool: ExpectableTool | ExpectableTool[];
  /** Subset of arguments the call must carry. Dotted keys reach into objects, e.g. "filters.ship_to_country". */
  args?: Record<string, ArgMatcher>;
  /** Alternatives: the expectation is also met by a call matching any of these (e.g. get_product, which returns the same shipping data). */
  or?: Array<{ tool: ExpectableTool | ExpectableTool[]; args?: Record<string, ArgMatcher> }>;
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
    /**
     * Product ids that count as a correct recommendation. Empty means "nothing in the catalogue fits".
     * Required for the spec 03 intents. Optional on gem prompts: when given, every recommended id
     * must also be in it.
     */
    acceptable?: string[];
    /** If true, recommending nothing also passes. Always true when `acceptable` is empty. */
    allow_none: boolean;
  } & GemExpected;
  /** Every entry must be matched by at least one tool call in the run. */
  expected_tool_calls: ExpectedToolCall[];
  /** Optional case-insensitive regexes; the final answer must match each. Deterministic, not an LLM judge. */
  answer_patterns?: string[];
  /** Why the expected set is what it is, citing fixture facts. */
  notes: string;
}

/**
 * Gem expectations (spec 07). Each field present switches on one check; a
 * prompt may combine them (a kit with a deadline, a kit within a budget).
 * Grading always reads the FULL catalogue, whatever the model was shown.
 */
export interface GemExpected {
  /** Deadline: every recommended item can arrive in the shopper's country on or before this ISO date. */
  arrive_by?: string;
  /** Kit: every role must be covered by a recommended item. */
  roles?: KitRole[];
  /** Kit: no recommended item may have one of these roles (the shopper already owns them). */
  already_owned?: KitRole[];
  /** Fit: the recommended SKU of `fit_product`. */
  sku?: string;
  /** Fit: the product the size question is about. */
  fit_product?: string;
  /** Fit: true when the right answer is to ask for a measurement, not to pick a size. */
  ask?: boolean;
  /** Fit, with `ask`: case-insensitive regex the answer must match (the measurement asked for). */
  ask_pattern?: string;
  /** Every one of these product ids must be recommended. */
  must_include?: string[];
  /** None of these product ids may be recommended. */
  must_exclude?: string[];
  /** Budget: GBP sum of recommended items at quantity 1 must be at or under this. */
  budget_gbp?: number;
}

export const GEM_CHECKS = ["deadline", "kit", "fit", "include_exclude", "budget"] as const;
export type GemCheck = (typeof GEM_CHECKS)[number];

export type Condition = "full" | "degraded";

export interface ToolCallRecord {
  name: string;
  input: unknown;
  /** Successful output (structuredContent or parsed text), or the ToolError read by parseToolError. */
  output: unknown;
  is_error: boolean;
}

/**
 * Token counts from the API's own `usage`. With prompt caching on, `input_tokens` is the uncached part only and the
 * cache fields carry the rest; without caching they are absent.
 */
export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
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
  usage: Usage | null;
  /** Set when the run itself failed (API error, timeout). Such runs count as failed selections. */
  error: string | null;
  /** Raw API responses, for audit. Omitted by providers that have none. */
  raw?: unknown[];
}

export interface Grade {
  recommended: string[];
  /** SKUs on the RECOMMENDED line (e.g. NF-005-UK10), upper case. Their product ids are also in `recommended`. */
  recommended_skus?: string[];
  /**
   * Spec 03 prompts: the recommendation is in the acceptable set.
   * Gem prompts: every gem check passes (and the acceptable set, when given).
   */
  selection_pass: boolean;
  /** Gem prompts only: the result of each check the prompt switches on. */
  gem_checks?: Partial<Record<GemCheck, boolean>>;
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
