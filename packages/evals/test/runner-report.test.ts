import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadCatalog } from "@agent-ready/catalog-core";
import { describe, expect, it } from "vitest";
import { degradeCatalog } from "../src/degrade.ts";
import { loadPrompts, REPO_ROOT } from "../src/prompts.ts";
import type { ModelProvider } from "../src/providers/provider.ts";
import { buildReport, type ReportMeta, renderMarkdown, writeReport } from "../src/report.ts";
import { runEval } from "../src/runner.ts";
import { createEvalServer } from "../src/server.ts";
import type { GradedRun, Transcript } from "../src/types.ts";

const prompts = loadPrompts().slice(0, 8);
const full = loadCatalog();
const servers = { full: createEvalServer(full), degraded: createEvalServer(degradeCatalog(full)) };

/** Fake model: right on odd repeats, wrong on even ones, so the spread is non-zero. */
const flaky: ModelProvider = {
  name: "fake",
  model: "fake-model",
  async run({ prompt, condition }) {
    const r = Number(prompt.id.slice(-1)) + (condition === "degraded" ? 1 : 0);
    const id = r % 2 === 0 ? (prompt.expected.acceptable?.[0] ?? "none") : "nf-999";
    return {
      tool_calls: [
        { name: "search_products", input: { query: prompt.text }, output: { results: [] }, is_error: false },
        // Every third run: one bad-argument error and one "doesn't ship there" error.
        ...(r % 3 === 0
          ? [
              {
                name: "get_product",
                input: {},
                output: { error: { code: "INVALID_INPUT", message: "x" } },
                is_error: true,
              },
              {
                name: "get_shipping_options",
                input: { sku: "NF-003-M", ship_to_country: "US" },
                output: { error: { code: "UNSUPPORTED_COUNTRY", message: "x" } },
                is_error: true,
              },
            ]
          : []),
      ],
      final_answer: `RECOMMENDED: ${id}`,
      stop_reason: "end_turn",
      usage: { input_tokens: 10, output_tokens: 5 },
      error: null,
    };
  },
};

async function run() {
  const dir = mkdtempSync(join(tmpdir(), "evals-run-"));
  return runEval({
    runId: "test-run",
    prompts,
    conditions: ["full", "degraded"],
    repeats: 3,
    provider: flaky,
    servers,
    transcriptsDir: dir,
    concurrency: 3,
  });
}

const meta = (out: Awaited<ReturnType<typeof run>>): ReportMeta => ({
  kind: "model-run",
  model: "fake-model",
  provider: "fake",
  transport: "in-process",
  server: "real (@agent-ready/server createServer, in process)",
  date: "2026-11-29",
  run_id: out.runId,
  prompt_count: prompts.length,
  runs_per_prompt: 3,
  conditions: ["full", "degraded"],
  server_urls: null,
  transcript_files: out.transcriptFiles,
  usage_total: out.usage,
  stopped_early: out.stopped_early,
});

function readRef(ref: string): Transcript {
  const [file, line] = ref.split("#L");
  const lines = readFileSync(join(REPO_ROOT, file ?? ""), "utf8")
    .trim()
    .split("\n");
  return JSON.parse(lines[Number(line) - 1] ?? "null") as Transcript;
}

describe("runner", () => {
  it("runs every prompt x repeat x condition and every grade points at its transcript line", async () => {
    const out = await run();
    expect(out.graded).toHaveLength(prompts.length * 3 * 2);
    expect(out.usage).toEqual({ input_tokens: 10 * 48, output_tokens: 5 * 48 });
    for (const g of out.graded) {
      const t = readRef(g.transcript_ref);
      expect([t.prompt_id, t.condition, t.repeat]).toEqual([g.prompt_id, g.condition, g.repeat]);
    }
  });

  it("records a provider exception as a failed run instead of crashing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "evals-run-"));
    const out = await runEval({
      runId: "boom",
      prompts: prompts.slice(0, 1),
      conditions: ["full"],
      repeats: 1,
      provider: { ...flaky, run: async () => Promise.reject(new Error("boom")) },
      servers,
      transcriptsDir: dir,
    });
    expect(out.graded[0]?.grade).toMatchObject({ run_error: true, selection_pass: false });
    expect(readRef(out.graded[0]?.transcript_ref ?? "").error).toBe("Error: boom");
  });
});

