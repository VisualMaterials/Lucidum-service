// Phase 2, spec 01: the new fixture data and the agreed-but-unimplemented tool contracts.
import { loadCatalog, loadDemoAccounts } from "@agent-ready/catalog-core";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import {
  ACCOUNT_TOOL_NAMES,
  BASKET_TOOL_NAMES,
  type Basket,
  type BasketOutput,
  KIT_ROLES,
  loadCatalogSchema,
  loadDemoAccountsSchema,
  loadErrorSchema,
  loadPlannedToolDefinitions,
  loadToolDefinitions,
  PLANNED_TOOL_NAMES,
  parseToolError,
  type RecommendSizeOutput,
  type SearchProductsOutput,
  TOOL_NAMES,
  toolErrorContent,
} from "../src/index";

const ajv = new Ajv2020({ strict: true, allErrors: true });
const catalog = loadCatalog();
const accounts = loadDemoAccounts();
// Phase 2 tools still planned, plus the basket tools served since spec 04 (recommend_size: see `served`).
const planned = [
  ...loadPlannedToolDefinitions(),
  ...loadToolDefinitions().filter((t) => BASKET_TOOL_NAMES.includes(t.name)),
];
const plannedByName = Object.fromEntries(planned.map((t) => [t.name, t]));
const served = Object.fromEntries(loadToolDefinitions().map((t) => [t.name, t]));
const variantsBySku = new Map(catalog.items.flatMap((i) => i.variants.map((v) => [v.sku, { item: i, variant: v }])));
const gbp = (amount: string) => ({ amount, currency: "GBP" as const });
const pence = (amount: string) => Math.round(Number(amount) * 100);

