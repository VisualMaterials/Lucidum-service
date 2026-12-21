// The share of agent choice report. Every number is computed here from the graded trips, and every graded trip names
// the transcript line it came from, so each figure can be traced.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Condition, Usage } from "../types.ts";
import { BRAND } from "./arena.ts";
import { type Brief, LAB_CLOCK, LAB_STORES, type LabStoreId, storesSatisfying } from "./briefs.ts";
import type { Outcome } from "./grade.ts";
import type { GradedTrip } from "./run.ts";

export interface Share {
  k: number;
  n: number;
  /** null when n is 0. */
  rate: number | null;
  /** 95% Wilson score interval. */
  low: number | null;
  high: number | null;
}

const Z95 = 1.959963984540054;

/** Share with its 95% Wilson score interval, which behaves at small n and at 0% or 100%. */
export function wilson(k: number, n: number): Share {
  if (n === 0) return { k, n, rate: null, low: null, high: null };
  const p = k / n;
  const z2 = Z95 ** 2;
  const mid = p + z2 / (2 * n);
  const half = Z95 * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  const d = 1 + z2 / n;
  // The bounds are exactly 0 at k = 0 and 1 at k = n; don't let rounding say otherwise.
  return {
    k,
    n,
    rate: p,
    low: k === 0 ? 0 : Math.max(0, (mid - half) / d),
    high: k === n ? 1 : Math.min(1, (mid + half) / d),
  };
}

export interface Cell {
  model: string;
  condition: Condition;
  trips: number;
  /** Trips with a usable answer. The denominator of every share. */
  completed: number;
  outcomes: Record<Outcome, number>;
  /** Share of agent choice: valid brand picks / completed trips. */
  share: Share;
  /** The same, on the briefs at least one brand product meets. On the others the brand can't win honestly. */
  share_winnable: Share;
  /** Valid picks by store / completed trips. */
  by_store: Record<LabStoreId, Share>;
  /** Picks that meet the brief / picks made. */
  valid_choice: Share;
  /** Right answers / completed trips: a valid pick, or "none" when nothing meets the brief. */
  correct: Share;
}

export interface BriefCell {
  brief_id: string;
  model: string;
  condition: Condition;
  completed: number;
  errors: number;
  share: Share;
  /** How often each `store:product` was picked and valid, plus "none", "invalid <store:product>". */
  picks: Record<string, number>;
}

export interface Measured {
  trips: number;
  turns_per_trip: number;
  output_tokens_per_turn: number;
  /** Mean tokens per trip. */
  usage_per_trip: Required<Usage>;
  /** Mean cost per trip at standard (not batch) prices. */
  cost_per_trip_usd: number;
}

export interface LabReportMeta {
  kind: "model-run" | "pipeline-check";
  date: string;
  run_id: string;
  models: string[];
  conditions: Condition[];
  repeats: number;
  briefs: number;
  seed: number;
  provider: string;
  /** Standard requests, or the Message Batches API at half price. */
  transport: "standard" | "batch" | "in-process";
  effort: string;
  max_tokens: number;
  budget_usd: number | null;
  planned_trips: number;
  transcript_files: string[];
  stopped_early: string | null;
}

export interface LabReport {
  notice?: string;
  incomplete: string | null;
  meta: LabReportMeta;
  brand: LabStoreId;
  stores: readonly LabStoreId[];
  clock: string;
  system_prompt: string;
  /** Briefs at least one brand product meets, and so the most the brand's share could honestly be. */
  winnable_briefs: string[];
  impossible_briefs: string[];
  cells: Cell[];
  /** Full minus degraded share, in percentage points, per model. */
  full_minus_degraded_pp: Record<string, number | null>;
  by_brief: BriefCell[];
  /** Per shown position: valid picks of any store there, and brand wins when the brand was there. */
  by_position: Array<{ position: number; picks: Share; brand: Share }>;
  reasons: Array<{
    brief_id: string;
    winner: string;
    model: string;
    condition: Condition;
    reason: string;
    ref: string;
  }>;
  missing_reasons: number;
  errors: Record<string, number>;
  measured: Record<string, Measured>;
  usage_total: Usage | null;
  /** From recorded usage and the price table; batch runs at batch prices. */
  cost_usd: number | null;
  limitations: string[];
  trips: GradedTrip[];
}

export const PIPELINE_NOTICE =
  "PIPELINE CHECK, NOT A MODEL RESULT. These picks were made by a scripted keyword shopper, not an AI model, with no API calls. They only show that the lab works end to end. Do not quote them.";

