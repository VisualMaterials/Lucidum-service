// Report writer. Every number in a report is computed from the GradedRun list,
// and every GradedRun points at the transcript line it was graded from, so
// each figure can be traced to a transcript file (spec 03 done criterion 6).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Condition, type GradedRun, INTENTS, type Intent } from "./types.ts";

export type ReportKind = "model-run" | "pipeline-check";

export interface ReportMeta {
  kind: ReportKind;
  model: string;
  provider: string;
  /** e.g. "mcp-connector", "local-tools", "in-process". */
  transport: string;
  /** What served the tools, e.g. "stub (packages/evals/src/stub-server.ts)". */
  server: string;
  date: string; // YYYY-MM-DD
  run_id: string;
  prompt_count: number;
  runs_per_prompt: number;
  conditions: Condition[];
  transcript_files: string[];
  usage_total: { input_tokens: number; output_tokens: number } | null;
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
  selection: Spread;
  expected_tools_rate: number;
  answer_patterns_rate: number | null;
  run_errors: number;
}

export interface ConditionStats {
  overall: GroupStats;
  by_intent: Record<Intent, GroupStats>;
  tool_calls: number;
  tool_call_errors: number;
  /** tool_call_errors / tool_calls; null when no tools were called. */
  tool_call_error_rate: number | null;
}

export interface Report {
  /** Present on pipeline checks: says the numbers are from a scripted stub, not a model. */
  notice?: string;
  meta: ReportMeta;
  results: Partial<Record<Condition, ConditionStats>>;
  /** full minus degraded mean selection rate, in percentage points. Present when both conditions ran. */
  difference_pp: { overall: number; by_intent: Record<Intent, number> } | null;
  limitations: string;
  scope: string;
  runs: GradedRun[];
}

const rate = (n: number, d: number) => (d === 0 ? 0 : n / d);

function spread(runs: GradedRun[], repeats: number[]): Spread {
  const per_repeat = repeats.map((r) => {
    const rs = runs.filter((g) => g.repeat === r);
    return rate(rs.filter((g) => g.grade.selection_pass).length, rs.length);
  });
  const mean = rate(
    per_repeat.reduce((a, b) => a + b, 0),
    per_repeat.length,
  );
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
    expected_tools_rate: rate(runs.filter((g) => g.grade.expected_tools_pass).length, runs.length),
    answer_patterns_rate:
      withPatterns.length === 0
        ? null
        : rate(withPatterns.filter((g) => g.grade.answer_patterns_pass).length, withPatterns.length),
    run_errors: runs.filter((g) => g.grade.run_error).length,
  };
}

export function buildReport(meta: ReportMeta, runs: GradedRun[]): Report {
  const results: Partial<Record<Condition, ConditionStats>> = {};
  for (const c of meta.conditions) {
    const rs = runs.filter((g) => g.condition === c);
    const repeats = [...new Set(rs.map((g) => g.repeat))].sort((a, b) => a - b);
    const calls = rs.reduce((a, g) => a + g.grade.tool_calls, 0);
    const errors = rs.reduce((a, g) => a + g.grade.tool_call_errors, 0);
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
      tool_call_errors: errors,
      tool_call_error_rate: calls === 0 ? null : errors / calls,
    };
  }
  const full = results.full;
  const degraded = results.degraded;
  const pp = (a: number, b: number) => Math.round((a - b) * 1000) / 10;
  const difference_pp =
    full && degraded
      ? {
          overall: pp(full.overall.selection.mean, degraded.overall.selection.mean),
          by_intent: Object.fromEntries(
            INTENTS.map((i) => [i, pp(full.by_intent[i].selection.mean, degraded.by_intent[i].selection.mean)]),
          ) as Record<Intent, number>,
        }
      : null;
  const report: Report = { meta, results, difference_pp, limitations: limitations(meta), scope: SCOPE, runs };
  return meta.kind === "pipeline-check" ? { notice: PIPELINE_NOTICE, ...report } : report;
}

export const PIPELINE_NOTICE =
  "PIPELINE CHECK, NOT A MODEL RESULT. Every number here comes from a scripted keyword baseline (not an AI model) run against the evals' stub server, with no API calls. It exists to show the report format and to test the harness. Do not quote these numbers as model or server performance.";

export const SCOPE =
  "These evals measure this catalogue server, with the model(s) named above, on a fictional store's 20-product fixture. They make no claim about how ChatGPT shopping, Google AI Mode or any other assistant ranks products, and were not run against any real store.";

function limitations(m: ReportMeta): string {
  const parts = [
    `Sample size is small: ${m.prompt_count} prompts, ${m.runs_per_prompt} run(s) per prompt per condition, so a single prompt moves a per-intent rate by several points.`,
    "There is one store, and it is fictional; results may not carry over to larger or messier catalogues.",
    `Results hold for ${m.model} as served on ${m.date}; model versions and API behaviour change.`,
    "Model output varies between runs; the spread columns show how much, and differences smaller than that spread should not be read as real.",
    "Selection is graded from the model's own RECOMMENDED line, which checks the product chosen, not the quality of the explanation.",
  ];
  if (m.server.startsWith("stub")) {
    parts.push(
      "Tools were served by the eval harness's stub, not by the spec 02 server, so ranking and errors are the stub's.",
    );
  }
  if (m.kind === "pipeline-check") {
    parts.unshift(
      "This is a pipeline check with a scripted, non-model baseline. Its numbers describe that script, not any AI model, and must not be quoted as model results.",
    );
  }
  return parts.join(" ");
}

