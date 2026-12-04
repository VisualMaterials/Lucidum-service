// Deterministic server tests (spec 03 scope): contract tests per tool, ranking
// tests with fixed expected top results, and a regression snapshot. They run
// through createEvalServer, which is spec 02's real server (see src/server.ts).
import { loadCatalog } from "@agent-ready/catalog-core";
import {
  BASKET_TOOL_NAMES,
  isAccountTool,
  loadErrorSchema,
  loadToolDefinitions,
  parseToolError,
  TOOL_NAMES,
} from "@agent-ready/contracts";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { createEvalServer, type ToolCallResult } from "../src/server.ts";

const ajv = new Ajv2020({ strict: false, allErrors: true });
const tools = loadToolDefinitions();
const outputValidators = Object.fromEntries(tools.map((t) => [t.name, ajv.compile(t.outputSchema)]));
const validateError = ajv.compile(loadErrorSchema());
const server = createEvalServer(loadCatalog());

async function call(name: string, args: unknown) {
  const res = await server.callTool(name, args);
  if (res.isError) {
    const err = parseToolError(res);
    expect(err, "error result must carry a ToolError").toBeDefined();
    expect(validateError(err), JSON.stringify(validateError.errors)).toBe(true);
  } else {
    const v = outputValidators[name];
    expect(v?.(res.structuredContent), JSON.stringify(v?.errors)).toBe(true);
  }
  return res;
}
const errorCode = (r: ToolCallResult) => parseToolError(r)?.error.code;
const ids = (r: ToolCallResult) => (r.structuredContent as { results: Array<{ id: string }> }).results.map((p) => p.id);

describe("error shape (contracts/README.md)", () => {
  it("returns errors as one JSON text block with no structuredContent", async () => {
    const r = await server.callTool("get_product", { id: "nf-999" });
    expect(r.isError).toBe(true);
    expect(r.structuredContent).toBeUndefined();
    expect(r.content).toHaveLength(1);
    expect(JSON.parse(r.content[0]?.text ?? "")).toEqual(parseToolError(r));
  });
});

describe("tool list", () => {
  it("lists the served tools except the basket tools (no eval prompt uses them yet) and the account tools", () => {
    expect(server.listTools().map((t) => t.name)).toEqual(
      TOOL_NAMES.filter((n) => !BASKET_TOOL_NAMES.includes(n) && !isAccountTool(n)),
    );
  });
});

describe("search_products contract", () => {
  it("returns schema-valid results", async () => {
    const r = await call("search_products", { query: "waterproof jacket" });
    expect(r.isError).toBe(false);
    expect(ids(r).length).toBeGreaterThan(0);
  });
  it("rejects invalid input with INVALID_INPUT", async () => {
    for (const bad of [
      {},
      { query: "" },
      { query: "x", limit: 21 },
      { query: "x", filters: { ship_to_country: "gb" } },
    ]) {
      const r = await call("search_products", bad);
      expect(r.isError).toBe(true);
      expect(errorCode(r)).toBe("INVALID_INPUT");
    }
  });
  it("applies ship_to_country, in_stock_only and max_price filters", async () => {
    const us = await call("search_products", { query: "gas stove canister parka", filters: { ship_to_country: "US" } });
    expect(ids(us)).not.toContain("nf-016");
    expect(ids(us)).not.toContain("nf-017");
    expect(ids(us)).not.toContain("nf-003");
    const inStock = await call("search_products", { query: "tent", filters: { in_stock_only: true } });
    expect(ids(inStock)).toEqual(["nf-010"]);
    const cheap = await call("search_products", {
      query: "sleeping bag",
      filters: { max_price: 100, currency: "GBP" },
    });
    // The filter's job: nothing over £100. Ranking matches any query term, so other cheap items
    // that mention "bag" can follow, but the sleeping bag must rank first.
    const cheapResults = (cheap.structuredContent as { results: Array<{ id: string; price_from: { amount: string } }> })
      .results;
    expect(cheapResults[0]?.id).toBe("nf-013");
    for (const r of cheapResults) expect(Number(r.price_from.amount)).toBeLessThanOrEqual(100);
    expect(ids(cheap)).not.toContain("nf-012"); // the £180 down bag
  });
  it("prices in the shopper's market currency", async () => {
    const r = await call("search_products", { query: "Bothy 2", filters: { ship_to_country: "US" }, limit: 1 });
    const top = (r.structuredContent as { results: Array<{ price_from: { amount: string; currency: string } }> })
      .results[0];
    expect(top?.price_from).toEqual({ amount: "367.99", currency: "USD" });
  });
  it("caps results at limit", async () => {
    const r = await call("search_products", { query: "hiking camping winter", limit: 2 });
    expect(ids(r)).toHaveLength(2);
    expect((r.structuredContent as { total_matches: number }).total_matches).toBeGreaterThan(2);
  });
});