describe("planned tool definitions", () => {
  it("are the phase 2 tools still planned (none since spec 05), plus the basket tools served since spec 04", () => {
    expect(planned.map((t) => t.name)).toEqual([...PLANNED_TOOL_NAMES, ...BASKET_TOOL_NAMES]);
    for (const name of PLANNED_TOOL_NAMES) expect((TOOL_NAMES as readonly string[]).includes(name)).toBe(false);
  });

  it.each(planned)("$name has a title and compilable schemas", (t) => {
    expect(t.title.length).toBeGreaterThan(0);
    expect(t.annotations.title).toBe(t.title);
    expect(t.annotations.openWorldHint).toBe(false);
    expect(() => ajv.compile(t.inputSchema)).not.toThrow();
    expect(() => ajv.compile(t.outputSchema)).not.toThrow();
  });

  it("marks only lookups read-only and only line updates destructive", () => {
    const readOnly = planned.filter((t) => t.annotations.readOnlyHint).map((t) => t.name);
    const destructive = planned.filter((t) => t.annotations.destructiveHint).map((t) => t.name);
    expect(readOnly.sort()).toEqual(["get_basket"]);
    expect(served.recommend_size?.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(destructive).toEqual(["update_basket_line"]);
  });

  it("account tools (served since spec 05) read only, except the simulated exchange", () => {
    const account = ACCOUNT_TOOL_NAMES.map((n) => served[n]);
    expect(account.map((t) => [t?.name, t?.annotations.readOnlyHint, t?.annotations.destructiveHint])).toEqual([
      ["get_my_orders", true, false],
      ["get_my_sizes", true, false],
      ["request_exchange", false, false],
    ]);
  });

  it("bounds basket handles, quantities and line counts", () => {
    const add = ajv.compile(plannedByName.add_to_basket?.inputSchema ?? {});
    expect(add({ basket_id: "b", sku: "NF-017-STD", quantity: 10 })).toBe(true);
    expect(add({ basket_id: "b", sku: "NF-017-STD", quantity: 11 })).toBe(false);
    expect(add({ basket_id: "x".repeat(2049), sku: "NF-017-STD" })).toBe(false);
    const update = ajv.compile(plannedByName.update_basket_line?.inputSchema ?? {});
    expect(update({ basket_id: "b", sku: "NF-017-STD", quantity: 0 })).toBe(true);
  });

  it("recommend_size accepts a usual UK size or measurements", () => {
    const validate = ajv.compile(served.recommend_size?.inputSchema ?? {});
    expect(validate({ product_id: "nf-005", usual_uk_size: "9" })).toBe(true);
    expect(validate({ product_id: "nf-005", measurements: { foot_length_mm: 268 } })).toBe(true);
    expect(validate({ product_id: "nf-005", measurements: {} })).toBe(false);
    expect(validate({ product_id: "nf-005", measurements: { shoe_size_eu: 43 } })).toBe(false);
  });

  it("sample outputs typed in TypeScript validate", () => {
    const rec: RecommendSizeOutput = {
      product_id: "nf-005",
      size_chart: "footwear",
      recommended: { sku: "NF-005-UK10", size: "UK 10", in_stock: true },
      confidence: "medium",
      reason: "Runs about half a size small; most people go up one size.",
      needs: [],
    };
    expect(ajv.compile(served.recommend_size?.outputSchema ?? {})(rec)).toBe(true);

    const basket: Basket = {
      basket_id: "opaque",
      ship_to_country: "GB",
      currency: "GBP",
      arrive_by: "2026-12-11",
      lines: [
        {
          sku: "NF-017-STD",
          product_id: "nf-017",
          title: "Canister",
          variant_title: "Standard",
          quantity: 2,
          unit_price: gbp("6.00"),
          line_total: gbp("12.00"),
          in_stock: true,
          kit_role: "fuel",
        },
      ],
      subtotal: gbp("12.00"),
      shipping: {
        service: "Standard",
        price: gbp("3.95"),
        estimated_arrival: { earliest: "2026-12-09", latest: "2026-12-10" },
      },
      total: gbp("15.95"),
      warnings: [],
      expires_at: "2026-12-08T10:00:00Z",
    };
    const out: BasketOutput = { basket };
    for (const name of ["create_basket", "add_to_basket", "update_basket_line", "get_basket"] as const) {
      expect(ajv.compile(plannedByName[name]?.outputSchema ?? {})(out)).toBe(true);
    }
    const checkout = ajv.compile(plannedByName.start_checkout?.outputSchema ?? {});
    expect(checkout({ checkout_url: "https://example.com/checkout", basket, note: "Demo: no payment is taken." })).toBe(
      true,
    );
  });
});

describe("phase 2 additions to served tools stay backward compatible", () => {
  it("search_products accepts the new filters and an optional delivery field", () => {
    const input = ajv.compile(served.search_products?.inputSchema ?? {});
    expect(
      input({ query: "tent", filters: { ship_to_country: "GB", arrive_by: "2026-12-11", kit_role: "shelter" } }),
    ).toBe(true);
    expect(input({ query: "gas", filters: { compatible_with: "nf-016" } })).toBe(true);
    expect(input({ query: "tent", filters: { kit_role: "kitchen-sink" } })).toBe(false);
    const item = catalog.items[0];
    if (!item) throw new Error("fixture is empty");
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
          price_from: gbp("10.00"),
          in_stock: true,
          score: 1,
          delivery: { service: "Express", estimated_arrival: { earliest: "2026-12-08", latest: "2026-12-09" } },
        },
      ],
      total_matches: 1,
    };
    expect(ajv.compile(served.search_products?.outputSchema ?? {})(out)).toBe(true);
  });

  it("get_shipping_options allows arrival dates and a cut-off with an offset", () => {
    const validate = ajv.compile(served.get_shipping_options?.outputSchema ?? {});
    const option = {
      country: "GB",
      service: "Standard",
      price: gbp("3.95"),
      min_days: 2,
      max_days: 3,
      estimated_arrival: { earliest: "2026-12-09", latest: "2026-12-10" },
      order_within: "2026-12-07T14:00:00+00:00",
    };
    expect(validate({ sku: "NF-010-STD", product_id: "nf-010", ship_to_country: "GB", options: [option] })).toBe(true);
    expect(
      validate({
        sku: "NF-010-STD",
        product_id: "nf-010",
        ship_to_country: "GB",
        options: [{ ...option, order_within: "tomorrow" }],
      }),
    ).toBe(false);
  });

  it("the new error codes validate and parse", () => {
    const schema = ajv.compile(loadErrorSchema());
    for (const code of ["AUTH_REQUIRED", "BASKET_EXPIRED"] as const) {
      const err = { error: { code, message: "x" } };
      expect(schema(err)).toBe(true);
      expect(parseToolError({ isError: true, content: toolErrorContent(err) })).toEqual(err);
    }
  });
});

