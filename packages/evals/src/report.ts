// Report writer. Every number in a report is computed from the GradedRun list,
// and every GradedRun points at the transcript line it was graded from, so
// each figure can be traced to a transcript file (spec 03 done criterion 6).
//
// Tool-call error rate (headline): calls that returned INVALID_INPUT, divided
// by all tool calls. INVALID_INPUT means the model sent arguments that fail the
// tool's input schema or name an unknown tool or category, which is what "calls
// the tools correctly" is about. Other codes are reported by count but are not
// in the headline, because they are often the correct outcome: UNSUPPORTED_COUNTRY
// is the right answer to "do you ship X to the US?", and every shipping call
// returns it on the degraded catalogue, which has no shipping data. NOT_FOUND
// usually means a guessed id or SKU, so read it alongside the headline.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  BASE_INTENTS,
  type Condition,
  GEM_CHECKS,
  type GemCheck,
  type GradedRun,
  INTENTS,
  type Intent,
  isGemIntent,
} from "./types.ts";

export type ReportKind = "model-run" | "pipeline-check";

export interface ReportMeta {
  kind: ReportKind;
  model: string;
  provider: string;
  /** e.g. "mcp-connector", "local-tools", "in-process". */
  transport: string;
  /** What served the tools, e.g. "real (@agent-ready/server createServer, in process)". */
  server: string;
  /** MCP server URL used for each condition; null when the tools ran in-process. */
  server_urls: Partial<Record<Condition, string>> | null;
  date: string; // YYYY-MM-DD
  run_id: string;
  prompt_count: number;
  runs_per_prompt: number;
  conditions: Condition[];
  transcript_files: string[];
  usage_total: { input_tokens: number; output_tokens: number } | null;
  /** Set when the run stopped before every job ran (e.g. the budget was reached). */
  stopped_early: string | null;
  /** The fixed clock (CLOCK_FIXED) arrival dates were computed from, for gem runs. */
  clock_fixed?: string | null;
}

export interface Spread {
  /** Selection rate of each repeat, in repeat order. */
  per_repeat: number[];
  mean: number;
  min: number;
  max: number;
  /** Sample standard deviation across repeats; 0 with one repeat. */
  sd: number;
}

export interface GroupStats {
  runs: number;
  selection_passes: number;
  /** null when the group has no runs (e.g. an intent left out by --limit). */
  selection: Spread | null;
  expected_tools_rate: number | null;
  answer_patterns_rate: number | null;
  run_errors: number;
}

export interface ConditionStats {
  overall: GroupStats;
  by_intent: Record<Intent, GroupStats>;
  tool_calls: number;
  /** Headline: INVALID_INPUT errors / tool_calls. null when no tools were called. See the header comment. */
  tool_call_error_rate: number | null;
  invalid_input_errors: number;
  /** Every isError result, by ToolError code. */
  tool_call_errors_by_code: Record<string, number>;
  /** All isError results / tool_calls, whatever the code. Not a correctness measure. */
  any_error_rate: number | null;
  /** Gem prompts only (spec 07): pass rate of each check over the runs whose prompt switches it on. */
  gem_checks?: Partial<Record<GemCheck, { runs: number; passes: number; rate: number | null }>>;
}

export interface Incomplete {
  /** Runs that failed with an API error (not refusals), by condition. */
  failed_runs: number;
  total_runs: number;
  by_condition: Partial<Record<Condition, number>>;
  /** Error messages and how often each occurred. */
  errors: Record<string, number>;
  message: string;
}

export interface Report {
  /** Present on pipeline checks: says the numbers are from a scripted baseline, not a model. */
  notice?: string;
  /**
   * Set when any run failed with an API error. Those runs count as failed
   * selections in the rates, so the rates are not valid results.
   */
  incomplete: Incomplete | null;
  meta: ReportMeta;
  /** How the tool-call error rate is defined. */
  definitions: { tool_call_error_rate: string };
  results: Partial<Record<Condition, ConditionStats>>;
  /** full minus degraded mean selection rate, in percentage points (null where either side has no runs). */
  difference_pp: { overall: number | null; by_intent: Record<Intent, number | null> } | null;
  limitations: string;
  scope: string;
  runs: GradedRun[];
}

