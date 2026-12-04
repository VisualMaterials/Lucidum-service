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
//
// Gem prompts (spec 07) may name SKUs as well as ids (`RECOMMENDED: NF-005-UK10, nf-017`):
// a SKU counts as its product id for selection, and the SKU itself is kept for
// the fit, deadline and budget checks in gem-checks.ts.
import { type GemContext, gemChecks } from "./gem-checks.ts";
import {
  type ArgMatcher,
  type EvalPrompt,
  type ExpectedToolCall,
  type Grade,
  isGemIntent,
  type ToolCallRecord,
  type Transcript,
} from "./types.ts";

const RECOMMENDED_LINE = /^\s*\**RECOMMENDED\**\s*:\s*(.*)$/im;

const PRODUCT_ID = /\bnf-\d+\b/gi;
const SKU = /\bnf-\d+-[a-z0-9]+\b/gi;

function recommendedBody(answer: string): string | null {
  const lines = answer.split("\n").filter((l) => RECOMMENDED_LINE.test(l));
  const last = lines.at(-1);
  if (last === undefined) return null;
  return (RECOMMENDED_LINE.exec(last)?.[1] ?? "").replace(/[`*_"'[\]]/g, " ").trim();
}

/**
 * Product ids on the last RECOMMENDED line: [] for "none", null if there is no
 * such line or it names neither a product id nor "none". A SKU gives its product id.
 */
export function parseRecommended(answer: string): string[] | null {
  const body = recommendedBody(answer);
  if (body === null) return null;
  if (/^none\b/i.test(body)) return [];
  const ids = [...new Set((body.match(PRODUCT_ID) ?? []).map((id) => id.toLowerCase()))];
  return ids.length > 0 ? ids : null;
}

/** SKUs on the last RECOMMENDED line, upper case; [] when it names none. */
export function parseRecommendedSkus(answer: string): string[] {
  const body = recommendedBody(answer);
  if (body === null || /^none\b/i.test(body)) return [];
  return [...new Set((body.match(SKU) ?? []).map((s) => s.toUpperCase()))];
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

/**
 * Grade one run. `gem` is needed for gem prompts (spec 07); the spec 03 prompts
 * are graded exactly as before without it.
 */
export function gradeRun(prompt: EvalPrompt, t: Transcript, gem?: GemContext): Grade {
  const parsed = t.error ? null : parseRecommended(t.final_answer);
  const recommended = parsed ?? [];
  const isGem = isGemIntent(prompt.intent);
  const acceptable = new Set(prompt.expected.acceptable ?? []);
  let selection_pass = false;
  if (parsed !== null) {
    selection_pass =
      recommended.length === 0
        ? prompt.expected.allow_none
        : // Gem prompts may leave `acceptable` out: then the checks alone decide.
          (isGem && acceptable.size === 0) || recommended.every((id) => acceptable.has(id));
  }
  const skus = parsed === null ? [] : parseRecommendedSkus(t.final_answer);
  let checks: NonNullable<Grade["gem_checks"]> = {};
  if (isGem) {
    if (!gem) throw new Error(`${prompt.id} is a gem prompt; grading it needs a GemContext (catalogue and clock).`);
    checks = gemChecks(prompt, parsed === null ? null : { ids: recommended, skus }, t.final_answer, gem) ?? {};
    selection_pass = parsed !== null && selection_pass && Object.values(checks).every(Boolean);
  }
  const patterns = prompt.answer_patterns ?? [];
  return {
    recommended,
    ...(isGem ? { recommended_skus: skus, gem_checks: checks } : {}),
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
