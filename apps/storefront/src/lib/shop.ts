// Filtering and sorting for the collection and search pages (spec §4.4.10, §6.5). Pure and browser-safe.
// The filters follow search_products' rules exactly (apps/server/src/tools.ts): a filter only includes or
// excludes; "delivered by" keeps in-stock items with a delivery option whose latest arrival is on or before
// the date. test/shop.test.ts checks this against the real tool.
import { estimateArrival, localDate } from "@agent-ready/catalog-core/arrival";
import type { CatalogItem, Currency, Dispatch } from "@agent-ready/contracts/browser";
import { type Country, currencyFor, priceFrom, variantLabel } from "./format";

export interface ShopFilters {
  /** Option values a shopper picked ("M", "UK 9", "Forest green"); an item matches if any in-stock variant has one. */
  sizes: string[];
  /** Highest "from" price in the market's currency, whole units. */
  maxPrice?: number;
  /** In stock, and ships to the shopper's country. */
  available: boolean;
  /** ISO date: arrives on or before it in the shopper's country. */
  arriveBy?: string;
  /** Heaviest weight in grams (per item, or per pair for footwear and poles). */
  maxWeight?: number;
}
export const NO_FILTERS: ShopFilters = { sizes: [], available: false };

export type SortKey = "featured" | "price-asc" | "price-desc" | "az" | "za" | "lightest";
export const SORTS: { id: SortKey; label: string }[] = [
  { id: "featured", label: "Featured" },
  { id: "price-asc", label: "Price, low to high" },
  { id: "price-desc", label: "Price, high to low" },
  { id: "lightest", label: "Lightest first" },
  { id: "az", label: "Name, A to Z" },
  { id: "za", label: "Name, Z to A" },
];

const cents = (amount: string) => Math.round(Number(amount) * 100);
export const inStock = (i: CatalogItem) => i.variants.some((v) => v.stock > 0);
export const shipsTo = (i: CatalogItem, c: Country) => i.shipping.some((s) => s.country === c);