describe("get_product contract", () => {
  it("returns a product", async () => {
    const r = await call("get_product", { id: "nf-001" });
    expect((r.structuredContent as { product: { id: string } }).product.id).toBe("nf-001");
  });
  it("returns NOT_FOUND for an unknown id", async () => {
    expect(errorCode(await call("get_product", { id: "nf-999" }))).toBe("NOT_FOUND");
  });
});

describe("check_availability contract", () => {
  it("reports available stock with the market price", async () => {
    const r = await call("check_availability", { sku: "NF-010-STD", quantity: 2, ship_to_country: "GB" });
    expect(r.structuredContent).toMatchObject({
      available: true,
      reason: "AVAILABLE",
      unit_price: { currency: "GBP" },
    });
  });
  it("treats zero stock as an answer, not an error", async () => {
    const r = await call("check_availability", { sku: "NF-020-STD", quantity: 1, ship_to_country: "GB" });
    expect(r.isError).toBe(false);
    expect(r.structuredContent).toMatchObject({ available: false, reason: "OUT_OF_STOCK", quantity_available: 0 });
  });
  it("reports insufficient stock", async () => {
    const r = await call("check_availability", { sku: "NF-010-STD", quantity: 3, ship_to_country: "GB" });
    expect(r.structuredContent).toMatchObject({ available: false, reason: "INSUFFICIENT_STOCK" });
  });
  it("returns UNSUPPORTED_COUNTRY where the product does not ship", async () => {
    const r = await call("check_availability", { sku: "NF-017-STD", quantity: 1, ship_to_country: "US" });
    expect(errorCode(r)).toBe("UNSUPPORTED_COUNTRY");
  });
  it("returns NOT_FOUND for an unknown SKU and INVALID_INPUT for a bad quantity", async () => {
    expect(errorCode(await call("check_availability", { sku: "NOPE", quantity: 1, ship_to_country: "GB" }))).toBe(
      "NOT_FOUND",
    );
    expect(errorCode(await call("check_availability", { sku: "NF-010-STD", quantity: 0, ship_to_country: "GB" }))).toBe(
      "INVALID_INPUT",
    );
  });
});

describe("get_shipping_options contract", () => {
  it("lists only the requested country's options", async () => {
    const r = await call("get_shipping_options", { sku: "NF-004-M", ship_to_country: "GB" });
    const opts = (r.structuredContent as { options: Array<{ country: string; service: string }> }).options;
    expect(opts.map((o) => o.service)).toEqual(["Standard", "Next day"]);
    expect(opts.every((o) => o.country === "GB")).toBe(true);
  });
  it("returns UNSUPPORTED_COUNTRY where the product does not ship", async () => {
    expect(errorCode(await call("get_shipping_options", { sku: "NF-003-M", ship_to_country: "US" }))).toBe(
      "UNSUPPORTED_COUNTRY",
    );
  });
});

// Ranking: fixed expected top results for unambiguous queries.
describe("ranking", () => {
  it.each([
    ["merino socks", "nf-007"],
    ["rechargeable headtorch", "nf-015"],
    ["2-person tent", "nf-010"],
    ["insulated parka", "nf-003"],
    ["trail running shoe", "nf-006"],
    ["gas canister", "nf-017"],
  ])("%s ranks %s first", async (query, expected) => {
    expect(ids(await call("search_products", { query }))[0]).toBe(expected);
  });
});

// Regression snapshot: top three ids for a fixed set of queries, from the real
// server's ranking (apps/server/src/ranking.ts). If ranking changes, review the
// diff and update with `pnpm test -u`.
describe("regression snapshot", () => {
  it("top three results for fixed queries", async () => {
    const queries = ["jacket", "waterproof", "sleeping bag", "backpack", "winter", "camping stove", "hiking"];
    const snap: Record<string, string[]> = {};
    for (const q of queries) snap[q] = ids(await call("search_products", { query: q, limit: 3 }));
    expect(snap).toMatchSnapshot();
  });
});
