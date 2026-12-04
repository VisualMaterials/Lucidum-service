import { estimateArrival, localDate } from "@agent-ready/catalog-core";
import type {
  Arrival,
  Catalog,
  CatalogItem,
  CheckAvailabilityInput,
  CheckAvailabilityOutput,
  Country,
  Currency,
  GetProductInput,
  GetProductOutput,
  GetShippingOptionsInput,
  GetShippingOptionsOutput,
  Money,
  ProductSummary,
  SearchProductsInput,
  SearchProductsOutput,
  ShippingOption,
  Variant,
} from "@agent-ready/contracts";
import { ToolFailure } from "./errors.ts";
import { rank } from "./ranking.ts";

/** Fallback currency when neither `currency` nor a known `ship_to_country` is given (search_products contract). */
export const DEFAULT_CURRENCY: Currency = "GBP";
export const DEFAULT_SEARCH_LIMIT = 10;

const cents = (amount: string): number => {
  const [whole = "0", frac = "00"] = amount.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0").slice(0, 2));
};

const priceIn = (variant: Variant, currency: Currency): Money | undefined =>
  variant.prices.find((p) => p.currency === currency);

/**
 * Where the server gets "now" for delivery dates. `fixed` is true when the time
 * is pinned (CLOCK_FIXED, for tests and evals): only then is `order_date` honoured.
 */
export interface Clock {
  now: () => number;
  fixed: boolean;
}

export const SYSTEM_CLOCK: Clock = { now: Date.now, fixed: false };

/** Parse CLOCK_FIXED (any ISO 8601 instant) into a fixed clock. */
export function fixedClock(iso: string): Clock {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms) || !/^\d{4}-\d{2}-\d{2}T/.test(iso)) {
    throw new Error(`CLOCK_FIXED must be an ISO 8601 instant such as 2026-12-07T10:00:00Z, got '${iso}'`);
  }
  return { now: () => ms, fixed: true };
}

/**
 * search_products' answer. `note` explains an empty result (an arrive_by nothing can
 * meet). The output contract has no field for it, so the server sends it as a second
 * text block beside the JSON, not in structuredContent.
 */
export interface SearchAnswer {
  output: SearchProductsOutput;
  note?: string;
}

type Delivery = { service: string; estimated_arrival: Arrival };

/** Fastest first: earliest `latest`, then earliest `earliest`, then service name for a stable order. */
const faster = (a: Delivery, b: Delivery): number =>
  a.estimated_arrival.latest.localeCompare(b.estimated_arrival.latest) ||
  a.estimated_arrival.earliest.localeCompare(b.estimated_arrival.earliest) ||
  a.service.localeCompare(b.service);

/** An item that requires a token works with any item that provides it, in either direction. */
export function worksWith(a: CatalogItem, b: CatalogItem): boolean {
  const meets = (x: CatalogItem, y: CatalogItem) =>
    (x.compatibility?.provides ?? []).some((t) => y.compatibility?.requires.includes(t));
  return meets(a, b) || meets(b, a);
}

/**
 * Pure tool logic over one catalogue. Inputs are assumed to have passed
 * contract validation already (see validation.ts). Business-rule failures
 * throw ToolFailure; "out of stock" is an answer, not a failure.
 */
export class CatalogTools {
  private readonly byId = new Map<string, CatalogItem>();
  private readonly bySku = new Map<string, { item: CatalogItem; variant: Variant }>();
  private readonly categories: string[];
  private readonly marketCurrency = new Map<Country, Currency>();
  private readonly catalog: Catalog;
  private readonly clock: Clock;

  constructor(catalog: Catalog, clock: Clock = SYSTEM_CLOCK) {
    this.catalog = catalog;
    this.clock = clock;
    for (const item of catalog.items) {
      this.byId.set(item.id, item);
      for (const variant of item.variants) this.bySku.set(variant.sku, { item, variant });
    }
    this.categories = [...new Set(catalog.items.map((i) => i.category.toLowerCase()))].sort();
    for (const m of catalog.store.markets) this.marketCurrency.set(m.country, m.currency);
  }

  get itemCount(): number {
    return this.catalog.items.length;
  }

  private supportedCountries(): Country[] {
    return [...this.marketCurrency.keys()];
  }

  private currencyForCountry(country: Country): Currency {
    const currency = this.marketCurrency.get(country);
    if (!currency) {
      throw new ToolFailure("UNSUPPORTED_COUNTRY", `The store does not sell to ${country}.`, {
        ship_to_country: country,
        supported_countries: this.supportedCountries(),
      });
    }
    return currency;
  }

  private findSku(sku: string): { item: CatalogItem; variant: Variant } {
    const hit = this.bySku.get(sku);
    if (!hit) throw new ToolFailure("NOT_FOUND", `No product variant with SKU ${sku}.`, { sku });
    return hit;
  }

