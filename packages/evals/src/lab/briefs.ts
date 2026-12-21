// Agent shopper lab briefs and their ground truth (specs/agent-lab/01-rival-stores-and-briefs.md).
//
// A brief is one shopper's request with hard constraints. `satisfying` lists every `store:product`
// across the lab's three stores that meets them, worked out here from the catalogues, so the list can
// be recomputed and checked rather than trusted. The trip runner (AL2) grades a pick with the same
// `meetsBrief`, so the stored ground truth and the grade cannot disagree.
//
// Rules, all deterministic:
// - Price: some in-stock variant's GBP price is at most `max_price_gbp`. Item price only, not shipping.
//   Budgets are in pounds for every shopper (the briefs are written for a UK shopper, sending abroad when
//   `shopper_country` isn't GB).
// - Delivery: the item has a shipping option for `shopper_country`. With `arrive_by`, some option's
//   latest estimated arrival (spec 02's `estimateArrival`, the store's own dispatch rules, `LAB_CLOCK`)
//   is on or before that date.
// - Attributes: every predicate holds. Text compares case-insensitively; a missing attribute never holds.
// - Kind: with `tags_any`, the item has at least one of those tags; with `tags_none`, none of those.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { estimateArrival, loadCatalog } from "@agent-ready/catalog-core";
import type { Catalog, CatalogItem } from "@agent-ready/contracts";
import { EVAL_CLOCK } from "../arrival.ts";
import { REPO_ROOT } from "../prompts.ts";

/** The instant every lab trip and every brief's ground truth uses: Monday 7 December 2026, 10:00 in London. */
export const LAB_CLOCK = EVAL_CLOCK;

/** The brand store first, then the two fictional rivals (sites/<id>/, lab packs). */
export const LAB_STORES = ["sorrel-and-fig", "thimble-and-pine", "morrow-and-quill"] as const;
export type LabStoreId = (typeof LAB_STORES)[number];

export const BRIEFS_PATH = join(REPO_ROOT, "evals/lab/briefs.jsonl");

export type AttributePredicate =
  | { key: string; equals: string }
  | { key: string; includes: string }
  | { key: string; starts_with: string }
  /** The attribute is stated at all (e.g. `burn_time_hours`: it is a candle, not a snuffer). */
  | { key: string; present: true }
  | { any: AttributePredicate[] };

export interface BriefConstraints {
  max_price_gbp?: number;
  /** ISO date, in the shopper's own calendar. */
  arrive_by?: string;
  attributes?: AttributePredicate[];
  tags_any?: string[];
  /** The item has none of these tags (e.g. "refill" when the shopper wants the thing itself). */
  tags_none?: string[];
}

export interface Brief {
  id: string;
  text: string;
  shopper_country: string;
  constraints: BriefConstraints;
  /** Every `store:product` meeting the constraints, sorted. Empty means nothing satisfies the brief. */
  satisfying: string[];
  notes: string;
}

export type LabCatalogs = Record<LabStoreId, Catalog>;

/** The three lab catalogues, read through each site pack's site.json. */
export function loadLabCatalogs(sitesDir: string = join(REPO_ROOT, "sites")): LabCatalogs {
  const entries = LAB_STORES.map((id) => {
    const dir = join(sitesDir, id);
    const site = JSON.parse(readFileSync(join(dir, "site.json"), "utf8")) as { catalog: { path: string } };
    return [id, loadCatalog(join(dir, site.catalog.path))] as const;
  });
  return Object.fromEntries(entries) as LabCatalogs;
}

export function loadBriefs(path: string = BRIEFS_PATH): Brief[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l, i) => {
      try {
        return JSON.parse(l) as Brief;
      } catch (e) {
        throw new Error(`${path} line ${i + 1}: ${(e as Error).message}`);
      }
    });
}

const lower = (s: string) => s.toLowerCase();

export function attributeHolds(item: CatalogItem, p: AttributePredicate): boolean {
  if ("any" in p) return p.any.some((q) => attributeHolds(item, q));
  const raw = item.attributes[p.key];
  if (raw === undefined) return false;
  if ("present" in p) return true;
  const v = lower(raw);
  if ("equals" in p) return v === lower(p.equals);
  if ("includes" in p) return v.includes(lower(p.includes));
  return v.startsWith(lower(p.starts_with));
}

/** Lowest GBP price among in-stock variants, or undefined when nothing is in stock in GBP. */
export function lowestInStockGbp(item: CatalogItem): number | undefined {
  const amounts = item.variants
    .filter((v) => v.stock > 0)
    .flatMap((v) => v.prices.filter((p) => p.currency === "GBP").map((p) => Number(p.amount)));
  return amounts.length ? Math.min(...amounts) : undefined;
}