export const TOOL_CALL_ERROR_RATE_DEFINITION =
  "Tool calls that returned INVALID_INPUT (arguments failing the input schema, or an unknown tool or category), divided by all tool calls. Other error codes are counted separately in tool_call_errors_by_code: UNSUPPORTED_COUNTRY is often the correct answer, and NOT_FOUND usually means a guessed id or SKU.";

const ratio = (n: number, d: number): number | null => (d === 0 ? null : n / d);

function spread(runs: GradedRun[], repeats: number[]): Spread | null {
  const per_repeat = repeats
    .map((r) => runs.filter((g) => g.repeat === r))
    .filter((rs) => rs.length > 0)
    .map((rs) => rs.filter((g) => g.grade.selection_pass).length / rs.length);
  if (per_repeat.length === 0) return null;
  const mean = per_repeat.reduce((a, b) => a + b, 0) / per_repeat.length;
  const sd =
    per_repeat.length > 1
      ? Math.sqrt(per_repeat.reduce((a, b) => a + (b - mean) ** 2, 0) / (per_repeat.length - 1))
      : 0;
  return { per_repeat, mean, min: Math.min(...per_repeat), max: Math.max(...per_repeat), sd };
}

function groupStats(runs: GradedRun[], repeats: number[]): GroupStats {
  const withPatterns = runs.filter((g) => g.grade.answer_patterns_pass !== null);
  return {
    runs: runs.length,
    selection_passes: runs.filter((g) => g.grade.selection_pass).length,
    selection: spread(runs, repeats),
    expected_tools_rate: ratio(runs.filter((g) => g.grade.expected_tools_pass).length, runs.length),
    answer_patterns_rate: ratio(withPatterns.filter((g) => g.grade.answer_patterns_pass).length, withPatterns.length),
    run_errors: runs.filter((g) => g.grade.run_error).length,
  };
}

function gemCheckStats(rs: GradedRun[]): Pick<ConditionStats, "gem_checks"> {
  const out: NonNullable<ConditionStats["gem_checks"]> = {};
  for (const check of GEM_CHECKS) {
    const withCheck = rs.filter((g) => g.grade.gem_checks?.[check] !== undefined);
    if (withCheck.length === 0) continue;
    const passes = withCheck.filter((g) => g.grade.gem_checks?.[check] === true).length;
    out[check] = { runs: withCheck.length, passes, rate: ratio(passes, withCheck.length) };
  }
  return Object.keys(out).length === 0 ? {} : { gem_checks: out };
}

/** Throws when there are no runs: an empty report would look like a result. */
export function buildReport(meta: ReportMeta, runs: GradedRun[], runErrors: string[] = []): Report {
  if (runs.length === 0) throw new Error("No runs to report. Nothing was written.");
  const failed = runs.filter((g) => g.grade.api_error);
  const byCondition: Partial<Record<Condition, number>> = {};
  for (const g of failed) byCondition[g.condition] = (byCondition[g.condition] ?? 0) + 1;
  const errorCounts: Record<string, number> = {};
  for (const e of runErrors) if (e !== "refusal") errorCounts[e] = (errorCounts[e] ?? 0) + 1;
  const incomplete: Incomplete | null =
    failed.length === 0
      ? null
      : {
          failed_runs: failed.length,
          total_runs: runs.length,
          by_condition: byCondition,
          errors: errorCounts,
          message:
            `INCOMPLETE: ${failed.length} of ${runs.length} runs failed with an API error (` +
            Object.entries(byCondition)
              .map(([c, n]) => `${c}: ${n}`)
              .join(", ") +
            "). Those runs count as failed selections below, so these rates are not valid results. " +
            "Fix the cause (network, sleep, rate limits) and rerun before citing any number.",
        };
  const results: Partial<Record<Condition, ConditionStats>> = {};
  for (const c of meta.conditions) {
    const rs = runs.filter((g) => g.condition === c);
    const repeats = [...new Set(rs.map((g) => g.repeat))].sort((a, b) => a - b);
    const calls = rs.reduce((a, g) => a + g.grade.tool_calls, 0);
    const byCode: Record<string, number> = {};
    for (const g of rs) {
      for (const [code, n] of Object.entries(g.grade.tool_call_errors_by_code)) byCode[code] = (byCode[code] ?? 0) + n;
    }
    const allErrors = rs.reduce((a, g) => a + g.grade.tool_call_errors, 0);
    const invalid = byCode.INVALID_INPUT ?? 0;
    results[c] = {
      overall: groupStats(rs, repeats),
      by_intent: Object.fromEntries(
        INTENTS.map((i) => [
          i,
          groupStats(
            rs.filter((g) => g.intent === i),
            repeats,
          ),
        ]),
      ) as Record<Intent, GroupStats>,
      tool_calls: calls,
      tool_call_error_rate: ratio(invalid, calls),
      invalid_input_errors: invalid,
      tool_call_errors_by_code: Object.fromEntries(Object.entries(byCode).sort(([a], [b]) => a.localeCompare(b))),
      any_error_rate: ratio(allErrors, calls),
      ...gemCheckStats(rs),
    };
  }
  const full = results.full;
  const degraded = results.degraded;
  const pp = (a: Spread | null, b: Spread | null) => (a && b ? Math.round((a.mean - b.mean) * 1000) / 10 : null);
  const difference_pp =
    full && degraded
      ? {
          overall: pp(full.overall.selection, degraded.overall.selection),
          by_intent: Object.fromEntries(
            INTENTS.map((i) => [i, pp(full.by_intent[i].selection, degraded.by_intent[i].selection)]),
          ) as Record<Intent, number | null>,
        }
      : null;
  const report: Report = {
    incomplete,
    meta,
    definitions: { tool_call_error_rate: TOOL_CALL_ERROR_RATE_DEFINITION },
    results,
    difference_pp,
    limitations: limitations(
      meta,
      runs.some((g) => isGemIntent(g.intent)),
    ),
    scope: SCOPE,
    runs,
  };
  return meta.kind === "pipeline-check" ? { notice: PIPELINE_NOTICE, ...report } : report;
}

