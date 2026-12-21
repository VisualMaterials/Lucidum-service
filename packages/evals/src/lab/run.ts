// The trip runner: every brief x condition x model x repeat, each transcript written as soon as the trip finishes.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { runPool } from "../pool.ts";
import { REPO_ROOT } from "../prompts.ts";
import { errorMessage, type ModelProvider, type ProviderResult, type ShopperPrompt } from "../providers/provider.ts";
import type { Condition, Transcript, Usage } from "../types.ts";
import { arenaServer, conditionServers, type LabStore, type Placement, placements } from "./arena.ts";
import type { Brief, LabCatalogs } from "./briefs.ts";
import { gradeTrip, LAB_SYSTEM_PROMPT, type TripGrade } from "./grade.ts";

export type LabProvider = ModelProvider<ShopperPrompt>;

/** One API response within a trip: enough to check the token counts without storing the raw response. */
export interface Turn {
  id: string;
  model: string;
  stop_reason: string | null;
  usage: Usage;
}

export interface LabTranscript extends Omit<Transcript, "prompt_id" | "raw"> {
  brief_id: string;
  seed: number;
  /** Which store was shown where, and under which label. */
  layout: Placement[];
  turns: Turn[];
}

export interface GradedTrip {
  brief_id: string;
  model: string;
  condition: Condition;
  repeat: number;
  layout: Placement[];
  grade: TripGrade;
  turns: number;
  usage: Usage | null;
  /** "<file relative to repo root>#L<line>" of the transcript this grade came from. */
  transcript_ref: string;
}

export interface LabRunOptions {
  runId: string;
  briefs: Brief[];
  conditions: Condition[];
  repeats: number;
  seed: number;
  providers: LabProvider[];
  stores: LabStore[];
  /** Ground truth. */
  catalogs: LabCatalogs;
  /** Transcripts go to <transcriptsDir>/<runId>/<model>-<condition>.jsonl. */
  transcriptsDir: string;
  concurrency: number;
  budgetUsd?: number;
  costOf: (model: string, usage: Usage) => number | null;
  onProgress?: (done: number, total: number) => void;
}

export interface LabRunOutput {
  trips: GradedTrip[];
  planned: number;
  transcript_files: string[];
  stopped_early: string | null;
}

function turnsOf(raw: unknown[] | undefined): Turn[] {
  return ((raw ?? []) as Turn[]).map(({ id, model, stop_reason, usage: u }) => ({
    id,
    model,
    stop_reason,
    usage: {
      input_tokens: u.input_tokens,
      output_tokens: u.output_tokens,
      cache_creation_input_tokens: u.cache_creation_input_tokens ?? 0,
      cache_read_input_tokens: u.cache_read_input_tokens ?? 0,
    },
  }));
}

export async function runLab(o: LabRunOptions): Promise<LabRunOutput> {
  const dir = join(o.transcriptsDir, o.runId);
  mkdirSync(dir, { recursive: true });
  const servers = new Map(o.conditions.map((c) => [c, conditionServers(o.stores, c)]));

  // Repeat first, then brief, condition and model: a run stopped at the budget still compares like with like.
  const jobs: Array<{ repeat: number; brief: Brief; condition: Condition; provider: LabProvider }> = [];
  for (let repeat = 1; repeat <= o.repeats; repeat++)
    for (const brief of o.briefs)
      for (const condition of o.conditions)
        for (const provider of o.providers) jobs.push({ repeat, brief, condition, provider });

  const files = new Map<string, { path: string; lines: number }>();
  for (const p of o.providers)
    for (const c of o.conditions) {
      const path = join(dir, `${p.model}-${c}.jsonl`);
      writeFileSync(path, "");
      files.set(`${p.model}|${c}`, { path, lines: 0 });
    }

  const trips: GradedTrip[] = [];
  const pool = await runPool({
    jobs,
    concurrency: o.concurrency,
    ...(o.budgetUsd === undefined ? {} : { budgetUsd: o.budgetUsd, reserve: true }),
    ...(o.onProgress ? { onProgress: o.onProgress } : {}),
    run: async ({ repeat, brief, condition, provider }) => {
      const layout = placements(o.seed, brief.id, repeat);
      const started_at = new Date().toISOString();
      const storeServers = servers.get(condition);
      if (!storeServers) throw new Error(`no servers for ${condition}`);
      let result: ProviderResult;
      try {
        result = await provider.run({
          prompt: brief,
          condition,
          server: arenaServer(storeServers, layout),
          systemPrompt: LAB_SYSTEM_PROMPT,
        });
      } catch (e) {
        result = { tool_calls: [], final_answer: "", stop_reason: null, usage: null, error: errorMessage(e) };
      }
      const { raw, ...rest } = result;
      if (rest.stop_reason === "refusal" && !rest.error) rest.error = "refusal";
      const turns = turnsOf(raw);
      const transcript: LabTranscript = {
        run_id: o.runId,
        brief_id: brief.id,
        condition,
        repeat,
        model: provider.model,
        provider: provider.name,
        seed: o.seed,
        layout,
        started_at,
        ...rest,
        turns,
      };
      const file = files.get(`${provider.model}|${condition}`);
      if (!file) throw new Error("no transcript file");
      appendFileSync(file.path, `${JSON.stringify(transcript)}\n`);
      trips.push({
        brief_id: brief.id,
        model: provider.model,
        condition,
        repeat,
        layout,
        grade: gradeTrip(brief, layout, o.catalogs, transcript),
        turns: turns.length,
        usage: rest.usage,
        transcript_ref: `${relative(REPO_ROOT, file.path)}#L${++file.lines}`,
      });
      return rest.usage ? o.costOf(provider.model, rest.usage) : null;
    },
  });

  const key = (t: GradedTrip) => `${t.model}|${t.condition}|${t.brief_id}|${String(t.repeat).padStart(4, "0")}`;
  trips.sort((a, b) => key(a).localeCompare(key(b)));
  return {
    trips,
    planned: jobs.length,
    transcript_files: [...files.values()].map((f) => relative(REPO_ROOT, f.path)),
    stopped_early: pool.stopped_early,
  };
}
