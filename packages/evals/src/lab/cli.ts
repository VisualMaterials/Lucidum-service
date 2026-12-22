// pnpm lab:run [options]
//
//   --dry-run                Print the trip count and estimated cost. Makes no API calls.
//   --models <list>          Claude model IDs (default claude-opus-5-5,claude-sonnet-5-5)
//   --conditions <list>      full,degraded (default both)
//   --repeats <n>            Trips per brief, condition and model (default 3; multiples of 3 balance store order)
//   --budget-usd <n>         Refuse to start if the estimate is above this, and stop at it. Or EVALS_BUDGET_USD.
//   --batch                  Use the Message Batches API: half price, but each tool round is a batch (up to 24 h)
//   --limit <n>              Only the first n briefs (measuring runs)
//   --seed <n>               Seed for store order and labels (default 1)
//   --measured-from <path>   Lab report (or folder of them) to take the measured cost per trip from
//                            (default evals/reports/lab)
//   --effort <level>         Optional output_config.effort for every model (default: each model's API default)
//   --concurrency <n>        Trips at once (default 4; --batch runs them all at once)
//   --max-tokens <n>         max_tokens per turn (default 8000)
//   --out <dir>              Write the report and transcripts here instead of evals/ (measuring runs)
//   --provider scripted      Pipeline check with a scripted, non-model shopper. No API calls.
//   --date <YYYY-MM-DD>      Report date (default today, UTC)
//
// The API key is read only from ANTHROPIC_API_KEY.
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { costUsd, DEFAULT_MAX_TOKENS } from "../budget.ts";
import { REPO_ROOT } from "../prompts.ts";
import { type AnthropicOptions, anthropicLocalProvider, makeClient } from "../providers/anthropic.ts";
import type { Condition, Usage } from "../types.ts";
import { CONDITION_TRANSFORMS, packStores } from "./arena.ts";
import { BATCH_PRICE_MULTIPLIER, batchSender } from "./batch.ts";
import { checkBriefs, LAB_CLOCK, loadBriefs, loadLabCatalogs } from "./briefs.ts";
import { LAB_SYSTEM_PROMPT } from "./grade.ts";
import { formatLabPlan, labRefusal, loadMeasurements, planLab } from "./plan.ts";
import { buildLabReport, writeLabReport } from "./report.ts";
import { type LabProvider, runLab } from "./run.ts";
import { scriptedShopper } from "./scripted.ts";

export interface LabIo {
  env: Record<string, string | undefined>;
  log: (line: string) => void;
  /** Test hook. */
  makeProvider?: (opts: AnthropicOptions) => LabProvider;
}

/** Three stores need more rounds than one: up to a search, a product and a delivery call for each. */
const MAX_ROUNDS = 16;
const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;

function positiveInt(raw: string | undefined, flag: string): number {
  const n = Number(raw);
  if (!raw?.trim() || !Number.isInteger(n) || n < 1)
    throw new Error(`${flag} must be a positive integer (got ${JSON.stringify(raw)})`);
  return n;
}
const list = (raw: string) => [
  ...new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  ),
];

