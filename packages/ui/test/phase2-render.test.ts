// Spec 06 views as pure functions: compare table, card additions and basket.
import { loadCatalog } from "@agent-ready/catalog-core";
import type { Basket, CatalogItem, ShippingOption } from "@agent-ready/contracts";
import { describe, expect, it } from "vitest";
import { cutoffMessage, fastestOption, formatArrival, formatDate, formatDuration } from "../src/lib/dates";
import { compareMoney, fromMinorUnits, parseBudget, toMinorUnits } from "../src/lib/money";
import { createMockServer, mockRecommendSize, mockSearch, toToolResult } from "../src/mock/northfield";
import {
  budgetStatus,
  dearestLine,
  dearestRole,
  groupByRole,
  renderBasket,
  renderBasketError,
} from "../src/views/basket";
import { attributeLabel, compareMessage, fastestDelivery, renderCompare } from "../src/views/compare";
import { renderProductCard, renderShipping, renderSizeResult } from "../src/views/product-card";
import { renderProductList } from "../src/views/product-list";

const catalog = loadCatalog();
const byId = (id: string) => catalog.items.find((i) => i.id === id) as CatalogItem;
const NOW = new Date("2026-12-07T10:00:00Z"); // a Monday, the spec 02 fixed clock

describe("money", () => {
  it("compares decimal strings exactly", () => {
    expect(toMinorUnits("290.00")).toBe(29000);
    expect(toMinorUnits("0.07")).toBe(7);
    expect(toMinorUnits("1.5")).toBeUndefined();
    expect(compareMoney({ amount: "70.00", currency: "GBP" }, { amount: "180.00", currency: "GBP" })).toBeLessThan(0);
    expect(compareMoney({ amount: "70.00", currency: "GBP" }, { amount: "70.00", currency: "USD" })).toBeUndefined();
    expect(fromMinorUnits(7095)).toBe("70.95");
  });
  it("reads a typed budget", () => {
    expect(parseBudget("400", "GBP")).toEqual({ amount: "400.00", currency: "GBP" });
    expect(parseBudget(" £1,250.5 ", "GBP")).toEqual({ amount: "1250.50", currency: "GBP" });
    expect(parseBudget("lots", "GBP")).toBeUndefined();
    expect(parseBudget("0", "GBP")).toBeUndefined();
  });
});

describe("dates", () => {
  it("formats calendar dates without timezone shift", () => {
    expect(formatDate("2026-12-09")).toBe("Wed 9 Dec");
    expect(formatArrival({ earliest: "2026-12-08", latest: "2026-12-10" })).toBe("Tue 8 Dec – Thu 10 Dec");
    expect(formatArrival({ earliest: "2026-12-08", latest: "2026-12-08" })).toBe("Tue 8 Dec");
  });
  it("counts down to the cut-off", () => {
    expect(formatDuration(200 * 60_000)).toBe("3 h 20 min");
    expect(formatDuration(45 * 60_000)).toBe("45 min");
    const option: ShippingOption = {
      country: "GB",
      service: "Next day",
      price: { amount: "12.95", currency: "GBP" },
      min_days: 1,
      max_days: 1,
      estimated_arrival: { earliest: "2026-12-08", latest: "2026-12-08" },
      order_within: "2026-12-07T14:00:00Z",
    };
    expect(cutoffMessage(option, NOW)).toBe("Order within 4 h for Tue 8 Dec with Next day");
    expect(cutoffMessage(option, new Date("2026-12-05T10:00:00Z"))).toBe(
      "Order by Mon 7 Dec, 14:00 for Tue 8 Dec with Next day",
    );
    expect(cutoffMessage(option, new Date("2026-12-07T15:00:00Z"))).toBeUndefined();
    const { order_within: _drop, ...noCutoff } = option;
    expect(cutoffMessage(noCutoff, NOW)).toBeUndefined();
  });
  it("picks the option that arrives soonest", () => {
    const out = createMockServer(catalog, () => NOW).call("get_shipping_options", {
      sku: "NF-001-S",
      ship_to_country: "GB",
    }) as { options: ShippingOption[] };
    expect(fastestOption(out.options)?.service).toBe("Next day");
  });
});

