import type {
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

  constructor(catalog: Catalog) {
    this.catalog = catalog;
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

  searchProducts(input: SearchProductsInput): SearchProductsOutput {
    const f = input.filters ?? {};
    const limit = input.limit ?? DEFAULT_SEARCH_LIMIT;

    if (f.category !== undefined && !this.categories.includes(f.category.toLowerCase())) {
      throw new ToolFailure("INVALID_INPUT", `Unknown category "${f.category}".`, {
        known_categories: this.categories,
      });
    }
    const currency =
      f.currency ?? (f.ship_to_country ? this.currencyForCountry(f.ship_to_country) : undefined) ?? DEFAULT_CURRENCY;
    const maxCents = f.max_price === undefined ? undefined : Math.round(f.max_price * 100);

    const candidates: { item: CatalogItem; priceFrom: Money; inStock: boolean }[] = [];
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
      candidates.push({ item, priceFrom, inStock });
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
      };
    });
    return { results, total_matches: ranked.length };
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
    return {
      sku: variant.sku,
      product_id: item.id,
      ship_to_country: input.ship_to_country,
      options: item.shipping.filter((s) => s.country === input.ship_to_country),
    };
  }
}
