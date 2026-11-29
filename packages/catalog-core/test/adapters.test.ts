import { readFileSync } from "node:fs";
import { loadCatalogSchema } from "@agent-ready/contracts";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import {
  loadAcpFeed,
  loadShopifyExport,
  parseAcpFeed,
  parseCsv,
  parseShopifyExport,
  SAMPLE_FEEDS,
  type StoreSidecar,
} from "../src/index.ts";

const store = JSON.parse(readFileSync(SAMPLE_FEEDS.store, "utf8")) as StoreSidecar;
const acp = loadAcpFeed(SAMPLE_FEEDS.acp, SAMPLE_FEEDS.store);
const shopify = loadShopifyExport(SAMPLE_FEEDS.shopify, SAMPLE_FEEDS.store);
const validateCatalog = new Ajv2020({ strict: true, allErrors: true }).compile(loadCatalogSchema());

describe("feed adapters", () => {
  it("ACP-style and Shopify-style samples load into identical CatalogItem output", () => {
    expect(acp.items.map((i) => i.id)).toEqual(["nf-001", "nf-010", "nf-017"]);
    expect(shopify).toEqual(acp);
  });

  it.each([
    ["acp", acp],
    ["shopify", shopify],
  ])("%s output validates against catalog.schema.json", (_, catalog) => {
    const ok = validateCatalog(catalog);
    expect(validateCatalog.errors ?? []).toEqual([]);
    expect(ok).toBe(true);
  });

  it("maps fields as the mapping tables say", () => {
    const jacket = acp.items[0];
    expect(jacket?.category).toBe("jackets");
    expect(jacket?.attributes).toEqual({
      gender: "womens",
      material: "3-layer recycled nylon",
      waterproof_rating_mm: "20000",
      weight_g: "380",
    });
    expect(jacket?.variants.map((v) => [v.sku, v.title, v.options, v.stock])).toEqual([
      ["NF-001-S", "S", { size: "S" }, 4],
      ["NF-001-M", "M", { size: "M" }, 0],
      ["NF-001-L", "L", { size: "L" }, 7],
    ]);
    expect(jacket?.variants[0]?.prices.map((p) => p.currency)).toEqual(["GBP", "USD", "EUR"]);
    const canister = shopify.items.find((i) => i.id === "nf-017");
    expect(canister?.description).toBe("Butane/propane mix canister. UK delivery only by road.");
    expect(canister?.variants[0]).toMatchObject({ title: "Default", options: {} });
    expect(new Set(canister?.shipping.map((s) => s.country))).toEqual(new Set(["GB"]));
  });

  it("skips search-ineligible ACP rows and non-active Shopify products", () => {
    expect(acp.items.some((i) => i.id === "nf-999")).toBe(false);
    expect(shopify.items.some((i) => i.id === "nf-998")).toBe(false);
  });

  it("rejects malformed ACP rows with a clear message", () => {
    const row = { item_id: "X-1", title: "X", description: "", brand: "", url: "", image_url: "" };
    expect(() =>
      parseAcpFeed(JSON.stringify({ ...row, price: "12", availability: "in_stock", x_inventory_quantity: 1 }), store),
    ).toThrow(/price must look like/);
    expect(() =>
      parseAcpFeed(
        JSON.stringify({ ...row, price: "12.00 GBP", availability: "out_of_stock", x_inventory_quantity: 3 }),
        store,
      ),
    ).toThrow(/out_of_stock but x_inventory_quantity is 3/);
    expect(() => parseAcpFeed("{not json", store)).toThrow(/line 1 is not valid JSON/);
  });

  it("rejects a Shopify market price column with no currency mapping", () => {
    const csv = "Title,URL handle,SKU,Price,Price / Japan\nX,x,X-1,1.00,100.00\n";
    expect(() => parseShopifyExport(csv, store)).toThrow(/no currency for market "Japan"/);
  });

  it("parses quoted CSV fields with commas, quotes and newlines", () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi""\nthere"\n')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"\nthere'],
    ]);
  });
});