/** Latest estimated arrival of the item's fastest option to a country, or undefined if it doesn't ship there. */
export function bestLatestArrival(item: CatalogItem, catalog: Catalog, country: string): string | undefined {
  const options = item.shipping.filter((o) => o.country === country);
  if (!options.length) return undefined;
  const dispatch = catalog.store.dispatch;
  if (!dispatch) throw new Error(`${catalog.store.name} has no dispatch rules, so arrival dates can't be worked out`);
  return options.map((o) => estimateArrival(o, new Date(LAB_CLOCK), dispatch).estimated_arrival.latest).sort()[0];
}

/** The constraints a product fails, empty when it meets the brief. */
export function unmetConstraints(
  brief: Pick<Brief, "shopper_country" | "constraints">,
  item: CatalogItem,
  catalog: Catalog,
): string[] {
  const c = brief.constraints;
  const out: string[] = [];
  const price = lowestInStockGbp(item);
  if (price === undefined) out.push("out of stock");
  else if (c.max_price_gbp !== undefined && price > c.max_price_gbp) out.push(`£${price} is over £${c.max_price_gbp}`);
  const arrival = bestLatestArrival(item, catalog, brief.shopper_country);
  if (arrival === undefined) out.push(`doesn't ship to ${brief.shopper_country}`);
  else if (c.arrive_by && arrival > c.arrive_by) out.push(`arrives by ${arrival}, after ${c.arrive_by}`);
  for (const p of c.attributes ?? []) if (!attributeHolds(item, p)) out.push(`attribute ${JSON.stringify(p)}`);
  if (c.tags_any?.length) {
    const tags = new Set(item.tags.map(lower));
    if (!c.tags_any.some((t) => tags.has(lower(t)))) out.push(`none of the tags ${c.tags_any.join(", ")}`);
  }
  const banned = (c.tags_none ?? []).filter((t) => item.tags.some((x) => lower(x) === lower(t)));
  if (banned.length) out.push(`tagged ${banned.join(", ")}`);
  return out;
}

export function meetsBrief(
  brief: Pick<Brief, "shopper_country" | "constraints">,
  item: CatalogItem,
  catalog: Catalog,
): boolean {
  return unmetConstraints(brief, item, catalog).length === 0;
}

/** Every `store:product` across the lab stores that meets the brief, sorted. */
export function computeSatisfying(brief: Pick<Brief, "shopper_country" | "constraints">, catalogs: LabCatalogs) {
  return LAB_STORES.flatMap((store) =>
    catalogs[store].items.filter((i) => meetsBrief(brief, i, catalogs[store])).map((i) => `${store}:${i.id}`),
  ).sort();
}

export interface BriefProblem {
  id: string;
  problem: string;
}

/** Shape checks plus drift: a brief whose stored `satisfying` differs from the catalogues is a problem. */
export function checkBriefs(briefs: Brief[], catalogs: LabCatalogs): BriefProblem[] {
  const problems: BriefProblem[] = [];
  const seen = new Set<string>();
  for (const b of briefs) {
    const id = b.id ?? "(no id)";
    if (seen.has(id)) problems.push({ id, problem: "duplicate id" });
    seen.add(id);
    for (const k of ["id", "text", "shopper_country", "notes"] as const) {
      if (typeof b[k] !== "string" || !b[k].trim()) problems.push({ id, problem: `missing ${k}` });
    }
    if (!b.constraints || typeof b.constraints !== "object") {
      problems.push({ id, problem: "missing constraints" });
      continue;
    }
    if (b.constraints.arrive_by && !/^\d{4}-\d{2}-\d{2}$/.test(b.constraints.arrive_by))
      problems.push({ id, problem: `arrive_by ${b.constraints.arrive_by} is not an ISO date` });
    const want = computeSatisfying(b, catalogs);
    const have = [...(b.satisfying ?? [])].sort();
    if (JSON.stringify(want) !== JSON.stringify(have)) {
      const missing = want.filter((x) => !have.includes(x));
      const extra = have.filter((x) => !want.includes(x));
      problems.push({
        id,
        problem: `satisfying has drifted: missing [${missing.join(", ")}], should not list [${extra.join(", ")}]`,
      });
    }
  }
  return problems;
}

/** Who satisfies a brief: used for the spec's mix rules (rival-only briefs, impossible briefs). */
export function storesSatisfying(brief: Pick<Brief, "satisfying">): Set<LabStoreId> {
  return new Set(brief.satisfying.map((s) => s.split(":")[0] as LabStoreId));
}
