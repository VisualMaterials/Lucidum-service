// What a lab run will cost, from what earlier trips really used.
//
// The evals' guard assumes max_tokens of output on every turn, many times what a trip uses. The lab instead reads the
// per-trip averages an earlier lab report recorded. Without one there is nothing to go on but the spec's guess, so
// only a small measuring run may start.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { costUsd } from "../budget.ts";
import type { Usage } from "../types.ts";
import type { LabReport, Measured } from "./report.ts";

/** The spec's guess for one trip (specs/agent-lab/README.md, section 5), used until there is a measurement. */
export const UNMEASURED_TRIP: Usage = { input_tokens: 40_000, output_tokens: 2_500 };
/** The most trips a run may plan while any of its models is unmeasured. */
export const MAX_UNMEASURED_TRIPS = 12;

export interface ModelPlan {
  model: string;
  trips: number;
  measured: Measured | null;
  /** The report the measurement came from. */
  source: string | null;
  cost_per_trip_usd: number | null;
  cost_usd: number | null;
}

export interface LabPlan {
  models: ModelPlan[];
  trips: number;
  /** null when any model has no price. */
  cost_usd: number | null;
}

/** The newest measurement of each model among a folder's lab reports (or one given report file). */
export function loadMeasurements(path: string): Record<string, { measured: Measured; source: string }> {
  if (!existsSync(path)) return {};
  const files = path.endsWith(".json")
    ? [path]
    : readdirSync(path)
        .filter((f) => f.endsWith(".json"))
        .sort()
        .map((f) => join(path, f));
  const out: Record<string, { measured: Measured; source: string }> = {};
  for (const f of files) {
    const r = JSON.parse(readFileSync(f, "utf8")) as Pick<LabReport, "measured">;
    for (const [model, measured] of Object.entries(r.measured ?? {})) out[model] = { measured, source: f };
  }
  return out;
}

export function planLab(o: {
  models: string[];
  tripsPerModel: number;
  measurements: ReturnType<typeof loadMeasurements>;
  batch: boolean;
}): LabPlan {
  const models = o.models.map((model): ModelPlan => {
    const m = o.measurements[model];
    const u = m?.measured.usage_per_trip ?? UNMEASURED_TRIP;
    // Batch cache hits are best effort, so a batch estimate charges every input token in full, then halves the lot.
    const cost = o.batch
      ? costUsd(model, {
          input_tokens: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
          output_tokens: u.output_tokens,
        })
      : costUsd(model, u);
    const perTrip = cost === null ? null : cost * (o.batch ? 0.5 : 1);
    return {
      model,
      trips: o.tripsPerModel,
      measured: m?.measured ?? null,
      source: m?.source ?? null,
      cost_per_trip_usd: perTrip,
      cost_usd: perTrip === null ? null : perTrip * o.tripsPerModel,
    };
  });
  const costs = models.map((m) => m.cost_usd);
  return {
    models,
    trips: models.reduce((a, m) => a + m.trips, 0),
    cost_usd: costs.some((c) => c === null) ? null : costs.reduce<number>((a, c) => a + (c ?? 0), 0),
  };
}

/** A reason to refuse, or null if the run may start. */
export function labRefusal(plan: LabPlan, budgetUsd: number | undefined): string | null {
  if (budgetUsd === undefined || !(budgetUsd > 0)) return "No budget set. Pass --budget-usd or set EVALS_BUDGET_USD.";
  const unpriced = plan.models.filter((m) => m.cost_usd === null).map((m) => m.model);
  if (unpriced.length || plan.cost_usd === null)
    return `No price for ${unpriced.join(", ")} in PRICES_USD_PER_MTOK, so the run cannot be budgeted.`;
  const unmeasured = plan.models.filter((m) => !m.measured).map((m) => m.model);
  if (unmeasured.length && plan.trips > MAX_UNMEASURED_TRIPS)
    return `No measured cost per trip for ${unmeasured.join(", ")}. First run at most ${MAX_UNMEASURED_TRIPS} trips (e.g. --limit 2 --repeats 1), then pass that report with --measured-from.`;
  if (plan.cost_usd > budgetUsd)
    return `Estimated cost $${plan.cost_usd.toFixed(2)} is above the budget of $${budgetUsd.toFixed(2)}. Lower --repeats or --limit, use --batch, or raise the budget.`;
  return null;
}

export function formatLabPlan(plan: LabPlan, batch: boolean): string {
  const usd = (x: number | null, d = 2) => (x === null ? "unknown (no price)" : `$${x.toFixed(d)}`);
  return [
    `Trips:          ${plan.trips}`,
    ...plan.models.flatMap((m) => [
      `${m.model}: ${m.trips} trips x ${usd(m.cost_per_trip_usd, 3)} = ${usd(m.cost_usd)}`,
      m.measured
        ? `  measured over ${m.measured.trips} trips: ${m.measured.turns_per_trip.toFixed(1)} turns per trip, ${Math.round(m.measured.output_tokens_per_turn)} output tokens per turn (${m.source})`
        : "  NOT MEASURED: the spec's guess of 40,000 input and 2,500 output tokens per trip",
    ]),
    `Estimated cost: ${usd(plan.cost_usd)}${batch ? " at batch prices (50% off, no cache hits assumed)" : ""}. An average, not a worst case; the run also stops itself at the budget.`,
  ].join("\n");
}