  private assertShipsTo(item: CatalogItem, sku: string, country: Country): void {
    if (!item.shipping.some((s) => s.country === country)) {
      throw new ToolFailure("UNSUPPORTED_COUNTRY", `${item.title} (${sku}) does not ship to ${country}.`, {
        sku,
        ship_to_country: country,
        ships_to: [...new Set(item.shipping.map((s) => s.country))],
      });
    }
  }

  /** Estimated arrival for an option, if the catalogue has dispatch rules. */
  private arrivalFor(option: ShippingOption, orderInstant: number) {
    const dispatch = this.catalog.store.dispatch;
    return dispatch ? estimateArrival(option, orderInstant, dispatch) : undefined;
  }

  /** Validate arrive_by. Returns the order instant to estimate from. */
  private checkArriveBy(arriveBy: string, country: Country | undefined): number {
    if (!country) {
      throw new ToolFailure("INVALID_INPUT", "arrive_by needs ship_to_country, because delivery dates depend on it.", {
        arrive_by: arriveBy,
      });
    }
    const dispatch = this.catalog.store.dispatch;
    if (!dispatch) {
      throw new ToolFailure(
        "INVALID_INPUT",
        "This catalogue has no dispatch rules, so it cannot estimate arrival dates.",
      );
    }
    const now = this.clock.now();
    const today = localDate(now, dispatch.timezone);
    const ms = Date.parse(`${arriveBy}T00:00:00Z`);
    if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== arriveBy) {
      throw new ToolFailure("INVALID_INPUT", `arrive_by "${arriveBy}" is not a real calendar date.`, {
        arrive_by: arriveBy,
      });
    }
    if (arriveBy < today) {
      throw new ToolFailure(
        "INVALID_INPUT",
        `arrive_by ${arriveBy} is in the past. Today is ${today} (${dispatch.timezone}).`,
        {
          arrive_by: arriveBy,
          today,
        },
      );
    }
    return now;
  }

  /** Fastest option to `country` whose latest arrival is on or before `arriveBy`, if any. */
  private fastestBy(
    item: CatalogItem,
    country: Country,
    orderInstant: number,
    arriveBy?: string,
  ): Delivery | undefined {
    const options: Delivery[] = [];
    for (const option of item.shipping) {
      if (option.country !== country) continue;
      const est = this.arrivalFor(option, orderInstant);
      if (!est) continue;
      if (arriveBy !== undefined && est.estimated_arrival.latest > arriveBy) continue;
      options.push({ service: option.service, estimated_arrival: est.estimated_arrival });
    }
    return options.sort(faster)[0];
  }

  searchProducts(input: SearchProductsInput): SearchAnswer {
    const f = input.filters ?? {};
    const limit = input.limit ?? DEFAULT_SEARCH_LIMIT;
    const orderInstant = f.arrive_by === undefined ? undefined : this.checkArriveBy(f.arrive_by, f.ship_to_country);
    let partner: CatalogItem | undefined;
    if (f.compatible_with !== undefined) {
      partner = this.byId.get(f.compatible_with);
      if (!partner) {
        throw new ToolFailure("NOT_FOUND", `No product with id ${f.compatible_with} for compatible_with.`, {
          compatible_with: f.compatible_with,
        });
      }
    }

    if (f.category !== undefined && !this.categories.includes(f.category.toLowerCase())) {
      throw new ToolFailure("INVALID_INPUT", `Unknown category "${f.category}".`, {
        known_categories: this.categories,
      });
    }
    const currency =
      f.currency ?? (f.ship_to_country ? this.currencyForCountry(f.ship_to_country) : undefined) ?? DEFAULT_CURRENCY;
    const maxCents = f.max_price === undefined ? undefined : Math.round(f.max_price * 100);

    const candidates: { item: CatalogItem; priceFrom: Money; inStock: boolean; delivery?: Delivery }[] = [];
    // Items that pass every filter except arrive_by, to explain an empty result.
    const beforeDeadline: CatalogItem[] = [];
    for (const item of this.catalog.items) {
      if (f.category !== undefined && item.category.toLowerCase() !== f.category.toLowerCase()) continue;
      if (f.ship_to_country && !item.shipping.some((s) => s.country === f.ship_to_country)) continue;
      const prices = item.variants.map((v) => priceIn(v, currency)).filter((p): p is Money => p !== undefined);
      // An item with no price in the requested currency cannot be quoted, so it is not a match.
      if (prices.length === 0) continue;
      const priceFrom = prices.reduce((lo, p) => (cents(p.amount) < cents(lo.amount) ? p : lo));
      if (maxCents !== undefined && cents(priceFrom.amount) > maxCents) continue;
      const inStock = item.variants.some((v) => v.stock > 0);
      if (f.in_stock_only && !inStock) continue;
      if (f.kit_role !== undefined && item.kit_role !== f.kit_role) continue;
      if (partner && (item.id === partner.id || !worksWith(item, partner))) continue;
      let delivery: Delivery | undefined;
      if (orderInstant !== undefined && f.ship_to_country) {
        // Stock is held per variant; shipping is per product, so any in-stock variant can go.
        if (!inStock) continue;
        beforeDeadline.push(item);
        delivery = this.fastestBy(item, f.ship_to_country, orderInstant, f.arrive_by);
        if (!delivery) continue;
      }
      candidates.push({ item, priceFrom, inStock, ...(delivery ? { delivery } : {}) });
    }

    const meta = new Map(candidates.map((c) => [c.item.id, c]));
    const ranked = rank(
      candidates.map((c) => c.item),
      input.query,
    );
    const results: ProductSummary[] = ranked.slice(0, limit).map(({ item, score }) => {
      const m = meta.get(item.id);
      if (!m) throw new Error("unreachable: ranked item missing from candidates");
      return {
        id: item.id,
        title: item.title,
        brand: item.brand,
        category: item.category,
        url: item.url,
        image_url: item.image_url,
        image_alt: item.image_alt,
        price_from: m.priceFrom,
        in_stock: m.inStock,
        score,
        ...(m.delivery ? { delivery: m.delivery } : {}),
      };
    });
    const output = { results, total_matches: ranked.length };
    if (ranked.length > 0 || orderInstant === undefined || !f.ship_to_country || !f.arrive_by) return { output };
    return {
      output,
      note: this.missedDeadlineNote(beforeDeadline, input.query, f.ship_to_country, orderInstant, f.arrive_by),
    };
  }

  /** Why an arrive_by search is empty, with the soonest date a matching item could arrive. */
  private missedDeadlineNote(
    items: CatalogItem[],
    query: string,
    country: Country,
    orderInstant: number,
    arriveBy: string,
  ): string {
    const soonest = rank(items, query)
      .map(({ item }) => ({ item, d: this.fastestBy(item, country, orderInstant) }))
      .filter((x): x is { item: CatalogItem; d: Delivery } => x.d !== undefined)
      .sort((a, b) => faster(a.d, b.d))[0];
    const base = `Nothing matching can arrive in ${country} by ${arriveBy}.`;
    if (!soonest) return `${base} No in-stock item that matches the search and filters ships there.`;
    return (
      `${base} The soonest is ${soonest.item.title} (${soonest.item.id}) by ${soonest.d.service}, ` +
      `arriving ${soonest.d.estimated_arrival.earliest} to ${soonest.d.estimated_arrival.latest}.`
    );
  }

  getProduct(input: GetProductInput): GetProductOutput {
    const product = this.byId.get(input.id);
    if (!product) throw new ToolFailure("NOT_FOUND", `No product with id ${input.id}.`, { id: input.id });
    return { product };
  }

  checkAvailability(input: CheckAvailabilityInput): CheckAvailabilityOutput {
    const { item, variant } = this.findSku(input.sku);
    this.assertShipsTo(item, input.sku, input.ship_to_country);
    const currency = this.currencyForCountry(input.ship_to_country);
    const unitPrice = priceIn(variant, currency);
    if (!unitPrice) {
      throw new ToolFailure("UNSUPPORTED_COUNTRY", `${item.title} (${input.sku}) has no ${currency} price.`, {
        sku: input.sku,
        ship_to_country: input.ship_to_country,
        currency,
      });
    }
    const reason =
      variant.stock === 0 ? "OUT_OF_STOCK" : variant.stock < input.quantity ? "INSUFFICIENT_STOCK" : "AVAILABLE";
    return {
      sku: variant.sku,
      product_id: item.id,
      ship_to_country: input.ship_to_country,
      quantity_requested: input.quantity,
      quantity_available: variant.stock,
      available: reason === "AVAILABLE",
      reason,
      unit_price: unitPrice,
    };
  }

  getShippingOptions(input: GetShippingOptionsInput): GetShippingOptionsOutput {
    const { item, variant } = this.findSku(input.sku);
    this.assertShipsTo(item, input.sku, input.ship_to_country);
    // order_date is for tests and evals: honoured only when the clock is fixed.
    const orderInstant =
      this.clock.fixed && input.order_date !== undefined ? Date.parse(input.order_date) : this.clock.now();
    return {
      sku: variant.sku,
      product_id: item.id,
      ship_to_country: input.ship_to_country,
      options: item.shipping
        .filter((s) => s.country === input.ship_to_country)
        .map((option) => {
          const est = this.arrivalFor(option, orderInstant);
          return est
            ? { ...option, estimated_arrival: est.estimated_arrival, order_within: est.order_within }
            : { ...option };
        }),
    };
  }
}
