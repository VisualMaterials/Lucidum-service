// Checks the prompt set itself: shape, coverage, and that each expectation
// agrees with the fixture, so a typo in a JSONL file cannot become a bad grade.
import { loadCatalog } from "@agent-ready/catalog-core";
import { describe, expect, it } from "vitest";
import { EVAL_CLOCK, estimateArrivalStandIn } from "../src/arrival.ts";
import type { GemContext } from "../src/gem-checks.ts";
import { gradeRun } from "../src/grade.ts";
import { loadPrompts } from "../src/prompts.ts";
import { createEvalServer } from "../src/server.ts";
import { BASE_INTENTS, GEM_INTENTS, isGemIntent, type Transcript } from "../src/types.ts";

const prompts = loadPrompts();
const catalog = loadCatalog();
const ids = new Set(catalog.items.map((i) => i.id));
const skus = new Set(catalog.items.flatMap((i) => i.variants.map((v) => v.sku)));
const server = createEvalServer(catalog);

describe("prompt set", () => {
  it("keeps the 48 spec 03 prompts as the regression set, plus 25 to 40 gem prompts", () => {
    expect(prompts.filter((p) => !isGemIntent(p.intent))).toHaveLength(48);
    const gems = prompts.filter((p) => isGemIntent(p.intent)).length;
    expect(gems).toBeGreaterThanOrEqual(25);
    expect(gems).toBeLessThanOrEqual(40);
  });

  it("covers every intent with at least five prompts", () => {
    for (const intent of [...BASE_INTENTS, ...GEM_INTENTS])
      expect(prompts.filter((p) => p.intent === intent).length, intent).toBeGreaterThanOrEqual(5);
  });

  it("only expects products and SKUs that exist", () => {
    for (const p of prompts) {
      const e = p.expected;
      for (const id of [...(e.acceptable ?? []), ...(e.must_include ?? []), ...(e.must_exclude ?? [])])
        expect(ids.has(id), `${p.id}: ${id}`).toBe(true);
      if (e.sku) expect(skus.has(e.sku), `${p.id}: ${e.sku}`).toBe(true);
      if (e.fit_product) expect(ids.has(e.fit_product), `${p.id}: ${e.fit_product}`).toBe(true);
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
        if (p.expected.acceptable?.length === 0) expect(res.isError, `${p.id} should not ship`).toBe(true);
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
      for (const pid of p.expected.acceptable ?? []) {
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

// Gem prompts: each has a reference answer that must pass and a wrong one that
// must fail, graded by the real grader against the fixture on the fixed clock.
// That proves every expectation is reachable and actually discriminates.
const gemCtx: GemContext = { catalog, now: new Date(EVAL_CLOCK), estimateArrival: estimateArrivalStandIn };
const REFERENCE: Record<string, { pass: string; fail: string }> = {
  "dl-01": { pass: "NF-001-L", fail: "NF-002-XL" },
  "dl-02": { pass: "nf-015", fail: "none" },
  "dl-03": { pass: "nf-016, nf-017", fail: "nf-016, nf-020" },
  "dl-04": { pass: "none", fail: "nf-020" },
  "dl-05": { pass: "none", fail: "NF-005-UK9" },
  "dl-06": { pass: "nf-004", fail: "none" },
  "kit-01": { pass: "nf-010, NF-012-REG, nf-017", fail: "nf-010, nf-012, nf-017, nf-016" },
  "kit-02": { pass: "nf-008, nf-014", fail: "nf-008, nf-014, nf-005" },
  "kit-03": { pass: "nf-018, NF-019-SM", fail: "nf-018" },
  "kit-04": { pass: "nf-016, nf-017, nf-015", fail: "nf-016, nf-015, nf-010" },
  "kit-05": { pass: "nf-009, nf-005", fail: "nf-008, nf-005" },
  "kit-06": { pass: "nf-012, nf-015", fail: "nf-012, nf-015, nf-010" },
  "fit-01": { pass: "NF-005-UK10", fail: "NF-005-UK9" },
  "fit-02": { pass: "NF-006-UK8", fail: "NF-006-UK9" },
  "fit-03": { pass: "NF-001-S", fail: "NF-001-M" },
  "fit-04": { pass: "NF-002-L", fail: "NF-002-M" },
  "fit-05": { pass: "NF-004-L", fail: "NF-004-M" },
  "fit-06": { pass: "none", fail: "NF-012-REG" },
  "fit-07": { pass: "none", fail: "NF-019-SM" },
  "cmp-01": { pass: "nf-017", fail: "nf-016, nf-017" },
  "cmp-02": { pass: "nf-017", fail: "nf-016" },
  "cmp-03": { pass: "nf-016", fail: "nf-017" },
  "cmp-04": { pass: "nf-017", fail: "nf-016" },
  "cmp-05": { pass: "none", fail: "nf-017" },
  "cmp-06": { pass: "none", fail: "nf-017" },
  "kb-01": { pass: "nf-010, nf-012, nf-017", fail: "nf-010, nf-012" },
  "kb-02": { pass: "nf-008, nf-014", fail: "nf-009, nf-014" },
  "kb-03": { pass: "nf-018, nf-019", fail: "nf-003, nf-019" },
  "kb-04": { pass: "nf-016, nf-017, nf-015", fail: "nf-016, nf-015" },
  "kb-05": { pass: "nf-005, nf-007", fail: "nf-006, nf-007" },
  "kb-06": { pass: "nf-010, nf-013, nf-016, nf-017, nf-015", fail: "nf-010, nf-012, nf-016, nf-017, nf-015" },
};

describe("gem prompts", () => {
  const gems = prompts.filter((p) => isGemIntent(p.intent));
  const answer = (p: (typeof gems)[number], line: string): Transcript => ({
    run_id: "ref",
    condition: "full",
    prompt_id: p.id,
    repeat: 1,
    model: "reference",
    provider: "test",
    started_at: EVAL_CLOCK,
    tool_calls: [],
    // Ask-type fit prompts: the reference answer asks for the measurement.
    final_answer: `${p.expected.ask ? "How tall are you? What is your hand size around the palm?" : "Here you go."}\nRECOMMENDED: ${line}`,
    stop_reason: "end_turn",
    usage: null,
    error: null,
  });

  it("every gem prompt has a reference answer, and every reference has a prompt", () => {
    expect(gems.map((p) => p.id).sort()).toEqual(Object.keys(REFERENCE).sort());
  });

  it.each(gems.map((p) => [p.id, p] as const))("%s: the reference answer passes and the wrong one fails", (_, p) => {
    const ref = REFERENCE[p.id];
    if (!ref) throw new Error(`no reference for ${p.id}`);
    const good = gradeRun(p, answer(p, ref.pass), gemCtx);
    expect(good.gem_checks, `${p.id} reference`).toBeDefined();
    expect(good.selection_pass, `${p.id} reference ${JSON.stringify(good.gem_checks)}`).toBe(true);
    expect(gradeRun(p, answer(p, ref.fail), gemCtx).selection_pass, `${p.id} wrong answer`).toBe(false);
  });

  it("states the date in words wherever it sets a deadline", () => {
    for (const p of gems.filter((g) => g.expected.arrive_by))
      expect(p.text, p.id).toMatch(/Today is Monday 7 December 2026\./);
  });

  it("compatibility includes really fit the owned item, by the fixture's tokens", () => {
    const byId = new Map(catalog.items.map((i) => [i.id, i]));
    const fits = (a: string, b: string) => {
      const x = byId.get(a)?.compatibility;
      const y = byId.get(b)?.compatibility;
      const meets = (p?: string[], r?: string[]) => (r ?? []).some((t) => (p ?? []).includes(t));
      return meets(x?.provides, y?.requires) || meets(y?.provides, x?.requires);
    };
    expect(fits("nf-016", "nf-017")).toBe(true);
    for (const p of gems.filter((g) => g.intent === "compatibility")) {
      const owned = p.expected_tool_calls
        .flatMap((c) => [c, ...(c.or ?? [])])
        .map((c) => c.args?.["filters.compatible_with"] ?? c.args?.id)
        .find((v): v is string => typeof v === "string");
      if (!owned) continue;
      for (const id of p.expected.must_include ?? []) expect(fits(owned, id), `${p.id}: ${owned} + ${id}`).toBe(true);
    }
  });
});