describe("product list compare ticks", () => {
  const out = mockSearch(catalog, { limit: 6 });
  it("are hidden when the host can't call tools", () => {
    expect(renderProductList(out).value).not.toContain('name="compare"');
  });
  it("show a tick per result with an accessible name, and enable Compare at 2", () => {
    const one = renderProductList(out, { canCompare: true, selected: ["nf-001"] }).value;
    expect(one.match(/name="compare"/g)).toHaveLength(6);
    expect(one).toContain('<span class="visually-hidden"> Fellside Waterproof Jacket</span>');
    expect(one).toMatch(/id="open-compare"[^>]*disabled/);
    const two = renderProductList(out, { canCompare: true, selected: ["nf-001", "nf-002"] }).value;
    expect(two).not.toMatch(/id="open-compare"[^>]*disabled/);
    expect(two).toContain(">Compare 2</button>");
  });
  it("disable unticked boxes once 3 are ticked", () => {
    const three = renderProductList(out, { canCompare: true, selected: ["nf-001", "nf-002", "nf-003"] }).value;
    expect(three.match(/name="compare" value="[^"]+"\s+disabled/g)).toHaveLength(3);
  });
});

describe("compare table", () => {
  const server = createMockServer(catalog, () => NOW);
  const shipping = (sku: string) =>
    (server.call("get_shipping_options", { sku, ship_to_country: "GB" }) as { options: ShippingOption[] }).options;
  const opts = { country: "GB", currency: "GBP" as const, canMessage: true, canGoBack: true };

  it("lays out 2 products with exact prices, stock, fit and fastest arrival", () => {
    const items = [
      { id: "nf-010", product: byId("nf-010"), shipping: shipping("NF-010-STD") },
      { id: "nf-011", product: byId("nf-011"), shipping: shipping("NF-011-STD") },
    ];
    const markup = renderCompare(items, opts).value;
    expect(markup).toContain("Comparing 2 products");
    expect(markup).toContain("290.00 GBP");
    expect(markup).toContain("360.00 GBP");
    expect(markup).toContain("Out of stock"); // Bothy 3
    expect(markup).toContain("Tue 8 Dec (Next day)");
    expect(markup).toContain(">Berth</th>");
    expect(markup).toContain('id="ask-about"');
    expect(markup.match(/<th scope="col"/g)).toHaveLength(2);
  });

  it("lays out 3 products and fills missing attributes with a dash", () => {
    const items = ["nf-012", "nf-013", "nf-010"].map((id) => ({ id, product: byId(id) }));
    const markup = renderCompare(items, opts).value;
    expect(markup.match(/<th scope="col"/g)).toHaveLength(3);
    expect(markup).toContain("Regular fits people up to 180 cm");
    expect(markup).toContain("Comfort (°C)");
    expect(markup).toContain("<td>—</td>");
  });

  it("shows loading, and a per-product error, without the ask button until loaded", () => {
    const markup = renderCompare([{ id: "nf-010" }, { id: "nf-999", error: "No product with id nf-999." }], opts).value;
    expect(markup).toContain('aria-busy="true"');
    expect(markup).toContain("No product with id nf-999.");
    expect(markup).not.toContain('id="ask-about"');
  });

  it("falls back to day ranges, or the search result's delivery date", () => {
    expect(fastestDelivery({ id: "nf-010", product: byId("nf-010") }, "GB")).toBe("1 day (Next day)");
    expect(fastestDelivery({ id: "nf-017", product: byId("nf-017") }, "US")).toBe("Doesn't ship to United States");
    const summary = {
      ...mockSearch(catalog).results[0],
      delivery: { service: "Standard", estimated_arrival: { earliest: "2026-12-09", latest: "2026-12-10" } },
    };
    expect(fastestDelivery({ id: "nf-001", summary } as never, "GB")).toBe("Wed 9 Dec – Thu 10 Dec (Standard)");
  });

  it("labels attributes and writes the ask message", () => {
    expect(attributeLabel("waterproof_rating_mm")).toBe("Waterproof rating (mm)");
    expect(attributeLabel("weight_g_pair")).toBe("Weight per pair (g)");
    expect(attributeLabel("berth")).toBe("Berth");
    const items = [
      { id: "nf-010", product: byId("nf-010") },
      { id: "nf-011", product: byId("nf-011") },
    ];
    expect(compareMessage(items, "tent")).toBe(
      'Compare Bothy 2 Tent (nf-010) and Bothy 3 Tent (nf-011). Which suits me best, and why? I searched for "tent".',
    );
  });
});

describe("product card additions", () => {
  const server = createMockServer(catalog, () => NOW);
  const boot = byId("nf-005");
  const options = (
    server.call("get_shipping_options", { sku: "NF-005-UK9", ship_to_country: "GB" }) as {
      options: ShippingOption[];
    }
  ).options;

  it("shows arrival dates and the next cut-off from get_shipping_options", () => {
    const markup = renderShipping(boot, "GB", {
      sku: "NF-005-UK9",
      shippingBySku: { "NF-005-UK9|GB": options },
      now: NOW,
    }).value;
    expect(markup).toContain("Order within 4 h for Tue 8 Dec with Next day");
    expect(markup).toContain("Arrives Tue 8 Dec");
    expect(markup).toContain("Arrives Wed 9 Dec – Fri 11 Dec");
  });

  it("falls back to day ranges when the tool gave no dates", () => {
    const markup = renderShipping(boot, "GB").value;
    expect(markup).not.toContain("Order within");
    expect(markup).toContain("1 day");
  });

  it("offers Find my size only for products with fit data, and Add to basket only with tools", () => {
    const state = { sku: "NF-005-UK9", country: "GB", quantity: 1, canCallTools: true };
    expect(renderProductCard(boot, state).value).toContain('id="find-size"');
    expect(renderProductCard(byId("nf-010"), { ...state, sku: "NF-010-STD" }).value).not.toContain('id="find-size"');
    expect(renderProductCard(boot, state).value).toContain('id="add-to-basket"');
    expect(renderProductCard(boot, { ...state, canCallTools: false }).value).not.toContain('id="add-to-basket"');
  });

  it("shows a recommendation with its reason and a button to choose it", () => {
    const result = toToolResult(mockRecommendSize(catalog, { product_id: "nf-005", usual_uk_size: "9" }));
    const markup = renderSizeResult(result, boot).value;
    expect(markup).toContain("<strong>UK 10</strong>");
    expect(markup).toContain("Runs about half a size small");
    expect(markup).toContain('data-sku="NF-005-UK10"');
  });

  it("asks for the one measurement needed", () => {
    const result = toToolResult(mockRecommendSize(catalog, { product_id: "nf-009", usual_uk_size: "10" }));
    const markup = renderSizeResult(result, byId("nf-009")).value;
    expect(markup).toContain("To recommend a size I need your back length.");
    expect(markup).toContain('name="torso_cm"');
    expect(markup).toContain('id="send-measurements"');
  });

  it("shows a size tool error", () => {
    const result = toToolResult(mockRecommendSize(catalog, { product_id: "nf-999" }));
    expect(renderSizeResult(result, boot).value).toContain('role="alert"');
  });
});

describe("basket view", () => {
  const server = createMockServer(catalog, () => NOW);
  const kit = server.baskets.seed({
    ship_to_country: "GB",
    lines: [
      { sku: "NF-010-STD", quantity: 1 },
      { sku: "NF-012-REG", quantity: 2 },
      { sku: "NF-017-STD", quantity: 2 },
    ],
  }).basket;
  const state = { canCallTools: true, canOpenLinks: true };

  it("groups lines by kit role with editable quantities and exact prices", () => {
    expect(groupByRole(kit.lines).map((g) => g.role)).toEqual(["shelter", "sleep", "fuel"]);
    const markup = renderBasket(kit, state).value;
    expect(markup).toContain(">Shelter</h2>");
    expect(markup).toContain('id="qty-NF-012-REG"');
    expect(markup).toContain("360.00 GBP");
    expect(markup).toContain(kit.total.amount);
    expect(markup).toContain("Go to checkout");
    expect(markup).toContain("no order and takes no payment");
  });

  it("reports under budget with the exact amount to spare", () => {
    const budget = { amount: "800.00", currency: "GBP" as const };
    expect(budgetStatus(kit, budget).kind).toBe("under");
    const markup = renderBasket(kit, { ...state, budget, budgetInput: "800" }).value;
    expect(markup).toContain(`Within budget: <span data-price>${kit.total.amount} GBP</span>`);
  });

  it("reports over budget, names the dearest role and lists cheaper swaps", () => {
    const budget = { amount: "600.00", currency: "GBP" as const };
    const status = budgetStatus(kit, budget);
    expect(status.kind).toBe("over");
    const role = dearestRole(kit.lines);
    expect(role?.role).toBe("sleep");
    const replaces = role && dearestLine(role);
    expect(replaces?.sku).toBe("NF-012-REG");
    const markup = renderBasket(kit, {
      ...state,
      budget,
      alternatives: {
        role: "sleep",
        replaces: replaces as Basket["lines"][number],
        status: "done",
        items: [
          {
            product_id: "nf-013",
            title: "Hearth Synthetic Sleeping Bag",
            sku: "NF-013-REG",
            variant_title: "Regular",
            price: { amount: "70.00", currency: "GBP" },
          },
        ],
      },
    }).value;
    expect(markup).toContain("Over budget by <span data-price>70.95 GBP</span>");
    expect(markup).toContain("Sleep costs the most.");
    expect(markup).toContain('data-swap="NF-013-REG" data-replaces="NF-012-REG"');
  });

  it("flags an unreadable budget", () => {
    expect(renderBasket(kit, { ...state, budgetInput: "lots", budgetInvalid: true }).value).toContain(
      'aria-invalid="true"',
    );
  });

  it("shows warnings inline and at the top", () => {
    const warned = server.baskets.seed({
      ship_to_country: "GB",
      arrive_by: "2026-12-07",
      lines: [
        { sku: "NF-010-STD", quantity: 3 },
        { sku: "NF-020-STD", quantity: 1 },
      ],
    }).basket;
    const markup = renderBasket(warned, state).value;
    expect(warned.warnings.map((w) => w.code).sort()).toEqual([
      "INSUFFICIENT_STOCK",
      "MISSES_ARRIVE_BY",
      "OUT_OF_STOCK",
    ]);
    expect(markup).toContain('aria-label="Basket warnings"');
    expect(markup).toContain("Only 2 of Bothy 2 Tent left");
    expect(markup).toContain("Needed by Mon 7 Dec");
  });

  it("explains an expired basket", () => {
    const markup = renderBasketError({ error: { code: "BASKET_EXPIRED", message: "x" } }).value;
    expect(markup).toContain("This basket has expired");
    expect(markup).toContain('role="alert"');
  });

  it("is read-only without tool access", () => {
    const markup = renderBasket(kit, { canCallTools: false, canOpenLinks: false }).value;
    expect(markup).not.toContain("data-qty");
    expect(markup).not.toContain("Go to checkout");
  });
});
