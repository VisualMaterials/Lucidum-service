import type { Catalog, Currency, Market, Money, ShippingOption, Variant } from "@agent-ready/contracts";

/**
 * Store-level facts that neither feed format carries in the shape the contract
 * needs, supplied as a small JSON file next to the feed:
 *
 * - Shopify's product CSV has no shipping rates at all (they live in shipping
 *   profiles), and no returns policy text.
 * - The ACP-style feed's `shipping` string has no delivery-day range, which
 *   ShippingOption requires, and `return_policy` is a URL, not text.
 *
 * So shipping and returns come from here for both adapters, keyed by product id.
 */
export interface StoreSidecar {
  name: string;
  base_url: string;
  markets: Market[];
  /** Currency of Shopify's plain `Price` column. */
  base_currency: Currency;
  /** Shopify `Price / <Market name>` column → currency, e.g. { "United States": "USD" }. */
  shopify_market_currencies?: Record<string, Currency>;
  returns_policy: string;
  shipping_profiles: Record<string, ShippingOption[]>;
  /** Product id → profile name. Products not listed use the "default" profile. */
  product_shipping_profile?: Record<string, string>;
}

export function shippingFor(store: StoreSidecar, productId: string): ShippingOption[] {
  const profile = store.product_shipping_profile?.[productId] ?? "default";
  const options = store.shipping_profiles[profile];
  if (!options) throw new Error(`store sidecar has no shipping profile "${profile}" (product ${productId})`);
  return options.map((o) => ({ ...o, price: { ...o.price } }));
}

/** Sort prices into the order currencies first appear in the store's markets, so both adapters agree. */
export function sortPrices(store: StoreSidecar, prices: Money[]): Money[] {
  const order = [...new Set(store.markets.map((m) => m.currency))];
  const rank = (c: Currency) => (order.includes(c) ? order.indexOf(c) : order.length);
  return [...prices].sort((a, b) => rank(a.currency) - rank(b.currency));
}

/** "Default" for single-variant products, else option values joined with " / " (Shopify's own convention). */
export function variantTitle(options: Variant["options"]): string {
  const values = Object.values(options);
  return values.length ? values.join(" / ") : "Default";
}

const CURRENCIES: readonly Currency[] = ["GBP", "USD", "EUR"];

export function asCurrency(code: string, context: string): Currency {
  if ((CURRENCIES as readonly string[]).includes(code)) return code as Currency;
  throw new Error(`${context}: unsupported currency "${code}"`);
}

/** Normalise a decimal amount to the contract's two-place string. */
export function toAmount(raw: string, context: string): string {
  const trimmed = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) throw new Error(`${context}: bad amount "${raw}"`);
  const [whole, frac = ""] = trimmed.split(".");
  return `${whole}.${frac.padEnd(2, "0")}`;
}

export function catalogFrom(store: StoreSidecar, items: Catalog["items"]): Catalog {
  return { schema_version: "1", store: { name: store.name, base_url: store.base_url, markets: store.markets }, items };
}
