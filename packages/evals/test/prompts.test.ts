// Checks the prompt set itself: shape, coverage, and that each expectation
// agrees with the fixture, so a typo in a JSONL file cannot become a bad grade.
import { loadCatalog } from "@agent-ready/catalog-core";
import { describe, expect, it } from "vitest";
import { loadPrompts } from "../src/prompts.ts";
import { createEvalServer } from "../src/server.ts";
import { INTENTS } from "../src/types.ts";

const prompts = loadPrompts();
const catalog = loadCatalog();
const ids = new Set(catalog.items.map((i) => i.id));
const skus = new Set(catalog.items.flatMap((i) => i.variants.map((v) => v.sku)));
const server = createEvalServer(catalog);

describe("prompt set", () => {
  it("has 40 to 60 prompts", () => {
    expect(prompts.length).toBeGreaterThanOrEqual(40);
    expect(prompts.length).toBeLessThanOrEqual(60);
  });

  it("covers every intent with at least five prompts", () => {
    for (const intent of INTENTS) expect(prompts.filter((p) => p.intent === intent).length).toBeGreaterThanOrEqual(5);
  });

  it("only expects products and SKUs that exist", () => {
    for (const p of prompts) {
      for (const id of p.expected.acceptable) expect(ids.has(id), `${p.id}: ${id}`).toBe(true);
      for (const c of p.expected_tool_calls) {
        const sku = c.args?.sku;
        if (typeof sku === "string") expect(skus.has(sku), `${p.id}: ${sku}`).toBe(true);
      }
    }
  });

  it("has notes explaining every expectation", () => {
    for (const p of prompts) expect(p.notes.length, p.id).toBeGreaterThan(10);
  });

  // Where a prompt pins an exact SKU and country, ask the server and check the
  // expectation matches its answer.
  it("agrees with the fixture on shipping and stock", async () => {
    for (const p of prompts) {
      for (const c of p.expected_tool_calls) {
        const { sku, ship_to_country: country } = c.args ?? {};
        if (typeof sku !== "string" || typeof country !== "string") continue;
        const res = await server.callTool("get_shipping_options", { sku, ship_to_country: country });
        if (p.expected.acceptable.length === 0) expect(res.isError, `${p.id} should not ship`).toBe(true);
        else expect(res.isError, `${p.id} should ship`).toBe(false);
      }
      if (p.answer_patterns?.some((re) => re.includes("out of stock"))) {
        const call = p.expected_tool_calls.find((c) => typeof c.args?.sku === "string");
        if (!call) continue;
        const res = await server.callTool("check_availability", {
          sku: call.args?.sku,
          quantity: 1,
          ship_to_country: p.shopper_country,
        });
        expect((res.structuredContent as { available: boolean }).available, `${p.id} should be out of stock`).toBe(
          false,
        );
      }
    }
  });

  it("budget prompts' acceptable products are within budget in the shopper's currency", async () => {
    const limits: Record<string, number> = {
      "budg-01": 100,
      "budg-02": 150,
      "budg-04": 30,
      "budg-05": 100,
      "budg-08": 50,
    };
    const currency: Record<string, string> = { GB: "GBP", US: "USD", DE: "EUR" };
    for (const [id, max] of Object.entries(limits)) {
      const p = prompts.find((x) => x.id === id);
      if (!p) throw new Error(`missing ${id}`);
      for (const pid of p.expected.acceptable) {
        const item = catalog.items.find((i) => i.id === pid);
        const cheapest = Math.min(
          ...(item?.variants ?? []).map((v) =>
            Number(v.prices.find((pr) => pr.currency === currency[p.shopper_country])?.amount),
          ),
        );
        expect(cheapest, `${id}: ${pid}`).toBeLessThanOrEqual(max);
      }
    }
  });
});