/** Returns the process exit code: 0 done, 2 refused, 3 report incomplete. */
export async function main(argv: string[], io: LabIo): Promise<number> {
  const { values: v } = parseArgs({
    args: argv,
    options: {
      "dry-run": { type: "boolean", default: false },
      batch: { type: "boolean", default: false },
      provider: { type: "string", default: "anthropic" },
      models: { type: "string", default: "claude-opus-5-5,claude-sonnet-5-5" },
      conditions: { type: "string", default: "full,degraded" },
      repeats: { type: "string", default: "3" },
      limit: { type: "string" },
      seed: { type: "string", default: "1" },
      "budget-usd": { type: "string" },
      "measured-from": { type: "string", default: join(REPO_ROOT, "evals/reports/lab") },
      effort: { type: "string" },
      concurrency: { type: "string", default: "4" },
      "max-tokens": { type: "string", default: String(DEFAULT_MAX_TOKENS) },
      out: { type: "string" },
      date: { type: "string" },
    },
    allowPositionals: false,
  });
  if (v.provider !== "anthropic" && v.provider !== "scripted") throw new Error(`Unknown provider ${v.provider}`);
  const scripted = v.provider === "scripted";
  const models = scripted ? ["scripted-shopper"] : list(v.models);
  if (!models.length) throw new Error("--models must name at least one model");
  const conditions = list(v.conditions) as Condition[];
  for (const c of conditions) if (!Object.hasOwn(CONDITION_TRANSFORMS, c)) throw new Error(`Unknown condition ${c}`);
  if (!conditions.length) throw new Error("--conditions must name at least one condition");
  const repeats = positiveInt(v.repeats, "--repeats");
  const seed = positiveInt(v.seed, "--seed");
  const maxTokens = positiveInt(v["max-tokens"], "--max-tokens");
  const limit = v.limit === undefined ? undefined : positiveInt(v.limit, "--limit");
  if (v.effort && !(EFFORTS as readonly string[]).includes(v.effort))
    throw new Error(`--effort must be one of ${EFFORTS.join(", ")}`);
  const batch = v.batch && !scripted;

  const catalogs = loadLabCatalogs();
  const allBriefs = loadBriefs();
  const problems = checkBriefs(allBriefs, catalogs);
  if (problems.length) {
    for (const p of problems) io.log(`✗ ${p.id}: ${p.problem}`);
    io.log("Refusing to start: the briefs don't match the catalogues. See pnpm lab:briefs.");
    return 2;
  }
  const briefs = allBriefs.slice(0, limit);
  const tripsPerModel = briefs.length * conditions.length * repeats;
  const concurrency = batch ? tripsPerModel * models.length : positiveInt(v.concurrency, "--concurrency");

  const budgetRaw = v["budget-usd"] ?? io.env.EVALS_BUDGET_USD;
  const budgetUsd = budgetRaw === undefined ? undefined : Number(budgetRaw);
  if (scripted) {
    io.log(`Scripted shopper: ${tripsPerModel} in-process trips, 0 API calls, no cost.`);
    if (v["dry-run"]) return 0;
  } else {
    const measurements = loadMeasurements(resolve(v["measured-from"]));
    const plan = planLab({ models, tripsPerModel, measurements, batch });
    const refusal = labRefusal(plan, budgetUsd);
    if (v["dry-run"]) io.log("DRY RUN: no API calls made.");
    io.log(
      `${briefs.length} briefs x ${conditions.length} condition(s) x ${repeats} repeat(s) x ${models.length} model(s)`,
    );
    io.log(formatLabPlan(plan, batch));
    if (v["dry-run"]) {
      io.log(refusal ? `Budget guard: a real run would REFUSE. ${refusal}` : "Budget guard: a real run would start.");
      return 0;
    }
    if (refusal) {
      io.log(`Refusing to start. ${refusal}`);
      return 2;
    }
  }
  const apiKey = io.env.ANTHROPIC_API_KEY ?? "";
  if (!scripted && !apiKey) {
    io.log("ANTHROPIC_API_KEY is not set. The key is read only from the environment.");
    return 2;
  }

  // The stores' arrival dates and the briefs' ground truth must use the same instant.
  if (process.env.CLOCK_FIXED !== undefined && process.env.CLOCK_FIXED !== LAB_CLOCK) {
    io.log(`CLOCK_FIXED is ${process.env.CLOCK_FIXED}, but the briefs are written for ${LAB_CLOCK}. Unset it.`);
    return 2;
  }
  process.env.CLOCK_FIXED = LAB_CLOCK;

  const multiplier = batch ? BATCH_PRICE_MULTIPLIER : 1;
  const costOf = (model: string, usage: Usage) => {
    const c = costUsd(model, usage);
    return c === null ? null : c * multiplier;
  };
  // Rate limits are likely with several trips at once, and a dropped trip leaves a hole in the results.
  const client = { apiKey, maxRetries: 6 };
  const send = batch
    ? batchSender({
        client: makeClient(client),
        budgetUsd: budgetUsd as number,
        costOf: (model, u) =>
          costOf(model, {
            input_tokens: u.input_tokens,
            output_tokens: u.output_tokens,
            cache_creation_input_tokens: u.cache_creation_input_tokens ?? 0,
            cache_read_input_tokens: u.cache_read_input_tokens ?? 0,
          }) ?? 0,
        log: io.log,
      })
    : undefined;
  const providers = scripted
    ? [scriptedShopper()]
    : models.map((model) =>
        (io.makeProvider ?? anthropicLocalProvider)({
          ...client,
          model,
          maxTokens,
          cache: true,
          maxRounds: MAX_ROUNDS,
          ...(send ? { send } : {}),
          ...(v.effort ? { effort: v.effort as (typeof EFFORTS)[number] } : {}),
        }),
      );

  const date = v.date ?? new Date().toISOString().slice(0, 10);
  const runId = `${date}-${scripted ? "scripted-" : ""}${Date.now().toString(36)}`;
  // Pipeline checks never go in evals/reports or evals/transcripts, which hold real results only.
  const base = v.out ? resolve(v.out) : join(REPO_ROOT, scripted ? "evals/examples/lab-pipeline-check" : "evals");
  const ownFolder = Boolean(v.out) || scripted;
  const run = await runLab({
    runId,
    briefs,
    conditions,
    repeats,
    seed,
    providers,
    stores: packStores(catalogs),
    catalogs,
    transcriptsDir: join(base, ownFolder ? "transcripts" : "transcripts/lab"),
    concurrency,
    costOf,
    ...(scripted || budgetUsd === undefined ? {} : { budgetUsd }),
    onProgress: (d, t) => {
      if (d % 10 === 0 || d === t) io.log(`  ${d}/${t} trips`);
    },
  });
  if (run.stopped_early) io.log(`Stopped early: ${run.stopped_early}`);

  const report = buildLabReport({
    meta: {
      kind: scripted ? "pipeline-check" : "model-run",
      date,
      run_id: runId,
      models,
      conditions,
      repeats,
      briefs: briefs.length,
      seed,
      provider: providers[0]?.name ?? "none",
      transport: scripted ? "in-process" : batch ? "batch" : "standard",
      effort: scripted ? "n/a" : (v.effort ?? "each model's API default"),
      max_tokens: maxTokens,
      budget_usd: scripted ? null : (budgetUsd ?? null),
      planned_trips: run.planned,
      transcript_files: run.transcript_files,
      stopped_early: run.stopped_early,
    },
    briefs,
    trips: run.trips,
    systemPrompt: LAB_SYSTEM_PROMPT,
    costOf: costUsd,
    priceMultiplier: multiplier,
  });
  const paths = writeLabReport(report, briefs, ownFolder ? base : join(base, "reports/lab"));
  io.log(`Report: ${paths.md}`);
  io.log(`        ${paths.json}`);
  if (report.cost_usd !== null) io.log(`Cost from recorded usage: $${report.cost_usd.toFixed(2)}`);
  if (report.incomplete) {
    io.log(report.incomplete);
    return 3;
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2), { env: process.env, log: (l) => console.log(l) }).then(
    (code) => process.exit(code),
    (e: unknown) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    },
  );
}