/** Weight in grams as the catalogue states it, per item or per pair. */
export function weightOf(i: CatalogItem): number | undefined {
  const raw = i.attributes.weight_g ?? i.attributes.weight_g_pair;
  const n = raw === undefined ? Number.NaN : Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

/** The latest arrival of the fastest option to `country`, ordering now. Undefined if it doesn't ship there. */
export function fastestLatest(i: CatalogItem, country: Country, now: number, dispatch: Dispatch): string | undefined {
  const latest = i.shipping
    .filter((s) => s.country === country)
    .map((s) => estimateArrival(s, now, dispatch).estimated_arrival.latest)
    .sort();
  return latest[0];
}

export interface FilterContext {
  country: Country;
  now: number;
  dispatch?: Dispatch;
}

export function applyFilters(items: readonly CatalogItem[], f: ShopFilters, ctx: FilterContext): CatalogItem[] {
  const currency: Currency = currencyFor(ctx.country);
  const max = f.maxPrice === undefined ? undefined : f.maxPrice * 100;
  return items.filter((i) => {
    const price = priceFrom(i, currency);
    if (!price) return false; // no price in this market: it can't be quoted, as in the tool
    if (max !== undefined && cents(price.amount) > max) return false;
    if (f.available && !(inStock(i) && shipsTo(i, ctx.country))) return false;
    if (f.sizes.length && !i.variants.some((v) => v.stock > 0 && f.sizes.includes(variantLabel(v)))) return false;
    if (f.maxWeight !== undefined) {
      const w = weightOf(i);
      if (w === undefined || w > f.maxWeight) return false;
    }
    if (f.arriveBy) {
      if (!ctx.dispatch || !inStock(i) || !shipsTo(i, ctx.country)) return false;
      const latest = fastestLatest(i, ctx.country, ctx.now, ctx.dispatch);
      if (!latest || latest > f.arriveBy) return false;
    }
    return true;
  });
}

export function sortItems(items: readonly CatalogItem[], sort: SortKey, country: Country): CatalogItem[] {
  const currency = currencyFor(country);
  const price = (i: CatalogItem) => {
    const p = priceFrom(i, currency);
    return p ? cents(p.amount) : Number.POSITIVE_INFINITY;
  };
  const list = [...items];
  switch (sort) {
    case "price-asc":
      return list.sort((a, b) => price(a) - price(b) || a.id.localeCompare(b.id));
    case "price-desc":
      return list.sort((a, b) => price(b) - price(a) || a.id.localeCompare(b.id));
    case "az":
      return list.sort((a, b) => a.title.localeCompare(b.title, "en-GB"));
    case "za":
      return list.sort((a, b) => b.title.localeCompare(a.title, "en-GB"));
    case "lightest":
      return list.sort(
        (a, b) =>
          (weightOf(a) ?? Number.POSITIVE_INFINITY) - (weightOf(b) ?? Number.POSITIVE_INFINITY) ||
          a.id.localeCompare(b.id),
      );
    default:
      return list;
  }
}

/** Size options offered by a set of items, in catalogue order ("S", "M", "L", "UK 7" ...). */
export function sizeOptions(items: readonly CatalogItem[]): string[] {
  const seen: string[] = [];
  for (const i of items)
    for (const v of i.variants) {
      if (Object.keys(v.options).length === 0) continue;
      const label = variantLabel(v);
      if (!seen.includes(label)) seen.push(label);
    }
  return seen;
}

/** Round price ceilings that actually split the items, in whole units of the market's currency. */
export function priceSteps(items: readonly CatalogItem[], country: Country): number[] {
  const currency = currencyFor(country);
  const prices = items
    .map((i) => priceFrom(i, currency))
    .filter((p) => p !== undefined)
    .map((p) => Number(p.amount));
  if (prices.length < 2) return [];
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  return [25, 50, 75, 100, 150, 200, 250, 300, 400].filter((s) => s >= lo && s < hi);
}

/** Weight ceilings (grams) that split the items. */
export function weightSteps(items: readonly CatalogItem[]): number[] {
  const ws = items.map(weightOf).filter((w) => w !== undefined);
  if (ws.length < 2) return [];
  const lo = Math.min(...ws);
  const hi = Math.max(...ws);
  return [100, 250, 500, 1000, 1500, 2000].filter((s) => s >= lo && s < hi);
}

/** Today in the store's time zone, for the date picker's minimum. */
export const storeToday = (now: number, dispatch?: Dispatch) => localDate(now, dispatch?.timezone ?? "Europe/London");

/** The filters as URL parameters, so a filtered page can be shared. Market (?m=) is kept separately. */
export function filtersToParams(f: ShopFilters, sort: SortKey, p = new URLSearchParams()): URLSearchParams {
  for (const k of ["size", "max", "avail", "by", "wt", "sort"]) p.delete(k);
  for (const s of f.sizes) p.append("size", s);
  if (f.maxPrice !== undefined) p.set("max", String(f.maxPrice));
  if (f.available) p.set("avail", "1");
  if (f.arriveBy) p.set("by", f.arriveBy);
  if (f.maxWeight !== undefined) p.set("wt", String(f.maxWeight));
  if (sort !== "featured") p.set("sort", sort);
  return p;
}

export function filtersFromParams(p: URLSearchParams): { filters: ShopFilters; sort: SortKey } {
  const num = (k: string) => {
    const v = p.get(k);
    const n = v === null ? Number.NaN : Number(v);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const by = p.get("by");
  const sort = p.get("sort");
  return {
    filters: {
      sizes: p.getAll("size").slice(0, 20),
      maxPrice: num("max"),
      available: p.get("avail") === "1",
      arriveBy: by && /^\d{4}-\d{2}-\d{2}$/.test(by) ? by : undefined,
      maxWeight: num("wt"),
    },
    sort: SORTS.some((s) => s.id === sort) ? (sort as SortKey) : "featured",
  };
}

export const activeCount = (f: ShopFilters) =>
  f.sizes.length +
  (f.maxPrice !== undefined ? 1 : 0) +
  (f.available ? 1 : 0) +
  (f.arriveBy ? 1 : 0) +
  (f.maxWeight !== undefined ? 1 : 0);
