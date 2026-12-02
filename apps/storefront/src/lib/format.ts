// Pure formatting helpers, safe in client components (no Node built-ins).
import type { CatalogItem, Currency, Money, Variant } from "@agent-ready/contracts/browser";

export const MARKETS = [
  { country: "GB", currency: "GBP", label: "United Kingdom" },
  { country: "US", currency: "USD", label: "United States" },
  { country: "DE", currency: "EUR", label: "Germany" },
  { country: "FR", currency: "EUR", label: "France" },
  { country: "IE", currency: "EUR", label: "Ireland" },
] as const;
export type Country = (typeof MARKETS)[number]["country"];
export const DEFAULT_COUNTRY: Country = "GB";

export const isCountry = (v: string | null | undefined): v is Country => MARKETS.some((m) => m.country === v);
export const currencyFor = (c: Country): Currency => MARKETS.find((m) => m.country === c)?.currency ?? "GBP";
export const countryLabel = (c: string) => MARKETS.find((m) => m.country === c)?.label ?? c;

/** Exactly as the catalogue states it: "140.00 GBP". No conversion, no rounding. */
export const formatMoney = (m: Money) => `${m.amount} ${m.currency}`;

export const priceIn = (v: Variant, currency: Currency): Money | undefined =>
  v.prices.find((p) => p.currency === currency);

export function priceFrom(item: CatalogItem, currency: Currency): Money | undefined {
  const prices = item.variants.map((v) => priceIn(v, currency)).filter((p): p is Money => p !== undefined);
  return prices.sort((a, b) => Number(a.amount) - Number(b.amount))[0];
}

export const LOW_STOCK = 3;
export type StockState = "in" | "low" | "out";
export const stockState = (n: number): StockState => (n === 0 ? "out" : n <= LOW_STOCK ? "low" : "in");
export const stockLabel = (n: number) => (n === 0 ? "Out of stock" : n <= LOW_STOCK ? `Only ${n} left` : "In stock");

export function itemStock(item: CatalogItem): StockState {
  const total = item.variants.reduce((a, v) => a + v.stock, 0);
  if (total === 0) return "out";
  return item.variants.some((v) => v.stock > 0 && v.stock > LOW_STOCK) ? "in" : "low";
}

/** What a shopper picks: the option value ("M", "UK 9", "Forest green"), else the variant title. */
export const variantLabel = (v: Variant) => Object.values(v.options)[0] ?? v.title;

const UNITS: Record<string, string> = { g: "g", mm: "mm", l: "L", ml: "ml", c: "°C", cm: "cm", hours: "hours" };
const LABELS: Record<string, string> = {
  weight_g: "Weight",
  weight_g_pair: "Weight (pair)",
  waterproof_rating_mm: "Waterproof rating",
  volume_l: "Volume",
  volume_ml: "Volume",
  comfort_c: "Comfort limit",
  limit_c: "Lower limit",
  keeps_hot_hours: "Keeps hot",
  net_weight_g: "Net weight",
  folded_cm: "Folded length",
  drop_mm: "Heel-to-toe drop",
  back_length: "Back length",
};

/** Catalogue attribute -> spec-table row. Values come only from the catalogue. */
export function specRow(key: string, value: string): { label: string; value: string } {
  const unit = UNITS[key.split("_").at(-1) ?? ""];
  const fallback = key.replace(/_(g|mm|l|ml|c|cm|hours)$/, "").replace(/_/g, " ");
  const label = LABELS[key] ?? fallback.charAt(0).toUpperCase() + fallback.slice(1);
  const n = Number(value);
  const shown = unit && Number.isFinite(n) ? `${n.toLocaleString("en-GB")} ${unit}` : value;
  return { label, value: shown.charAt(0).toUpperCase() + shown.slice(1) };
}

export const CATEGORY_NAMES: Record<string, string> = {
  jackets: "Jackets",
  footwear: "Footwear",
  bags: "Packs",
  camping: "Camping",
  accessories: "Accessories",
};
export const categoryName = (c: string) => CATEGORY_NAMES[c] ?? c.charAt(0).toUpperCase() + c.slice(1);