describe("report", () => {
  it("has every field spec 03 lists and numbers that recompute from the runs", async () => {
    const out = await run();
    const r = buildReport(meta(out), out.graded);
    expect(r.meta).toMatchObject({ model: "fake-model", date: "2026-11-29", prompt_count: 8, runs_per_prompt: 3 });
    expect(r.meta.transcript_files.length).toBe(2);
    const fullStats = r.results.full;
    if (!fullStats) throw new Error("no full stats");
    expect(fullStats.overall.selection?.per_repeat).toHaveLength(3);
    // Recompute the overall full selection rate straight from the runs.
    const fullRuns = out.graded.filter((g: GradedRun) => g.condition === "full");
    const passRate = fullRuns.filter((g) => g.grade.selection_pass).length / fullRuns.length;
    expect(fullStats.overall.selection?.mean).toBeCloseTo(passRate, 10);
    // Headline error rate counts INVALID_INPUT only; other codes are broken out.
    const invalid = fullStats.tool_call_errors_by_code.INVALID_INPUT ?? 0;
    expect(invalid).toBeGreaterThan(0);
    expect(fullStats.tool_call_errors_by_code.UNSUPPORTED_COUNTRY).toBe(invalid);
    expect(fullStats.tool_call_error_rate).toBeCloseTo(invalid / fullStats.tool_calls, 10);
    expect(fullStats.any_error_rate).toBeCloseTo((2 * invalid) / fullStats.tool_calls, 10);
    expect(r.definitions.tool_call_error_rate).toMatch(/INVALID_INPUT/);
    expect(r.limitations).toMatch(/nothing ships there/);
    expect(r.difference_pp).not.toBeNull();
    expect(r.limitations).toMatch(/Sample size/);
    expect(r.limitations).not.toMatch(/stub/);

    const md = renderMarkdown(r);
    for (const s of [
      "Model ID",
      "`fake-model`",
      "2026-11-29",
      "Prompt count",
      "Runs per prompt",
      "Selection rate",
      "Tool-call error rate (INVALID_INPUT)",
      "UNSUPPORTED_COUNTRY",
      "## Definitions",
      "Min – max across repeats",
      "Raw transcripts",
      "## Degraded vs full catalogue",
      "## Limitations",
      "## Scope",
    ]) {
      expect(md).toContain(s);
    }
    expect(md).not.toContain("PIPELINE CHECK");
  });

  it("refuses to build a report with zero runs", () => {
    expect(() =>
      buildReport(
        meta({ runId: "x", transcriptFiles: [], graded: [], usage: null, stopped_early: null, runErrors: [] }),
        [],
      ),
    ).toThrow(/No runs/);
  });

  it("shows n/a, not Infinity, for intents with no runs", async () => {
    const out = await run();
    const onlyAvailability = out.graded.filter((g) => g.intent === "availability");
    const md = renderMarkdown(buildReport(meta(out), onlyAvailability));
    expect(md).not.toMatch(/Infinity|NaN/);
    expect(md).toMatch(/\| Budget \| 0 \| n\/a/);
  });

  it("records MCP server URLs and refuses to overwrite a report", async () => {
    const out = await run();
    const urls = { full: "https://full.example/mcp", degraded: "https://degraded.example/mcp" };
    const r = buildReport({ ...meta(out), transport: "mcp-connector", server_urls: urls }, out.graded);
    expect(r.meta.server_urls).toEqual(urls);
    expect(renderMarkdown(r)).toContain("`https://degraded.example/mcp`");
    const dir = mkdtempSync(join(tmpdir(), "evals-report-"));
    const paths = writeReport(r, dir);
    expect(paths.md).toMatch(/test-run\.md$/);
    expect(() => writeReport(r, dir)).toThrow(/Refusing to overwrite/);
  });

  it("labels pipeline-check reports", async () => {
    const out = await run();
    const md = renderMarkdown(buildReport({ ...meta(out), kind: "pipeline-check" }, out.graded));
    const [title, , banner] = md.split("\n");
    expect(title).toBe("# Pipeline check (scripted baseline, not a model run), 2026-11-29");
    expect(banner).toContain("PIPELINE CHECK, NOT A MODEL RESULT");
    expect(buildReport({ ...meta(out), kind: "pipeline-check" }, out.graded).notice).toMatch(/^PIPELINE CHECK/);
  });

  describe("incomplete runs", () => {
    const answer = (final_answer: string, stop_reason = "end_turn") => ({
      tool_calls: [],
      final_answer,
      stop_reason,
      usage: { input_tokens: 10, output_tokens: 1 },
      error: null,
    });
    const runWith = (provider: ModelProvider) =>
      runEval({
        runId: "test-run",
        prompts: prompts.slice(0, 2),
        conditions: ["full", "degraded"],
        repeats: 1,
        provider,
        servers,
        transcriptsDir: mkdtempSync(join(tmpdir(), "evals-inc-")),
      });

    it("marks the report INCOMPLETE when runs fail with an API error", async () => {
      // Like the 29 Nov Opus run: the degraded half lost its connection.
      const out = await runWith({
        ...flaky,
        run: async ({ condition }) =>
          condition === "degraded"
            ? Promise.reject(new Error("APIConnectionError: Connection error."))
            : answer("RECOMMENDED: none"),
      });
      const r = buildReport(meta(out), out.graded, out.runErrors);
      expect(r.incomplete).toMatchObject({ failed_runs: 2, total_runs: 4, by_condition: { degraded: 2 } });
      expect(Object.values(r.incomplete?.errors ?? {})).toEqual([2]);
      const md = renderMarkdown(r);
      // The banner comes straight after the title, before the metadata table.
      const banner = md.indexOf("> **INCOMPLETE: 2 of 4 runs failed with an API error (degraded: 2)");
      expect(banner).toBeGreaterThan(0);
      expect(banner).toBeLessThan(md.indexOf("| Field | Value |"));
      expect(md).toMatch(/> Errors: 2 x `[^`]*Connection error/);
    });

    it("does not count refusals or clean runs as incomplete", async () => {
      const out = await runWith({ ...flaky, run: async () => answer("", "refusal") });
      expect(out.graded.every((g) => g.grade.run_error && !g.grade.api_error)).toBe(true);
      expect(buildReport(meta(out), out.graded, out.runErrors).incomplete).toBeNull();
      const clean = await runWith({ ...flaky, run: async () => answer("RECOMMENDED: none") });
      const r = buildReport(meta(clean), clean.graded, clean.runErrors);
      expect(r.incomplete).toBeNull();
      expect(renderMarkdown(r)).not.toMatch(/INCOMPLETE/);
    });
  });
});