// ---- Markdown ----

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const label: Record<Intent, string> = {
  specific_item: "Specific item",
  budget: "Budget",
  comparison: "Comparison",
  availability: "Availability",
  shipping_country: "Shipping to a country",
  uk_vs_us: "UK vs US buyer",
};

function conditionTable(s: ConditionStats): string {
  const row = (name: string, g: GroupStats) =>
    `| ${name} | ${g.runs} | ${pct(g.selection.mean)} | ${pct(g.selection.min)} – ${pct(g.selection.max)} | ${(g.selection.sd * 100).toFixed(1)} pp | ${g.selection.per_repeat.map(pct).join(", ")} | ${pct(g.expected_tools_rate)} | ${g.run_errors} |`;
  return [
    "| Intent | Runs | Selection rate (mean) | Min – max across repeats | SD | Per repeat | Expected tool calls made | Run errors |",
    "| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |",
    ...INTENTS.map((i) => row(label[i], s.by_intent[i])),
    row("**All prompts**", s.overall),
  ].join("\n");
}

export function renderMarkdown(r: Report): string {
  const m = r.meta;
  const out: string[] = [];
  if (m.kind === "pipeline-check") {
    out.push(`# Pipeline check (scripted stub, not a model run), ${m.date}`);
    out.push(`> **${r.notice ?? PIPELINE_NOTICE}**`);
  } else {
    out.push(`# Eval report: ${m.model}, ${m.date}`);
  }
  out.push(
    [
      "| Field | Value |",
      "| --- | --- |",
      `| Model ID | \`${m.model}\` |`,
      `| Provider | ${m.provider} |`,
      `| Transport | ${m.transport} |`,
      `| Server | ${m.server} |`,
      `| Date | ${m.date} |`,
      `| Run ID | \`${m.run_id}\` |`,
      `| Prompt count | ${m.prompt_count} |`,
      `| Runs per prompt (per condition) | ${m.runs_per_prompt} |`,
      `| Conditions | ${m.conditions.join(", ")} |`,
      `| Raw transcripts | ${m.transcript_files.map((f) => `\`${f}\``).join(", ")} |`,
      `| Tokens used (from API usage) | ${m.usage_total ? `${m.usage_total.input_tokens} in / ${m.usage_total.output_tokens} out` : "n/a (no API calls)"} |`,
    ].join("\n"),
  );
  for (const c of m.conditions) {
    const s = r.results[c];
    if (!s) continue;
    out.push(`## Condition: ${c} catalogue`);
    out.push(conditionTable(s));
    out.push(
      `Tool-call error rate: ${s.tool_call_error_rate === null ? "n/a (no tool calls)" : `${pct(s.tool_call_error_rate)} (${s.tool_call_errors} of ${s.tool_calls} calls returned isError)`}.` +
        (s.overall.answer_patterns_rate === null
          ? ""
          : ` Answer-pattern checks passed: ${pct(s.overall.answer_patterns_rate)} of runs that have them.`),
    );
  }
  if (r.difference_pp) {
    out.push("## Degraded vs full catalogue");
    out.push(
      `Same prompts, same run count, same ${m.kind === "pipeline-check" ? "scripted baseline" : "model"}. The degraded catalogue has no attributes or tags, vague titles (\`<brand> <category>\`) and no shipping data; see \`packages/evals/src/degrade.ts\`.`,
    );
    out.push(
      [
        "| Intent | Full (mean) | Degraded (mean) | Difference |",
        "| --- | ---: | ---: | ---: |",
        ...INTENTS.map(
          (i) =>
            `| ${label[i]} | ${pct(r.results.full?.by_intent[i].selection.mean ?? 0)} | ${pct(r.results.degraded?.by_intent[i].selection.mean ?? 0)} | ${r.difference_pp?.by_intent[i].toFixed(1)} pp |`,
        ),
        `| **All prompts** | ${pct(r.results.full?.overall.selection.mean ?? 0)} | ${pct(r.results.degraded?.overall.selection.mean ?? 0)} | ${r.difference_pp.overall.toFixed(1)} pp |`,
      ].join("\n"),
    );
  }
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

export function reportBaseName(meta: ReportMeta): string {
  return `${meta.date}-${meta.model.replace(/[^a-zA-Z0-9.-]+/g, "-")}`;
}

/** Write <dir>/<date>-<model>.md and .json. Returns the two paths. */
export function writeReport(r: Report, dir: string): { md: string; json: string } {
  mkdirSync(dir, { recursive: true });
  const base = join(dir, reportBaseName(r.meta));
  writeFileSync(`${base}.md`, renderMarkdown(r));
  writeFileSync(`${base}.json`, `${JSON.stringify(r, null, 2)}\n`);
  return { md: `${base}.md`, json: `${base}.json` };
}
