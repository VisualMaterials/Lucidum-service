import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import type { GemContext } from "./gem-checks.ts";
import { gradeRun } from "./grade.ts";
import { REPO_ROOT } from "./prompts.ts";
import { errorMessage, type ModelProvider } from "./providers/provider.ts";
import type { CatalogServer } from "./server.ts";
import type { Condition, EvalPrompt, GradedRun, Transcript } from "./types.ts";

export interface RunOptions {
  runId: string;
  prompts: EvalPrompt[];
  conditions: Condition[];
  repeats: number;
  provider: ModelProvider;
  servers: Record<Condition, CatalogServer>;
  serverUrls?: Partial<Record<Condition, string>>;
  /** Transcripts go to <transcriptsDir>/<runId>/<condition>.jsonl, one run per line. */
  transcriptsDir: string;
  concurrency?: number;
  /** Keep raw API responses in transcripts (default true). */
  keepRaw?: boolean;
  onProgress?: (done: number, total: number) => void;
  /**
   * Stop starting new runs once the recorded API usage costs at least `usd`.
   * Runs already in flight (at most `concurrency`) still finish.
   */
  costLimit?: { usd: number; costOf: (usage: { input_tokens: number; output_tokens: number }) => number | null };
  /** Ground truth for the gem checks (full catalogue, fixed clock). Needed when any prompt is a gem prompt. */
  gem?: GemContext;
}

export interface RunOutput {
  runId: string;
  transcriptFiles: string[];
  graded: GradedRun[];
  /** Sum of API usage across runs; null if no run reported usage. */
  usage: { input_tokens: number; output_tokens: number } | null;
  /** Why the run stopped before every job ran, or null if it completed. */
  stopped_early: string | null;
  /** The error message of every run that failed (API errors and refusals), for the report. */
  runErrors: string[];
}

/** Run every prompt `repeats` times under every condition, appending each transcript as soon as it finishes. */
export async function runEval(o: RunOptions): Promise<RunOutput> {
  const dir = join(o.transcriptsDir, o.runId);
  mkdirSync(dir, { recursive: true });
  const files = Object.fromEntries(o.conditions.map((c) => [c, join(dir, `${c}.jsonl`)])) as Record<Condition, string>;
  const lineCount = Object.fromEntries(o.conditions.map((c) => [c, 0])) as Record<Condition, number>;
  for (const c of o.conditions) writeFileSync(files[c], "");

  const jobs: Array<{ prompt: EvalPrompt; condition: Condition; repeat: number }> = [];
  for (const condition of o.conditions)
    for (let repeat = 1; repeat <= o.repeats; repeat++)
      for (const prompt of o.prompts) jobs.push({ prompt, condition, repeat });

  const graded: GradedRun[] = [];
  const runErrors: string[] = [];
  let usage: RunOutput["usage"] = null;
  let stoppedEarly: string | null = null;
  let next = 0;
  let done = 0;
  async function worker() {
    while (next < jobs.length && stoppedEarly === null) {
      const job = jobs[next++];
      if (!job) break;
      const started_at = new Date().toISOString();
      let result: Awaited<ReturnType<ModelProvider["run"]>>;
      try {
        result = await o.provider.run({
          prompt: job.prompt,
          condition: job.condition,
          server: o.servers[job.condition],
          ...(o.serverUrls?.[job.condition] ? { serverUrl: o.serverUrls[job.condition] } : {}),
        });
      } catch (e) {
        result = { tool_calls: [], final_answer: "", stop_reason: null, usage: null, error: errorMessage(e) };
      }
      const transcript: Transcript = {
        run_id: o.runId,
        condition: job.condition,
        prompt_id: job.prompt.id,
        repeat: job.repeat,
        model: o.provider.model,
        provider: o.provider.name,
        started_at,
        ...result,
      };
      if (o.keepRaw === false) delete transcript.raw;
      // A failed refusal is a failed run, not an answer.
      if (transcript.stop_reason === "refusal" && !transcript.error) transcript.error = "refusal";
      if (transcript.usage) {
        usage ??= { input_tokens: 0, output_tokens: 0 };
        usage.input_tokens += transcript.usage.input_tokens;
        usage.output_tokens += transcript.usage.output_tokens;
        const spent = o.costLimit?.costOf(usage);
        if (o.costLimit && spent != null && spent >= o.costLimit.usd && stoppedEarly === null) {
          stoppedEarly = `Recorded usage cost $${spent.toFixed(2)}, reaching the $${o.costLimit.usd.toFixed(2)} budget; no further runs were started.`;
        }
      }
      if (transcript.error) runErrors.push(transcript.error);
      appendFileSync(files[job.condition], `${JSON.stringify(transcript)}\n`);
      lineCount[job.condition] += 1;
      graded.push({
        prompt_id: job.prompt.id,
        intent: job.prompt.intent,
        condition: job.condition,
        repeat: job.repeat,
        grade: gradeRun(job.prompt, transcript, o.gem),
        transcript_ref: `${relative(REPO_ROOT, files[job.condition])}#L${lineCount[job.condition]}`,
      });
      o.onProgress?.(++done, jobs.length);
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, o.concurrency ?? 1) }, worker));
  const order = (g: GradedRun) => `${g.condition}|${String(g.repeat).padStart(4, "0")}|${g.prompt_id}`;
  graded.sort((a, b) => order(a).localeCompare(order(b)));
  return {
    runId: o.runId,
    transcriptFiles: o.conditions.map((c) => relative(REPO_ROOT, files[c])),
    graded,
    usage,
    stopped_early: stoppedEarly,
    runErrors,
  };
}
