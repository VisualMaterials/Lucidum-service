import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadCatalog } from "@agent-ready/catalog-core";
import { describe, expect, it } from "vitest";
import { degradeCatalog } from "../src/degrade.ts";
import { loadPrompts, REPO_ROOT } from "../src/prompts.ts";
import type { ModelProvider } from "../src/providers/provider.ts";
import { buildReport, type ReportMeta, renderMarkdown } from "../src/report.ts";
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
    const id = r % 2 === 0 ? (prompt.expected.acceptable[0] ?? "none") : "nf-999";
    return {
      tool_calls: [{ name: "search_products", input: { query: prompt.text }, output: {}, is_error: r % 3 === 0 }],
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
  server: "stub (packages/evals/src/stub-server.ts)",
  date: "2026-11-29",
  run_id: out.runId,
  prompt_count: prompts.length,
  runs_per_prompt: 3,
  conditions: ["full", "degraded"],
  transcript_files: out.transcriptFiles,
  usage_total: out.usage,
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
    expect(fullStats.overall.selection.per_repeat).toHaveLength(3);
    expect(fullStats.tool_call_error_rate).not.toBeNull();
    // Recompute the overall full selection rate straight from the runs.
    const fullRuns = out.graded.filter((g: GradedRun) => g.condition === "full");
    const passRate = fullRuns.filter((g) => g.grade.selection_pass).length / fullRuns.length;
    expect(fullStats.overall.selection.mean).toBeCloseTo(passRate, 10);
    expect(r.difference_pp).not.toBeNull();
    expect(r.limitations).toMatch(/Sample size/);
    expect(r.limitations).toMatch(/stub/);

    const md = renderMarkdown(r);
    for (const s of [
      "Model ID",
      "`fake-model`",
      "2026-11-29",
      "Prompt count",
      "Runs per prompt",
      "Selection rate",
      "Tool-call error rate",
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

  it("labels pipeline-check reports", async () => {
    const out = await run();
    const md = renderMarkdown(buildReport({ ...meta(out), kind: "pipeline-check" }, out.graded));
    const [title, , banner] = md.split("\n");
    expect(title).toBe("# Pipeline check (scripted stub, not a model run), 2026-11-29");
    expect(banner).toContain("PIPELINE CHECK, NOT A MODEL RESULT");
    expect(buildReport({ ...meta(out), kind: "pipeline-check" }, out.graded).notice).toMatch(/^PIPELINE CHECK/);
  });
});