export const PIPELINE_NOTICE =
  "PIPELINE CHECK, NOT A MODEL RESULT. Every number here comes from a scripted keyword baseline (not an AI model) run against the server named in the table below, with no API calls. It exists to show the report format and to test the harness. Do not quote these numbers as model or server performance.";

export const SCOPE =
  "These evals measure this catalogue server, with the model(s) named above, on a fictional store's 20-product fixture. They make no claim about how ChatGPT shopping, Google AI Mode or any other assistant ranks products, and were not run against any real store.";

function limitations(m: ReportMeta, hasGems = false): string {
  const parts = [
    `Sample size is small: ${m.prompt_count} prompts, ${m.runs_per_prompt} run(s) per prompt per condition, so a single prompt moves a per-intent rate by several points.`,
    "There is one store, and it is fictional; results may not carry over to larger or messier catalogues.",
    `Results hold for ${m.model} as served on ${m.date}; model versions and API behaviour change.`,
    "Model output varies between runs; the spread columns show how much, and differences smaller than that spread should not be read as real.",
    "Selection is graded from the model's own RECOMMENDED line, which checks the product chosen, not the quality of the explanation.",
  ];
  if (m.conditions.includes("degraded")) {
    parts.push(
      'The degraded catalogue has no shipping data, so every product looks unshippable. That makes prompts whose correct answer is "nothing ships there" easier in the degraded condition, and can narrow or even reverse the gap on shipping and UK vs US prompts.',
    );
  }
  if (hasGems) {
    parts.push(
      "The gem prompts (deadline, kit, fit, compatibility, kit within a budget) measure assistant behaviour on a fictional store. They are not store KPIs and say nothing about conversion, basket size or returns at any real shop.",
      "Context an assistant would normally remember or look up (the shopper's sizes, the gear they own, the weather) is written into the prompt text, because API runs have no memory or web search.",
      `Arrival dates are computed on a fixed clock (${m.clock_fixed ?? "not recorded"}), and each prompt states the date in words. Real orders depend on the real date and on carriers, which the fixture does not model.`,
      "Each gem prompt is a single turn; multi-turn conversations (asking a follow-up, swapping a size) are not measured.",
    );
    if (m.conditions.includes("degraded")) {
      parts.push(
        "The degraded catalogue also has no fit, compatibility or kit-role data, no size charts and no dispatch rules, so the gap shows what that data is worth to these behaviours.",
      );
    }
  }
  if (m.stopped_early) parts.push(`The run stopped early: ${m.stopped_early} Not every prompt ran every time.`);
  if (m.kind === "pipeline-check") {
    parts.unshift(
      "This is a pipeline check with a scripted, non-model baseline. Its numbers describe that script, not any AI model, and must not be quoted as model results.",
    );
  }
  return parts.join(" ");
}

// ---- Markdown ----

