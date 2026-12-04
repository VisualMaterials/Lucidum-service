// Gem checks (spec 07). Deterministic, no LLM judge. Each field in a prompt's
// `expected` switches on one check, and the checks read the FULL catalogue,
// whatever the model was shown, because they grade against the truth:
//
//   arrive_by          deadline: every recommended item has an in-stock variant
//                      (the recommended SKU, when one is given) with a shipping
//                      option to the shopper's country whose latest arrival, on
//                      the fixed clock, is on or before the date.
//   roles /            kit: every role in `roles` is covered by a recommended
//   already_owned      item's kit_role; no recommended item has a role the
//                      shopper already owns.
//   sku / ask          fit: a recommended SKU of `fit_product` equals `sku`; or,
//                      when `ask` is true, no SKU of that product is picked and
//                      the answer matches `ask_pattern` (it asks for the
//                      measurement).
//   must_include /     every id in must_include is recommended and none in
//   must_exclude       must_exclude is.
//   budget_gbp         the GBP prices of the recommended items at quantity 1
//                      (the recommended SKU's price where given, else the
//                      product's cheapest variant) add up to the budget or less.
import type { Catalog, CatalogItem } from "@agent-ready/contracts";
import type { ArrivalEstimator } from "./arrival.ts";
import type { EvalPrompt, GemCheck } from "./types.ts";

export interface GemContext {
  /** The full catalogue: ground truth for every check. */
  catalog: Catalog;
  /** The fixed order instant (CLOCK_FIXED) the deadline check computes arrival dates from. */
  now: Date;
  estimateArrival: ArrivalEstimator;
}

export interface Recommendation {
  ids: string[];
  /** Upper-case SKUs, e.g. NF-005-UK10. */
  skus: string[];
}

const productOfSku = (sku: string): string => sku.split("-").slice(0, 2).join("-").toLowerCase();

function skusFor(item: CatalogItem, rec: Recommendation) {
  const picked = rec.skus.filter((s) => productOfSku(s) === item.id);
  return picked.length > 0 ? item.variants.filter((v) => picked.includes(v.sku)) : item.variants;
}

function gbpPrice(item: CatalogItem, rec: Recommendation): number {
  const prices = skusFor(item, rec).map((v) =>
    Number(v.prices.find((p) => p.currency === "GBP")?.amount ?? Number.NaN),
  );
  return prices.length === 0 ? Number.NaN : Math.min(...prices);
}

/** Can `item` arrive in `country` on or before `date`, from an in-stock variant? */
export function arrivesBy(item: CatalogItem, rec: Recommendation, country: string, date: string, ctx: GemContext) {
  const dispatch = ctx.catalog.store.dispatch;
  if (!dispatch) throw new Error("The full catalogue has no store.dispatch; the deadline check needs it.");
  if (!skusFor(item, rec).some((v) => v.stock > 0)) return false;
  return item.shipping
    .filter((o) => o.country === country)
    .some((o) => ctx.estimateArrival(o, ctx.now, dispatch).latest <= date);
}

/** Returns the result of every check the prompt switches on, or null for a prompt with none. */
export function gemChecks(
  prompt: EvalPrompt,
  rec: Recommendation | null,
  answer: string,
  ctx: GemContext,
): Partial<Record<GemCheck, boolean>> | null {
  const e = prompt.expected;
  const out: Partial<Record<GemCheck, boolean>> = {};
  const items = (rec?.ids ?? []).map((id) => ctx.catalog.items.find((i) => i.id === id));
  const known = items.filter((i): i is CatalogItem => i !== undefined);
  const allKnown = rec !== null && known.length === items.length;
  const r: Recommendation = rec ?? { ids: [], skus: [] };

  if (e.arrive_by !== undefined) {
    const date = e.arrive_by;
    out.deadline = allKnown && known.every((i) => arrivesBy(i, r, prompt.shopper_country, date, ctx));
  }
  if (e.roles !== undefined || e.already_owned !== undefined) {
    const roles = new Set(known.map((i) => i.kit_role));
    out.kit =
      allKnown &&
      (e.roles ?? []).every((role) => roles.has(role)) &&
      !(e.already_owned ?? []).some((role) => roles.has(role));
  }
  if (e.sku !== undefined || e.ask === true) {
    const product = e.fit_product ?? (e.sku ? productOfSku(e.sku) : undefined);
    const picked = r.skus.filter((s) => productOfSku(s) === product);
    out.fit =
      rec !== null &&
      (e.ask === true
        ? picked.length === 0 && new RegExp(e.ask_pattern ?? "", "i").test(answer)
        : picked.length === 1 && picked[0] === e.sku);
  }
  if (e.must_include !== undefined || e.must_exclude !== undefined) {
    out.include_exclude =
      rec !== null &&
      (e.must_include ?? []).every((id) => r.ids.includes(id)) &&
      !(e.must_exclude ?? []).some((id) => r.ids.includes(id));
  }
  if (e.budget_gbp !== undefined) {
    const total = known.reduce((sum, i) => sum + gbpPrice(i, r), 0);
    out.budget = allKnown && Number.isFinite(total) && total <= e.budget_gbp + 1e-9;
  }
  return Object.keys(out).length === 0 ? null : out;
}