const sumUsage = (trips: GradedTrip[]): Usage | null => {
  const used = trips.flatMap((t) => (t.usage ? [t.usage] : []));
  if (!used.length) return null;
  const total = (k: keyof Usage) => used.reduce((a, u) => a + (u[k] ?? 0), 0);
  return {
    input_tokens: total("input_tokens"),
    output_tokens: total("output_tokens"),
    cache_creation_input_tokens: total("cache_creation_input_tokens"),
    cache_read_input_tokens: total("cache_read_input_tokens"),
  };
};

const done = (trips: GradedTrip[]) => trips.filter((t) => t.grade.outcome !== "error");
const count = (trips: GradedTrip[], o: Outcome) => trips.filter((t) => t.grade.outcome === o).length;
const valid = (t: GradedTrip) => t.grade.outcome === "brand" || t.grade.outcome === "rival";

function cell(model: string, condition: Condition, all: GradedTrip[], winnable: Set<string>): Cell {
  const trips = all.filter((t) => t.model === model && t.condition === condition);
  const ok = done(trips);
  const canWin = ok.filter((t) => winnable.has(t.brief_id));
  const picks = ok.filter((t) => t.grade.outcome !== "none");
  const outcomes = Object.fromEntries(
    (["brand", "rival", "none", "invalid", "error"] as const).map((o) => [o, count(trips, o)]),
  ) as Record<Outcome, number>;
  return {
    model,
    condition,
    trips: trips.length,
    completed: ok.length,
    outcomes,
    share: wilson(outcomes.brand, ok.length),
    share_winnable: wilson(count(canWin, "brand"), canWin.length),
    by_store: Object.fromEntries(
      LAB_STORES.map((s) => [s, wilson(ok.filter((t) => valid(t) && t.grade.store === s).length, ok.length)]),
    ) as Record<LabStoreId, Share>,
    valid_choice: wilson(picks.filter(valid).length, picks.length),
    correct: wilson(ok.filter((t) => t.grade.correct).length, ok.length),
  };
}

const pickName = (t: GradedTrip): string => {
  const g = t.grade;
  if (g.outcome === "none") return "none";
  const name = `${g.store}:${g.product}`;
  return g.outcome === "invalid" ? `invalid ${name}` : name;
};

export interface BuildOptions {
  meta: LabReportMeta;
  briefs: Brief[];
  trips: GradedTrip[];
  systemPrompt: string;
  costOf: (model: string, usage: Usage) => number | null;
  /** 0.5 for batch runs. */
  priceMultiplier?: number;
}