const pct = (x: number | null | undefined) => (x === null || x === undefined ? "n/a" : `${(x * 100).toFixed(1)}%`);
const ppText = (x: number | null | undefined) => (x === null || x === undefined ? "n/a" : `${x.toFixed(1)} pp`);
const label: Record<Intent, string> = {
  specific_item: "Specific item",
  budget: "Budget",
  comparison: "Comparison",
  availability: "Availability",
  shipping_country: "Shipping to a country",
  uk_vs_us: "UK vs US buyer",
  deadline: "Gem: arrives by a date",
  kit: "Gem: trip-to-kit",
  fit: "Gem: fit",
  compatibility: "Gem: fits gear you own",
  kit_budget: "Gem: kit within a budget",
};

const checkLabel: Record<GemCheck, string> = {
  deadline: "Every item arrives by the date",
  kit: "Every needed role covered, nothing already owned",
  fit: "Right size, or asks for the missing measurement",
  include_exclude: "Includes what fits, leaves out what doesn't",
  budget: "Total at or under the budget (GBP, quantity 1)",
};

/** Intents with at least one run in this report: the spec 03 rows always, gem rows only when gem prompts ran. */
function shownIntents(s: ConditionStats): Intent[] {
  return INTENTS.filter((i) => (BASE_INTENTS as readonly string[]).includes(i) || s.by_intent[i].runs > 0);
}

function gemTable(s: ConditionStats): string | null {
  const g = s.gem_checks;
  if (!g) return null;
  return [
    "| Gem check | Runs | Passed | Rate |",
    "| --- | ---: | ---: | ---: |",
    ...GEM_CHECKS.flatMap((c) => {
      const x = g[c];
      return x ? [`| ${checkLabel[c]} | ${x.runs} | ${x.passes} | ${pct(x.rate)} |`] : [];
    }),
  ].join("\n");
}

function conditionTable(s: ConditionStats): string {
  const row = (name: string, g: GroupStats) => {
    const sp = g.selection;
    return sp
      ? `| ${name} | ${g.runs} | ${pct(sp.mean)} | ${pct(sp.min)} – ${pct(sp.max)} | ${(sp.sd * 100).toFixed(1)} pp | ${sp.per_repeat.map(pct).join(", ")} | ${pct(g.expected_tools_rate)} | ${g.run_errors} |`
      : `| ${name} | 0 | n/a | n/a | n/a | n/a | n/a | 0 |`;
  };
  return [
    "| Intent | Runs | Selection rate (mean) | Min – max across repeats | SD | Per repeat | Expected tool calls made | Run errors |",
    "| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |",
    ...shownIntents(s).map((i) => row(label[i], s.by_intent[i])),
    row("**All prompts**", s.overall),
  ].join("\n");
}

function errorText(s: ConditionStats): string {
  if (s.tool_call_error_rate === null) return "Tool-call error rate: n/a (no tool calls).";
  const codes = Object.entries(s.tool_call_errors_by_code);
  const breakdown = codes.length === 0 ? "none" : codes.map(([c, n]) => `${c} ${n}`).join(", ");
  return [
    `Tool-call error rate (INVALID_INPUT): ${pct(s.tool_call_error_rate)} (${s.invalid_input_errors} of ${s.tool_calls} calls).`,
    `All error results by code: ${breakdown} (${pct(s.any_error_rate)} of calls; UNSUPPORTED_COUNTRY is often the correct answer).`,
  ].join(" ");
}

