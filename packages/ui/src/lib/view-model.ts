// Pure helpers that turn contract data into what the views show. No DOM.
import type { CatalogItem, Country, Currency, Money, ShippingOption, Variant } from "@agent-ready/contracts";

export type StockState = "in_stock" | "out_of_stock";

export function variantStock(variant: Variant): StockState {
  return variant.stock > 0 ? "in_stock" : "out_of_stock";
}

/** Countries the product ships to, in the order the tool listed them, without duplicates. */
export function shippingCountries(product: CatalogItem): Country[] {
  return [...new Set(product.shipping.map((s) => s.country))];
}

export function shippingFor(product: CatalogItem, country: Country): ShippingOption[] {
  return product.shipping.filter((s) => s.country === country);
}

/**
 * The currency to show variant prices in for a country. get_product has no
 * market table, so this uses the currency the shipping options for that
 * country are priced in. Undefined when the product does not ship there.
 */
export function currencyForCountry(product: CatalogItem, country: Country): Currency | undefined {
  return shippingFor(product, country)[0]?.price.currency;
}

/**
 * The variant's prices to show. If a currency is known, the one matching
 * price; otherwise every price the tool returned. Never converts.
 */
export function pricesToShow(variant: Variant, currency: Currency | undefined): Money[] {
  if (currency) {
    const match = variant.prices.find((p) => p.currency === currency);
    if (match) return [match];
  }
  return variant.prices;
}

/** Region from a BCP 47 locale such as "en-GB" → "GB". */
export function regionFromLocale(locale: string | undefined): Country | undefined {
  if (!locale) return undefined;
  try {
    const region = new Intl.Locale(locale).maximize().region;
    return region && /^[A-Z]{2}$/.test(region) ? region : undefined;
  } catch {
    return undefined;
  }
}

/** Host locale's country if the product ships there, else the first country it ships to. */
export function defaultCountry(product: CatalogItem, locale: string | undefined): Country | undefined {
  const countries = shippingCountries(product);
  const fromLocale = regionFromLocale(locale);
  if (fromLocale && countries.includes(fromLocale)) return fromLocale;
  return countries[0];
}

/** First variant with stock, else the first variant. */
export function defaultVariant(product: CatalogItem): Variant {
  const first = product.variants[0];
  if (!first) throw new Error(`Product ${product.id} has no variants`);
  return product.variants.find((v) => v.stock > 0) ?? first;
}

const REGION_NAMES = (() => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" });
  } catch {
    return undefined;
  }
})();

export function countryName(country: Country): string {
  return REGION_NAMES?.of(country) ?? country;
}
