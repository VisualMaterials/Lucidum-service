// Deterministic grading. No LLM-as-judge (out of scope in spec 03).
//
// Selection: the system prompt asks the model to end its answer with one line
//   RECOMMENDED: <comma-separated product ids>   or   RECOMMENDED: none
// A run passes selection when it recommends at least one product and every
// recommended id is in the prompt's acceptable set, or when it recommends
// nothing and the prompt allows that. A missing RECOMMENDED line fails.
//
// Parsing is lenient about decoration: only product ids (nf-<digits>) are read
// from the line, so "nf-001.", "nf-001 (women's cut)" or "`nf-001`" all give
// ["nf-001"]. A line whose first word is "none" means no recommendation,
// whatever follows. A line with neither ids nor "none" is unparseable and fails.
import type { ArgMatcher, EvalPrompt, ExpectedToolCall, Grade, ToolCallRecord, Transcript } from "./types.ts";

const RECOMMENDED_LINE = /^\s*\**RECOMMENDED\**\s*:\s*(.*)$/im;

const PRODUCT_ID = /\bnf-\d+\b/gi;

/**
 * Product ids on the last RECOMMENDED line: [] for "none", null if there is no
 * such line or it names neither a product id nor "none".
 */
export function parseRecommended(answer: string): string[] | null {
  const lines = answer.split("\n").filter((l) => RECOMMENDED_LINE.test(l));
  const last = lines.at(-1);
  if (last === undefined) return null;
  const body = (RECOMMENDED_LINE.exec(last)?.[1] ?? "").replace(/[`*_"'[\]]/g, " ").trim();
  if (/^none\b/i.test(body)) return [];
  const ids = [...new Set((body.match(PRODUCT_ID) ?? []).map((id) => id.toLowerCase()))];
  return ids.length > 0 ? ids : null;
}

function getPath(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as never)[k] : undefined), obj);
}

function argMatches(value: unknown, m: ArgMatcher): boolean {
  if (typeof m === "object") return typeof value === "string" && new RegExp(m.pattern).test(value);
  return value === m;
}

function matchesOne(call: ToolCallRecord, e: Pick<ExpectedToolCall, "tool" | "args">): boolean {
  const names: string[] = Array.isArray(e.tool) ? e.tool : [e.tool];
  if (!names.includes(call.name)) return false;
  return Object.entries(e.args ?? {}).every(([k, m]) => argMatches(getPath(call.input, k), m));
}

export function callSatisfies(call: ToolCallRecord, expected: ExpectedToolCall): boolean {
  return matchesOne(call, expected) || (expected.or ?? []).some((alt) => matchesOne(call, alt));
}

function errorsByCode(calls: ToolCallRecord[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const c of calls) {
    if (!c.is_error) continue;
    const code = (c.output as { error?: { code?: unknown } } | null)?.error?.code;
    const key = typeof code === "string" ? code : "UNPARSED";
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

export function gradeRun(prompt: EvalPrompt, t: Transcript): Grade {
  const parsed = t.error ? null : parseRecommended(t.final_answer);
  const recommended = parsed ?? [];
  const acceptable = new Set(prompt.expected.acceptable);
  let selection_pass = false;
  if (parsed !== null) {
    selection_pass =
      recommended.length === 0 ? prompt.expected.allow_none : recommended.every((id) => acceptable.has(id));
  }
  const patterns = prompt.answer_patterns ?? [];
  return {
    recommended,
    selection_pass,
    tool_calls: t.tool_calls.length,
    tool_call_errors: t.tool_calls.filter((c) => c.is_error).length,
    tool_call_errors_by_code: errorsByCode(t.tool_calls),
    expected_tools_pass: prompt.expected_tool_calls.every((e) => t.tool_calls.some((c) => callSatisfies(c, e))),
    answer_patterns_pass:
      patterns.length === 0 ? null : !t.error && patterns.every((p) => new RegExp(p, "i").test(t.final_answer)),
    run_error: t.error !== null,
    api_error: t.error !== null && t.error !== "refusal",
  };
}