describe("Northfield phase 2 fixture data", () => {
  const charts = new Map((catalog.store.size_charts ?? []).map((c) => [c.id, c]));

  it("still validates and gives every item a kit role", () => {
    expect(ajv.compile(loadCatalogSchema())(catalog)).toBe(true);
    for (const item of catalog.items) expect(KIT_ROLES).toContain(item.kit_role);
  });

  it("has a dispatch calendar with sorted, unique holidays", () => {
    const dispatch = catalog.store.dispatch;
    expect(dispatch?.timezone).toBe("Europe/London");
    const dates = dispatch?.holidays.map((h) => h.date) ?? [];
    expect(dates.length).toBeGreaterThan(0);
    expect([...dates].sort()).toEqual(dates);
    expect(new Set(dates).size).toBe(dates.length);
  });

  it("points every fit at a size chart that covers every variant size", () => {
    const withFit = catalog.items.filter((i) => i.fit);
    expect(withFit.length).toBeGreaterThan(0);
    for (const item of withFit) {
      const chart = charts.get(item.fit?.size_chart ?? "");
      expect(chart, item.id).toBeDefined();
      const sizes = new Set(chart?.rows.map((r) => r.size));
      for (const v of item.variants) {
        const size = v.options.size ?? v.options.length ?? v.options.back_length;
        expect(sizes.has(size ?? ""), `${v.sku} ${size}`).toBe(true);
      }
    }
  });

  it("has size chart rows with sensible ranges", () => {
    for (const chart of charts.values())
      for (const row of chart.rows)
        for (const [key, range] of Object.entries(row.measurements))
          expect(range.min, `${chart.id} ${row.size} ${key}`).toBeLessThanOrEqual(range.max);
  });

  it("matches every compatibility requirement with an item that provides it", () => {
    const provided = new Set(catalog.items.flatMap((i) => i.compatibility?.provides ?? []));
    const required = catalog.items.flatMap((i) => i.compatibility?.requires ?? []);
    expect(required.length).toBeGreaterThan(0);
    for (const token of required) expect(provided.has(token), token).toBe(true);
  });
});

describe("demo accounts", () => {
  it("validate against demo-accounts.schema.json", () => {
    const validate = ajv.compile(loadDemoAccountsSchema());
    const ok = validate(accounts);
    expect(validate.errors ?? []).toEqual([]);
    expect(ok).toBe(true);
  });

  it("are fictional: example.com addresses only", () => {
    for (const a of accounts.accounts) expect(a.email.endsWith("@example.com")).toBe(true);
  });

  it("order real SKUs at the fixture's prices, with totals that add up", () => {
    for (const order of accounts.accounts.flatMap((a) => a.orders)) {
      let sum = pence(order.shipping.price.amount);
      for (const line of order.lines) {
        const found = variantsBySku.get(line.sku);
        expect(found, `${order.order_id} ${line.sku}`).toBeDefined();
        expect(found?.item.id).toBe(line.product_id);
        expect(found?.variant.prices).toContainEqual(line.unit_price);
        sum += pence(line.unit_price.amount) * line.quantity;
      }
      expect(pence(order.total.amount), order.order_id).toBe(sum);
      if (order.delivered_on) expect(order.delivered_on >= order.placed_on).toBe(true);
    }
  });

  it("save sizes that exist in the store's size charts", () => {
    const charts = new Map((catalog.store.size_charts ?? []).map((c) => [c.id, c]));
    for (const s of accounts.accounts.flatMap((a) => a.saved_sizes)) {
      expect(
        charts.get(s.size_chart)?.rows.some((r) => r.size === s.size),
        `${s.size_chart} ${s.size}`,
      ).toBe(true);
    }
  });
});
