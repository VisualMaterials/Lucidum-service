import { loadCatalog } from "@agent-ready/catalog-core";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import {
  ACCOUNT_TOOL_NAMES,
  BASKET_TOOL_NAMES,
  CATALOG_TOOL_NAMES,
  type CheckAvailabilityOutput,
  type GetShippingOptionsOutput,
  loadCatalogSchema,
  loadErrorSchema,
  loadToolDefinitions,
  type SearchProductsOutput,
  TOOL_NAMES,
  type ToolError,
  UI_RESOURCE_URIS,
} from "../src/index";

const ajv = new Ajv2020({ strict: true, allErrors: true });
const tools = loadToolDefinitions();
const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
const catalog = loadCatalog();

describe("tool definitions", () => {
  it("defines exactly the served tools: catalogue, recommend_size, the basket tools, then the account tools", () => {
    expect(tools.map((t) => t.name)).toEqual([...TOOL_NAMES]);
    expect([...CATALOG_TOOL_NAMES, "recommend_size", ...BASKET_TOOL_NAMES, ...ACCOUNT_TOOL_NAMES]).toEqual([
      ...TOOL_NAMES,
    ]);
  });

  // Basket tools write demo state (spec 04); request_exchange asks for a simulated change (spec 05).
  it.each(tools.filter((t) => !BASKET_TOOL_NAMES.includes(t.name)))(
    "$name has a title, the right read-only hint, and compilable schemas",
    (t) => {
      expect(t.title.length).toBeGreaterThan(0);
      expect(t.annotations.title).toBe(t.title);
      expect(t.annotations.readOnlyHint).toBe(t.name !== "request_exchange");
      expect(t.annotations.destructiveHint).toBe(false);
      expect(() => ajv.compile(t.inputSchema)).not.toThrow();
      expect(() => ajv.compile(t.outputSchema)).not.toThrow();
    },
  );

  it("reserves the UI resource URIs from spec 04", () => {
    expect(byName.search_products?._meta?.ui?.resourceUri).toBe(UI_RESOURCE_URIS.productList);
    expect(byName.get_product?._meta?.ui?.resourceUri).toBe(UI_RESOURCE_URIS.productCard);
  });

  it("caps search_products limit at 20", () => {
    const validate = ajv.compile(byName.search_products?.inputSchema ?? {});
    expect(validate({ query: "jacket", limit: 20 })).toBe(true);
    expect(validate({ query: "jacket", limit: 21 })).toBe(false);
    expect(validate({ query: "" })).toBe(false);
    expect(validate({ query: "jacket", filters: { ship_to_country: "gb" } })).toBe(false);
  });
});

describe("Northfield fixture", () => {
  it("validates against catalog.schema.json", () => {
    const validate = ajv.compile(loadCatalogSchema());
    const ok = validate(catalog);
    expect(validate.errors ?? []).toEqual([]);
    expect(ok).toBe(true);
  });

  it("has unique product ids and SKUs", () => {
    const ids = catalog.items.map((i) => i.id);
    const skus = catalog.items.flatMap((i) => i.variants.map((v) => v.sku));
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(skus).size).toBe(skus.length);
  });

  it("covers the edge cases the specs test: zero stock and a non-shipping country", () => {
    expect(catalog.items.some((i) => i.variants.every((v) => v.stock === 0))).toBe(true);
    expect(catalog.items.some((i) => !i.shipping.some((s) => s.country === "US"))).toBe(true);
  });

  it("get_product output schema accepts every fixture item", () => {
    const validate = ajv.compile(byName.get_product?.outputSchema ?? {});
    for (const product of catalog.items) expect(validate({ product })).toBe(true);
  });
});

describe("TypeScript types match the schemas for sample outputs", () => {
  const item = catalog.items[0];
  const variant = item?.variants[0];
  if (!item || !variant) throw new Error("fixture is empty");
  const gbp = variant.prices.find((p) => p.currency === "GBP");
  if (!gbp) throw new Error("fixture has no GBP price");

  it("search_products", () => {
    const out: SearchProductsOutput = {
      results: [
        {
          id: item.id,
          title: item.title,
          brand: item.brand,
          category: item.category,
          url: item.url,
          image_url: item.image_url,
          image_alt: item.image_alt,
          price_from: gbp,
          in_stock: true,
          score: 1.5,
        },
      ],
      total_matches: 1,
    };
    expect(ajv.compile(byName.search_products?.outputSchema ?? {})(out)).toBe(true);
  });

  it("check_availability", () => {
    const out: CheckAvailabilityOutput = {
      sku: variant.sku,
      product_id: item.id,
      ship_to_country: "GB",
      quantity_requested: 1,
      quantity_available: variant.stock,
      available: variant.stock > 0,
      reason: variant.stock > 0 ? "AVAILABLE" : "OUT_OF_STOCK",
      unit_price: gbp,
    };
    expect(ajv.compile(byName.check_availability?.outputSchema ?? {})(out)).toBe(true);
  });

  it("get_shipping_options", () => {
    const out: GetShippingOptionsOutput = {
      sku: variant.sku,
      product_id: item.id,
      ship_to_country: "GB",
      options: item.shipping.filter((s) => s.country === "GB"),
    };
    expect(ajv.compile(byName.get_shipping_options?.outputSchema ?? {})(out)).toBe(true);
  });

  it("tool error", () => {
    const err: ToolError = { error: { code: "NOT_FOUND", message: "No product with id nf-999." } };
    expect(ajv.compile(loadErrorSchema())(err)).toBe(true);
  });
});
