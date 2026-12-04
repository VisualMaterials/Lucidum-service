import { loadCatalog } from "@agent-ready/catalog-core";
import {
  BASKET_TOOL_NAMES,
  isAccountTool,
  loadToolDefinitions,
  parseToolError,
  TOOL_NAMES,
  UI_RESOURCE_URIS,
} from "@agent-ready/contracts";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rank, score, terms } from "../src/index.ts";
import { connect, errorOf, largestResultBytes, MAX_RESULT_BYTES } from "./helpers.ts";

const catalog = loadCatalog();
let ctx: Awaited<ReturnType<typeof connect>>;
beforeAll(async () => {
  ctx = await connect();
});
afterAll(() => {
  // Done criterion 6: report the largest response seen across this file.
  expect(largestResultBytes.value).toBeLessThan(MAX_RESULT_BYTES);
});

const out = <T>(r: { structuredContent?: unknown }) => r.structuredContent as T;

describe("tools/list", () => {
  it("lists the contract tools exactly as defined in /contracts, and no account tools without sign-in", async () => {
    const { tools } = await ctx.client.listTools();
    expect(tools.map((t) => t.name)).toEqual(TOOL_NAMES.filter((n) => !isAccountTool(n)));
    for (const def of loadToolDefinitions().filter((d) => !isAccountTool(d.name))) {
      const listed = tools.find((t) => t.name === def.name);
      expect(listed?.title).toBe(def.title);
      expect(listed?.description).toBe(def.description);
      expect(listed?.annotations).toEqual(def.annotations);
      // Only the basket tools that change a basket are not read-only.
      expect(listed?.annotations?.readOnlyHint).toBe(
        !BASKET_TOOL_NAMES.includes(def.name) || def.name === "get_basket",
      );
      expect(listed?.inputSchema).toEqual(def.inputSchema);
      expect(listed?.outputSchema).toEqual(def.outputSchema);
      expect(listed?._meta).toEqual(def._meta);
    }
    expect(tools.find((t) => t.name === "search_products")?._meta).toEqual({
      ui: { resourceUri: UI_RESOURCE_URIS.productList },
    });
    expect(tools.find((t) => t.name === "get_product")?._meta).toEqual({
      ui: { resourceUri: UI_RESOURCE_URIS.productCard },
    });
  });
});

describe("search_products", () => {
  type Out = {
    results: { id: string; score: number; in_stock: boolean; price_from: { amount: string; currency: string } }[];
    total_matches: number;
  };

  it("ranks the best text match first", async () => {
    const r = out<Out>(await ctx.call("search_products", { query: "waterproof jacket" }));
    expect(r.results.slice(0, 2).map((p) => p.id)).toEqual(["nf-001", "nf-002"]);
    expect(r.results[0]?.score).toBe(6); // "waterproof" (title, 3) + "jacket" (title, 3); tie broken by id
  });

  it("defaults to GBP and 10 results, and caps at the limit", async () => {
    const r = out<Out>(await ctx.call("search_products", { query: "hiking camping winter running" }));
    expect(r.results.length).toBeLessThanOrEqual(10);
    expect(r.total_matches).toBeGreaterThan(r.results.length);
    expect(r.results.every((p) => p.price_from.currency === "GBP")).toBe(true);
    const r3 = out<Out>(await ctx.call("search_products", { query: "hiking", limit: 3 }));
    expect(r3.results).toHaveLength(3);
  });

  it("uses the ship-to market's currency and drops items that do not ship there", async () => {
    const r = out<Out>(await ctx.call("search_products", { query: "parka gas", filters: { ship_to_country: "US" } }));
    expect(r.results.map((p) => p.id)).not.toContain("nf-003"); // parka: no US shipping
    expect(r.results.map((p) => p.id)).not.toContain("nf-017"); // canister: GB only
    const de = out<Out>(await ctx.call("search_products", { query: "jacket", filters: { ship_to_country: "DE" } }));
    expect(de.results.every((p) => p.price_from.currency === "EUR")).toBe(true);
  });

  it("applies category, max_price and in_stock_only as filters", async () => {
    const r = out<Out>(
      await ctx.call("search_products", {
        query: "tent",
        filters: { category: "camping", in_stock_only: true, max_price: 300, currency: "GBP" },
      }),
    );
    expect(r.results.map((p) => p.id)).toEqual(["nf-010"]); // Bothy 3 is out of stock
    const cheap = out<Out>(await ctx.call("search_products", { query: "tent", filters: { max_price: 10 } }));
    expect(cheap.results).toEqual([]);
    expect(cheap.total_matches).toBe(0);
  });

  it("keeps out-of-stock items unless in_stock_only, and does not rank them lower", async () => {
    const r = out<Out>(await ctx.call("search_products", { query: "walking poles" }));
    expect(r.results[0]).toMatchObject({ id: "nf-020", in_stock: false });
  });

  it("rejects invalid input with INVALID_INPUT", async () => {
    for (const args of [
      { query: "" },
      { query: "tent", limit: 21 },
      { query: "tent", filters: { ship_to_country: "gb" } },
      { query: "tent", extra: true },
      {},
    ]) {
      const r = await ctx.call("search_products", args);
      expect(r.isError).toBe(true);
      expect(errorOf(r).code).toBe("INVALID_INPUT");
    }
    const lower = errorOf(await ctx.call("search_products", { query: "tent", filters: { ship_to_country: "gb" } }));
    expect(lower.message).toMatch(/filters\.ship_to_country must be a two-letter upper-case/);
  });

  it("rejects an unknown category and lists the known ones", async () => {
    const e = errorOf(await ctx.call("search_products", { query: "tent", filters: { category: "kayaks" } }));
    expect(e.code).toBe("INVALID_INPUT");
    expect(e.details?.known_categories).toContain("camping");
  });

  it("returns UNSUPPORTED_COUNTRY for a country the store does not sell to", async () => {
    const e = errorOf(await ctx.call("search_products", { query: "tent", filters: { ship_to_country: "JP" } }));
    expect(e.code).toBe("UNSUPPORTED_COUNTRY");
    expect(e.details?.supported_countries).toEqual(["GB", "US", "DE", "FR", "IE"]);
  });

  it("stays under the size limit at the maximum result count", async () => {
    const r = await ctx.call("search_products", {
      query: "northfield tarn hiking camping waterproof winter running accessories",
      limit: 20,
    });
    expect(out<Out>(r).results).toHaveLength(20);
  });
});