export function renderMarkdown(r: Report): string {
  const m = r.meta;
  const out: string[] = [];
  if (m.kind === "pipeline-check") {
    out.push(`# Pipeline check (scripted baseline, not a model run), ${m.date}`);
    out.push(`> **${r.notice ?? PIPELINE_NOTICE}**`);
  } else {
    out.push(`# Eval report: ${m.model}, ${m.date}`);
  }
  if (r.incomplete) {
    out.push(`> **${r.incomplete.message}**`);
    const errs = Object.entries(r.incomplete.errors)
      .map(([e, n]) => `${n} x \`${e}\``)
      .join("; ");
    if (errs) out.push(`> Errors: ${errs}`);
  }
  if (m.stopped_early) out.push(`> **Stopped early.** ${m.stopped_early}`);
  const urls = m.server_urls
    ? Object.entries(m.server_urls)
        .map(([c, u]) => `${c}: \`${u}\``)
        .join(", ")
    : "n/a (tools ran in-process)";
  out.push(
    [
      "| Field | Value |",
      "| --- | --- |",
      `| Model ID | \`${m.model}\` |`,
      `| Provider | ${m.provider} |`,
      `| Transport | ${m.transport} |`,
      `| Server | ${m.server} |`,
      `| Server URLs | ${urls} |`,
      `| Date | ${m.date} |`,
      `| Run ID | \`${m.run_id}\` |`,
      `| Prompt count | ${m.prompt_count} |`,
      `| Runs per prompt (per condition) | ${m.runs_per_prompt} |`,
      `| Conditions | ${m.conditions.join(", ")} |`,
      `| Raw transcripts | ${m.transcript_files.map((f) => `\`${f}\``).join(", ")} |`,
      `| Tokens used (from API usage) | ${m.usage_total ? `${m.usage_total.input_tokens} in / ${m.usage_total.output_tokens} out` : "n/a (no API calls)"} |`,
      ...(m.clock_fixed ? [`| Fixed clock (CLOCK_FIXED) | \`${m.clock_fixed}\` |`] : []),
    ].join("\n"),
  );
  for (const c of m.conditions) {
    const s = r.results[c];
    if (!s) continue;
    out.push(`## Condition: ${c} catalogue`);
    out.push(conditionTable(s));
    out.push(
      errorText(s) +
        (s.overall.answer_patterns_rate === null
          ? ""
          : ` Answer-pattern checks passed: ${pct(s.overall.answer_patterns_rate)} of runs that have them.`),
    );
    const gems = gemTable(s);
    if (gems) {
      out.push(
        `Gem checks (spec 07). A gem prompt's selection passes only when every check it switches on passes; see \`packages/evals/src/gem-checks.ts\`.`,
      );
      out.push(gems);
    }
  }
  const fullStats = r.results.full;
  if (r.difference_pp && fullStats) {
    const d = r.difference_pp;
    out.push("## Degraded vs full catalogue");
    out.push(
      `Same prompts, same run count, same ${m.kind === "pipeline-check" ? "scripted baseline" : "model"}. The degraded catalogue has no attributes or tags, vague titles (\`<brand> <category>\`) and no shipping data; see \`packages/evals/src/degrade.ts\`.`,
    );
    out.push(
      [
        "| Intent | Full (mean) | Degraded (mean) | Difference |",
        "| --- | ---: | ---: | ---: |",
        ...shownIntents(fullStats).map(
          (i) =>
            `| ${label[i]} | ${pct(r.results.full?.by_intent[i].selection?.mean)} | ${pct(r.results.degraded?.by_intent[i].selection?.mean)} | ${ppText(d.by_intent[i])} |`,
        ),
        `| **All prompts** | ${pct(r.results.full?.overall.selection?.mean)} | ${pct(r.results.degraded?.overall.selection?.mean)} | ${ppText(d.overall)} |`,
      ].join("\n"),
    );
  }
  out.push("## Definitions");
  out.push(`**Tool-call error rate:** ${r.definitions.tool_call_error_rate}`);
  out.push("## Limitations");
  out.push(r.limitations);
  out.push("## Scope");
  out.push(r.scope);
  out.push("## Tracing numbers to transcripts");
  out.push(
    `Every run is listed in the \`.json\` report under \`runs\`, with its grade and a \`transcript_ref\` of the form \`<file>#L<line>\`. Each line of a transcripts file is one complete run: tool calls, arguments, outputs, final answer and API usage.`,
  );
  return `${out.join("\n\n")}\n`;
}

/** File name stem: the run id, which is unique per run (date, model and a time-based suffix). */
export function reportBaseName(meta: ReportMeta): string {
  return meta.run_id.replace(/[^a-zA-Z0-9.-]+/g, "-");
}

/** Write <dir>/<run id>.md and .json. Refuses to overwrite an existing report. Returns the two paths. */
export function writeReport(r: Report, dir: string): { md: string; json: string } {
  mkdirSync(dir, { recursive: true });
  const base = join(dir, reportBaseName(r.meta));
  const paths = { md: `${base}.md`, json: `${base}.json` };
  for (const p of Object.values(paths)) {
    if (existsSync(p)) throw new Error(`Refusing to overwrite existing report ${p}.`);
  }
  writeFileSync(paths.md, renderMarkdown(r));
  writeFileSync(paths.json, `${JSON.stringify(r, null, 2)}\n`);
  return paths;
}