describe("report with gem prompts (spec 07)", () => {
  const gemRun = (condition: "full" | "degraded", repeat: number, pass: boolean): GradedRun => ({
    prompt_id: "fit-01",
    intent: "fit",
    condition,
    repeat,
    transcript_ref: "x#L1",
    grade: {
      recommended: ["nf-005"],
      recommended_skus: [pass ? "NF-005-UK10" : "NF-005-UK9"],
      gem_checks: { fit: pass },
      selection_pass: pass,
      tool_calls: 1,
      tool_call_errors: 0,
      tool_call_errors_by_code: {},
      expected_tools_pass: true,
      answer_patterns_pass: null,
      run_error: false,
      api_error: false,
    },
  });
  const gemMeta: ReportMeta = {
    kind: "model-run",
    model: "fake-model",
    provider: "fake",
    transport: "in-process",
    server: "real",
    server_urls: null,
    date: "2026-12-07",
    run_id: "gem-test",
    prompt_count: 1,
    runs_per_prompt: 2,
    conditions: ["full", "degraded"],
    transcript_files: [],
    usage_total: null,
    stopped_early: null,
    clock_fixed: "2026-12-07T10:00:00Z",
  };
  const runs = [
    gemRun("full", 1, true),
    gemRun("full", 2, false),
    gemRun("degraded", 1, false),
    gemRun("degraded", 2, false),
  ];

  it("counts each gem check per condition and shows the gem rows", () => {
    const r = buildReport(gemMeta, runs);
    expect(r.results.full?.gem_checks).toEqual({ fit: { runs: 2, passes: 1, rate: 0.5 } });
    expect(r.results.degraded?.gem_checks).toEqual({ fit: { runs: 2, passes: 0, rate: 0 } });
    expect(r.difference_pp?.by_intent.fit).toBe(50);
    const md = renderMarkdown(r);
    expect(md).toMatch(/\| Gem: fit \| 2 \| 50\.0% /);
    expect(md).toMatch(/\| Right size, or asks for the missing measurement \| 2 \| 1 \| 50\.0% \|/);
    expect(md).toMatch(/Fixed clock \(CLOCK_FIXED\) \| `2026-12-07T10:00:00Z`/);
    expect(md).not.toMatch(/Gem: trip-to-kit/); // no kit runs, so no kit row
  });

  it("states the gem limitations: not store KPIs, stated context, fixed clock", () => {
    const text = buildReport(gemMeta, runs).limitations;
    expect(text).toMatch(/not store KPIs/);
    expect(text).toMatch(/written into the prompt text/);
    expect(text).toMatch(/fixed clock \(2026-12-07T10:00:00Z\)/);
    expect(text).toMatch(/no fit, compatibility or kit-role data/);
  });

  it("spec 03-only reports carry no gem fields or rows", () => {
    const base = { ...gemRun("full", 1, true), intent: "budget" as const };
    const { gem_checks: _g, recommended_skus: _s, ...grade } = base.grade;
    const r = buildReport({ ...gemMeta, conditions: ["full"], clock_fixed: null }, [{ ...base, grade }]);
    expect(r.results.full?.gem_checks).toBeUndefined();
    expect(renderMarkdown(r)).not.toMatch(/Gem/);
    expect(r.limitations).not.toMatch(/not store KPIs/);
  });
});