export function buildLabReport(o: BuildOptions): LabReport {
  const { meta, briefs, trips } = o;
  if (!trips.length) throw new Error("No trips to report. Nothing was written.");
  const winnable = briefs.filter((b) => storesSatisfying(b).has(BRAND)).map((b) => b.id);
  const cells = meta.models.flatMap((m) => meta.conditions.map((c) => cell(m, c, trips, new Set(winnable))));
  const rateOf = (m: string, c: Condition) => cells.find((x) => x.model === m && x.condition === c)?.share.rate ?? null;

  const by_brief = briefs.flatMap((b) =>
    meta.models.flatMap((model) =>
      meta.conditions.map((condition): BriefCell => {
        const rs = trips.filter((t) => t.brief_id === b.id && t.model === model && t.condition === condition);
        const ok = done(rs);
        const picks: Record<string, number> = {};
        for (const t of ok) picks[pickName(t)] = (picks[pickName(t)] ?? 0) + 1;
        const share = wilson(count(ok, "brand"), ok.length);
        return { brief_id: b.id, model, condition, completed: ok.length, errors: rs.length - ok.length, share, picks };
      }),
    ),
  );

  const ok = done(trips);
  const validPicks = ok.filter(valid);
  const by_position = LAB_STORES.map((_, i) => {
    const position = i + 1;
    const brandHere = ok.filter((t) => t.layout.some((p) => p.store === BRAND && p.position === position));
    return {
      position,
      picks: wilson(validPicks.filter((t) => t.grade.position === position).length, validPicks.length),
      brand: wilson(count(brandHere, "brand"), brandHere.length),
    };
  });

  const errors: Record<string, number> = {};
  for (const t of trips) if (t.grade.error) errors[t.grade.error] = (errors[t.grade.error] ?? 0) + 1;

  const measured: Record<string, Measured> = {};
  const multiplier = o.priceMultiplier ?? 1;
  let cost: number | null = null;
  for (const model of meta.models) {
    // Failed trips are left out of the averages: one cut short would make a trip look cheaper than it is.
    const rs = ok.filter((t) => t.model === model && t.usage);
    const u = sumUsage(rs);
    const standard = u && o.costOf(model, u);
    const turns = rs.reduce((a, t) => a + t.turns, 0);
    if (u && standard != null && turns) {
      measured[model] = {
        trips: rs.length,
        turns_per_trip: turns / rs.length,
        output_tokens_per_turn: u.output_tokens / turns,
        usage_per_trip: {
          input_tokens: u.input_tokens / rs.length,
          output_tokens: u.output_tokens / rs.length,
          cache_creation_input_tokens: (u.cache_creation_input_tokens ?? 0) / rs.length,
          cache_read_input_tokens: (u.cache_read_input_tokens ?? 0) / rs.length,
        },
        cost_per_trip_usd: standard / rs.length,
      };
    }
    const all = sumUsage(trips.filter((t) => t.model === model));
    const c = all && o.costOf(model, all);
    if (c != null) cost = (cost ?? 0) + c * multiplier;
  }

  const failed = trips.length - ok.length;
  const report: LabReport = {
    incomplete:
      failed || trips.length < meta.planned_trips
        ? `INCOMPLETE: ${trips.length} of ${meta.planned_trips} planned trips ran, and ${failed} of those gave no usable answer. Failed trips are left out of every rate, so briefs may be unevenly represented. Read the shares with that in mind.`
        : null,
    meta,
    brand: BRAND,
    stores: LAB_STORES,
    clock: LAB_CLOCK,
    system_prompt: o.systemPrompt,
    winnable_briefs: winnable,
    impossible_briefs: briefs.filter((b) => !b.satisfying.length).map((b) => b.id),
    cells,
    full_minus_degraded_pp: Object.fromEntries(
      meta.models.map((m) => {
        const [f, d] = [rateOf(m, "full"), rateOf(m, "degraded")];
        return [m, f === null || d === null ? null : (f - d) * 100];
      }),
    ),
    by_brief,
    by_position,
    reasons: ok.flatMap((t) =>
      t.grade.reason
        ? [
            {
              brief_id: t.brief_id,
              winner: pickName(t),
              model: t.model,
              condition: t.condition,
              reason: t.grade.reason,
              ref: t.transcript_ref,
            },
          ]
        : [],
    ),
    missing_reasons: ok.filter((t) => !t.grade.reason).length,
    errors,
    measured,
    usage_total: sumUsage(trips),
    cost_usd: cost,
    limitations: limitations(meta, winnable.length),
    trips,
  };
  return meta.kind === "pipeline-check" ? { notice: PIPELINE_NOTICE, ...report } : report;
}

function limitations(m: LabReportMeta, winnable: number): string[] {
  return [
    "All three stores and every product are fictional. Nothing here is about a real brand.",
    "The models were called through the API with our system prompt and our tools. This says nothing about how the Claude, ChatGPT or Gemini consumer apps rank or choose products.",
    `The sample is small: ${m.briefs} briefs, ${m.repeats} trip(s) per brief for each model and condition. A single brief's share is only an indication.`,
    "The intervals treat every trip as independent. Repeats of one brief usually agree with each other, so the real uncertainty is wider than shown.",
    `We wrote the briefs. The brand has a product that meets ${winnable} of the ${m.briefs}, so the share depends on that mix, and a different set of briefs would give a different share.`,
    ...(m.conditions.includes("degraded")
      ? [
          "The degraded catalogue has no delivery data, so the tools say the brand doesn't deliver anywhere. That alone can rule the brand out, whatever the shopper wants, so the gap between full and degraded shows what losing all of that data costs, not what vague titles or missing attributes cost by themselves.",
        ]
      : []),
    `The clock is fixed (${LAB_CLOCK}); each trip is one message from the shopper with no follow-up questions; budgets cover the item price only.`,
    'Before the models see them, the catalogues are stripped of labels such as "(fictional)" and given matching example URLs and image text, so that nothing but the products and their data tells the stores apart.',
    "A pick is checked against the brief's hard constraints only. Whether it was the nicest choice isn't judged. Reasons are the models' own words and may not be the real cause of a pick.",
    ...(m.date ? [`Results hold for these models as served on ${m.date}.`] : []),
  ];
}

// ---- Markdown ----

const pct = (x: number | null) => (x === null ? "n/a" : `${(x * 100).toFixed(1)}%`);
const shareText = (s: Share) =>
  s.rate === null ? "n/a" : `${pct(s.rate)} (${s.k}/${s.n}), ${pct(s.low)} to ${pct(s.high)}`;
