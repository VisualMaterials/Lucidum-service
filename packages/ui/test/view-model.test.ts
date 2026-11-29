import { loadCatalog } from "@agent-ready/catalog-core";
import type { CatalogItem } from "@agent-ready/contracts";
import { describe, expect, it } from "vitest";
import { formatDays, formatMoney } from "../src/lib/format";
import {
  currencyForCountry,
  defaultCountry,
  defaultVariant,
  pricesToShow,
  regionFromLocale,
  shippingCountries,
} from "../src/lib/view-model";

const catalog = loadCatalog();
const byId = (id: string): CatalogItem => {
  const item = catalog.items.find((i) => i.id === id);
  if (!item) throw new Error(id);
  return item;
};

describe("formatMoney", () => {
  it("shows the decimal string and currency code verbatim", () => {
    expect(formatMoney({ amount: "140.00", currency: "GBP" })).toBe("140.00 GBP");
    expect(formatMoney({ amount: "0.50", currency: "EUR" })).toBe("0.50 EUR");
    // No float parsing: trailing zeros and large values survive untouched.
    expect(formatMoney({ amount: "1000000.10", currency: "USD" })).toBe("1000000.10 USD");
  });
  it("formats delivery ranges", () => {
    expect(formatDays(1, 1)).toBe("1 day");
    expect(formatDays(2, 4)).toBe("2–4 days");
  });
});

describe("view model", () => {
  it("lists shipping countries without duplicates", () => {
    expect(shippingCountries(byId("nf-001"))).toEqual(["GB", "US", "DE", "FR", "IE"]);
    expect(shippingCountries(byId("nf-017"))).toEqual(["GB"]);
  });

  it("takes the price currency from the country's shipping options", () => {
    expect(currencyForCountry(byId("nf-001"), "US")).toBe("USD");
    expect(currencyForCountry(byId("nf-001"), "DE")).toBe("EUR");
    expect(currencyForCountry(byId("nf-003"), "US")).toBeUndefined();
  });

  it("shows one matching price, or every price when the currency is unknown", () => {
    const variant = defaultVariant(byId("nf-001"));
    expect(pricesToShow(variant, "USD")).toEqual([{ amount: "177.99", currency: "USD" }]);
    expect(pricesToShow(variant, undefined)).toEqual(variant.prices);
  });

  it("defaults to the host locale's country when the product ships there", () => {
    expect(regionFromLocale("en-US")).toBe("US");
    expect(regionFromLocale("de")).toBe("DE");
    expect(regionFromLocale("not a locale")).toBeUndefined();
    expect(defaultCountry(byId("nf-001"), "en-US")).toBe("US");
    expect(defaultCountry(byId("nf-017"), "en-US")).toBe("GB");
    expect(defaultCountry(byId("nf-001"), undefined)).toBe("GB");
  });

  it("selects the first in-stock variant", () => {
    expect(defaultVariant(byId("nf-002")).sku).toBe(byId("nf-002").variants[0]?.sku);
    expect(defaultVariant(byId("nf-011")).stock).toBe(0); // fully out of stock: first variant
  });
});