describe("get_product", () => {
  it("returns the full catalogue item", async () => {
    const r = await ctx.call("get_product", { id: "nf-001" });
    expect(out<{ product: unknown }>(r).product).toEqual(catalog.items[0]);
  });

  it("returns NOT_FOUND for an unknown id", async () => {
    const r = await ctx.call("get_product", { id: "nf-999" });
    expect(errorOf(r)).toEqual({ code: "NOT_FOUND", message: "No product with id nf-999.", details: { id: "nf-999" } });
  });

  it("rejects invalid input", async () => {
    expect(errorOf(await ctx.call("get_product", { id: "" })).code).toBe("INVALID_INPUT");
    expect(errorOf(await ctx.call("get_product", {})).message).toMatch(/missing required field "id"/);
  });

  it("every product stays under the size limit", async () => {
    for (const item of catalog.items) await ctx.call("get_product", { id: item.id });
  });
});

describe("check_availability", () => {
  type Out = {
    available: boolean;
    reason: string;
    quantity_available: number;
    unit_price: { amount: string; currency: string };
  };

  it("is available with stock, priced in the shopper's currency", async () => {
    const r = out<Out>(await ctx.call("check_availability", { sku: "NF-001-L", quantity: 2, ship_to_country: "US" }));
    expect(r).toMatchObject({ available: true, reason: "AVAILABLE", quantity_available: 7 });
    expect(r.unit_price).toEqual({ amount: "177.99", currency: "USD" });
  });

  it("answers OUT_OF_STOCK for zero stock (not an error)", async () => {
    const res = await ctx.call("check_availability", { sku: "NF-001-M", quantity: 1, ship_to_country: "GB" });
    expect(res.isError).toBeFalsy();
    expect(out<Out>(res)).toMatchObject({ available: false, reason: "OUT_OF_STOCK", quantity_available: 0 });
  });

  it("answers INSUFFICIENT_STOCK when asking for more than is held", async () => {
    const r = out<Out>(await ctx.call("check_availability", { sku: "NF-003-L", quantity: 2, ship_to_country: "GB" }));
    expect(r).toMatchObject({ available: false, reason: "INSUFFICIENT_STOCK", quantity_available: 1 });
  });

  it("returns UNSUPPORTED_COUNTRY when the product does not ship there", async () => {
    const e = errorOf(await ctx.call("check_availability", { sku: "NF-003-M", quantity: 1, ship_to_country: "US" }));
    expect(e.code).toBe("UNSUPPORTED_COUNTRY");
    expect(e.details?.ships_to).toEqual(["GB", "DE", "FR", "IE"]);
  });

  it("returns NOT_FOUND for an unknown SKU", async () => {
    const e = errorOf(await ctx.call("check_availability", { sku: "NOPE", quantity: 1, ship_to_country: "GB" }));
    expect(e.code).toBe("NOT_FOUND");
  });

  it("rejects invalid input", async () => {
    for (const args of [
      { sku: "NF-001-L", quantity: 0, ship_to_country: "GB" },
      { sku: "NF-001-L", quantity: 1.5, ship_to_country: "GB" },
      { sku: "NF-001-L", quantity: 101, ship_to_country: "GB" },
      { sku: "NF-001-L", quantity: 1, ship_to_country: "UK1" },
      { sku: "NF-001-L", quantity: 1 },
    ]) {
      expect(errorOf(await ctx.call("check_availability", args)).code).toBe("INVALID_INPUT");
    }
  });
});