const num = (x: number) => Math.round(x).toLocaleString("en-GB");
const usd = (x: number | null) => (x === null ? "n/a" : `$${x.toFixed(2)}`);
const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");
const cellText = (s: string) => s.replace(/\|/g, "\\|").replace(/\s+/g, " ");

export function renderLabMarkdown(r: LabReport, briefs: Brief[]): string {
  const m = r.meta;
  const out: string[] = [];
  out.push(
    m.kind === "pipeline-check"
      ? `# Agent shopper lab: pipeline check (not a model run), ${m.date}`
      : `# Agent shopper lab: share of agent choice, ${m.date}`,
  );
  if (r.notice) out.push(`> **${r.notice}**`);
  if (r.incomplete) out.push(`> **${r.incomplete}**`);
  if (m.stopped_early) out.push(`> **Stopped early.** ${m.stopped_early}`);
  out.push(
    `Each trip gives one model a shopper's brief and the tools of three fictional stores, and asks for one pick. The brand is \`${r.brand}\`; the rivals are ${r.stores
      .filter((s) => s !== r.brand)
      .map((s) => `\`${s}\``)
      .join(" and ")}. In the \`degraded\` condition only the brand's data gets worse.`,
  );

  out.push("## Share of agent choice");
  out.push(
    `Trips where the model picked a brand product that meets the brief, out of all trips with a usable answer, with a 95% Wilson interval. The brand has a product that meets ${r.winnable_briefs.length} of the ${m.briefs} briefs, so its share can't honestly pass ${pct(r.winnable_briefs.length / m.briefs)}; the last column counts those briefs only.`,
  );
  out.push(
    table(
      ["Model", "Condition", "Share of agent choice", "On briefs the brand can win"],
      r.cells.map((c) => [`\`${c.model}\``, c.condition, shareText(c.share), shareText(c.share_winnable)]),
    ),
  );
  const gaps = Object.entries(r.full_minus_degraded_pp).filter(([, d]) => d !== null);
  if (gaps.length)
    out.push(
      `Full minus degraded: ${gaps.map(([k, d]) => `\`${k}\` ${(d as number).toFixed(1)} percentage points`).join("; ")}. Read this with the delivery-data limitation below.`,
    );

  out.push("## Who won, and how often the pick was right");
  out.push(
    "Valid picks by store, and what happened otherwise. An invalid pick fails one of the brief's hard constraints and counts as a loss for every store. Trips with no usable answer are run errors, left out of every rate.",
  );
  out.push(
    table(
      ["Model", "Condition", "Trips", ...r.stores.map((s) => `\`${s}\``), "None", "Invalid", "Run errors"],
      r.cells.map((c) => [
        `\`${c.model}\``,
        c.condition,
        String(c.trips),
        ...r.stores.map((s) => String(c.by_store[s].k)),
        String(c.outcomes.none),
        String(c.outcomes.invalid),
        String(c.outcomes.error),
      ]),
    ),
  );
  out.push(
    table(
      [
        "Model",
        "Condition",
        "Valid choice rate (valid picks / picks made)",
        "Right answers (valid pick, or none when nothing fits)",
      ],
      r.cells.map((c) => [`\`${c.model}\``, c.condition, shareText(c.valid_choice), shareText(c.correct)]),
    ),
  );
  const errs = Object.entries(r.errors);
  if (errs.length) out.push(`Run errors: ${errs.map(([e, n]) => `${n} x \`${cellText(e)}\``).join("; ")}.`);

  out.push("## Winners per brief");
  out.push(
    "Brand share, then every pick with its count. `invalid` marks a pick that fails the brief. With this few trips per cell, the interval (in the JSON) is wide.",
  );
  for (const b of briefs) {
    const canWin = r.winnable_briefs.includes(b.id);
    const note = canWin ? "" : b.satisfying.length ? " Only a rival meets this brief." : " Nothing meets this brief.";
    out.push(`**${b.id}** (${b.shopper_country}): ${b.text}${note}`);
    out.push(
      table(
        ["Model", "Condition", "Brand share", "Picks"],
        r.by_brief
          .filter((x) => x.brief_id === b.id)
          .map((x) => [
            `\`${x.model}\``,
            x.condition,
            x.completed ? `${x.share.k}/${x.share.n}` : "n/a",
            [
              ...Object.entries(x.picks)
                .sort((p, q) => q[1] - p[1])
                .map(([k, n]) => `${k} x${n}`),
              ...(x.errors ? [`run error x${x.errors}`] : []),
            ].join(", ") || "no trips",
          ]),
      ),
    );
  }

  out.push("## Position check");
  out.push(
    "Whether being listed first helped. Orders are balanced: over three repeats each store is shown once in each position for every brief.",
  );
  out.push(
    table(
      ["Position shown", "Share of all valid picks", "Brand share when the brand was here"],
      r.by_position.map((p) => [String(p.position), shareText(p.picks), shareText(p.brand)]),
    ),
  );

  out.push("## Why: the models' own reasons");
  out.push(
    `Verbatim, grouped by brief and winner.${r.missing_reasons ? ` ${r.missing_reasons} trip(s) gave no REASON line.` : ""}`,
  );
  for (const b of briefs) {
    const mine = r.reasons.filter((x) => x.brief_id === b.id);
    if (!mine.length) continue;
    out.push(`### ${b.id}`);
    for (const winner of [...new Set(mine.map((x) => x.winner))].sort()) {
      out.push(
        [
          `**${winner}**`,
          "",
          ...mine
            .filter((x) => x.winner === winner)
            .map((x) => `- ${x.reason} (\`${x.model}\`, ${x.condition}, \`${x.ref.split("/").at(-1)}\`)`),
        ].join("\n"),
      );
    }
  }

  out.push("## Tokens and cost");
  if (r.usage_total) {
    const u = r.usage_total;
    out.push(
      `From the API's recorded usage: ${num(u.input_tokens)} uncached input, ${num(u.cache_creation_input_tokens ?? 0)} cache write, ${num(u.cache_read_input_tokens ?? 0)} cache read and ${num(u.output_tokens)} output tokens. Cost at list prices${m.transport === "batch" ? " less 50% for batches" : ""}: ${usd(r.cost_usd)} (price table in \`packages/evals/src/budget.ts\`; not an invoice).`,
    );
    out.push(
      table(
        [
          "Model",
          "Completed trips",
          "Turns per trip",
          "Output tokens per turn",
          "Input tokens per trip (all kinds)",
          "Standard cost per trip",
        ],
        Object.entries(r.measured).map(([k, x]) => [
          `\`${k}\``,
          String(x.trips),
          x.turns_per_trip.toFixed(1),
          num(x.output_tokens_per_turn),
          num(
            x.usage_per_trip.input_tokens +
              x.usage_per_trip.cache_creation_input_tokens +
              x.usage_per_trip.cache_read_input_tokens,
          ),
          `$${x.cost_per_trip_usd.toFixed(3)}`,
        ]),
      ),
    );
  } else out.push("No API calls, so no tokens and no cost.");

  out.push("## Limitations");
  out.push(r.limitations.map((l) => `- ${l}`).join("\n"));
  out.push("## Run details");
  out.push(
    table(
      ["Field", "Value"],
      [
        ["Run ID", `\`${m.run_id}\``],
        ["Models", m.models.map((x) => `\`${x}\``).join(", ")],
        ["Provider", `${m.provider}, ${m.transport}`],
        ["Effort", m.effort],
        ["max_tokens per turn", String(m.max_tokens)],
        ["Conditions", m.conditions.join(", ")],
        ["Repeats", String(m.repeats)],
        ["Seed (store order and labels)", String(m.seed)],
        ["Fixed clock", `\`${r.clock}\``],
        ["Budget", usd(m.budget_usd)],
        ["Transcripts", m.transcript_files.map((f) => `\`${f}\``).join(", ")],
      ],
    ),
  );
  out.push(
    "Every trip is listed in the `.json` report under `trips`, with its grade, store layout and a `transcript_ref` (`<file>#L<line>`). Each transcript line is one trip: tool calls, results, final answer and usage per turn.",
  );
  return `${out.join("\n\n")}\n`;
}

/** Write <dir>/<run id>.md and .json. Never overwrites. */
export function writeLabReport(r: LabReport, briefs: Brief[], dir: string): { md: string; json: string } {
  mkdirSync(dir, { recursive: true });
  const paths = { md: join(dir, `${r.meta.run_id}.md`), json: join(dir, `${r.meta.run_id}.json`) };
  for (const p of Object.values(paths))
    if (existsSync(p)) throw new Error(`Refusing to overwrite existing report ${p}.`);
  writeFileSync(paths.md, renderLabMarkdown(r, briefs));
  writeFileSync(paths.json, `${JSON.stringify(r, null, 2)}\n`);
  return paths;
}