describe("get_shipping_options", () => {
  it("lists options for the country only", async () => {
    const r = out<{ options: { country: string; service: string }[] }>(
      await ctx.call("get_shipping_options", { sku: "NF-010-STD", ship_to_country: "GB" }),
    );
    expect(r.options.map((o) => o.service)).toEqual(["Standard", "Next day"]);
    expect(r.options.every((o) => o.country === "GB")).toBe(true);
  });

  it("works for an out-of-stock SKU (shipping is not stock)", async () => {
    const r = await ctx.call("get_shipping_options", { sku: "NF-011-STD", ship_to_country: "FR" });
    expect(r.isError).toBeFalsy();
  });

  it("returns UNSUPPORTED_COUNTRY for a GB-only item to DE", async () => {
    const e = errorOf(await ctx.call("get_shipping_options", { sku: "NF-017-STD", ship_to_country: "DE" }));
    expect(e).toMatchObject({ code: "UNSUPPORTED_COUNTRY", details: { ships_to: ["GB"] } });
  });

  it("returns NOT_FOUND and INVALID_INPUT", async () => {
    expect(errorOf(await ctx.call("get_shipping_options", { sku: "X", ship_to_country: "GB" })).code).toBe("NOT_FOUND");
    expect(errorOf(await ctx.call("get_shipping_options", { sku: "X" })).code).toBe("INVALID_INPUT");
  });
});

describe("standard MCP clients accept error results", () => {
  // Errors carry no structuredContent (contracts/README.md), so the SDK client's outputSchema
  // check does not reject them. Before the contract change, Client.callTool threw here.
  it("Client.callTool resolves with isError and a parseable ToolError", async () => {
    const r = await ctx.client.callTool({ name: "get_product", arguments: { id: "nf-999" } });
    expect(r.isError).toBe(true);
    expect(r.structuredContent).toBeUndefined();
    expect(parseToolError(r as CallToolResult)).toEqual({
      error: { code: "NOT_FOUND", message: "No product with id nf-999.", details: { id: "nf-999" } },
    });
  });

  it("Client.callTool accepts success results (output schema check passes)", async () => {
    const r = await ctx.client.callTool({ name: "get_product", arguments: { id: "nf-001" } });
    expect(r.isError).toBeFalsy();
  });
});

describe("unknown tool", () => {
  it("returns a structured INVALID_INPUT error", async () => {
    const r = await ctx.app.callTool("place_order", {});
    expect(errorOf(r as never)).toMatchObject({ code: "INVALID_INPUT", message: 'Unknown tool "place_order".' });
  });
});

describe("ranking function", () => {
  const item = (id: string, over: Partial<(typeof catalog.items)[number]>) =>
    ({ ...catalog.items[0], id, ...over }) as (typeof catalog.items)[number];

  it("tokenises, drops stop words and single letters, and strips plural s", () => {
    expect(terms("Boots for the Men's 2-person TENTS, glass")).toEqual(["boot", "men", "2", "person", "tent", "glass"]);
  });

  it("scores each query term once at its best field weight", () => {
    const base = { title: "x", tags: [], category: "y", brand: "z", attributes: {}, description: "" };
    expect(score(item("a", { ...base, title: "Tent" }), "tent")).toBe(3);
    expect(score(item("a", { ...base, tags: ["tent"] }), "tent")).toBe(2);
    expect(score(item("a", { ...base, category: "tent" }), "tent")).toBe(2);
    expect(score(item("a", { ...base, brand: "Tent" }), "tent")).toBe(1);
    expect(score(item("a", { ...base, attributes: { k: "tent" } }), "tent")).toBe(1);
    expect(score(item("a", { ...base, description: "a tent" }), "tent")).toBe(1);
    expect(score(item("a", { ...base, title: "Tent", tags: ["tent"], description: "tent" }), "tent tent")).toBe(3);
    expect(score(item("a", base), "tent")).toBe(0);
  });

  it("breaks ties by id and drops zero scores", () => {
    const base = { title: "Tent", tags: [], category: "c", brand: "b", attributes: {}, description: "" };
    const ranked = rank([item("b", base), item("a", base), item("c", { ...base, title: "Stove" })], "tent");
    expect(ranked.map((r) => r.item.id)).toEqual(["a", "b"]);
  });
});
