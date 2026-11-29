import { loadCatalog } from "@agent-ready/catalog-core";
import type { CatalogItem, SearchProductsOutput } from "@agent-ready/contracts";
import { describe, expect, it } from "vitest";
import { html, safeHttpUrl } from "../src/lib/html";
import { mockSearch } from "../src/mock/northfield";
import { renderToolError } from "../src/views/common";
import { renderAvailability, renderProductCard, renderShipping } from "../src/views/product-card";
import { renderProductList } from "../src/views/product-list";

const catalog = loadCatalog();
const product = catalog.items[0] as CatalogItem;

describe("html", () => {
  it("escapes interpolated values", () => {
    expect(html`<p>${'<img src=x onerror="alert(1)">'}</p>`.value).toBe(
      "<p>&lt;img src=x onerror=&quot;alert(1)&quot;&gt;</p>",
    );
  });
  it("only allows http(s) URLs", () => {
    expect(safeHttpUrl("https://northfield.example/p")).toBe("https://northfield.example/p");
    expect(safeHttpUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeHttpUrl("data:text/html,x")).toBeUndefined();
  });
});

describe("product list", () => {
  it("renders each result with exact price, stock and a store link", () => {
    const out = mockSearch(catalog, { currency: "USD", limit: 20 });
    const markup = renderProductList(out).value;
    expect(markup.match(/<li class="result">/g)).toHaveLength(20);
    for (const r of out.results) {
      expect(markup).toContain(`${r.price_from.amount} ${r.price_from.currency}`);
      expect(markup).toContain(`href="${r.url}"`);
    }
    expect(markup).toContain("Out of stock"); // nf-011 and nf-020 have no stock
  });

  it("caps at 20 even if given more", () => {
    const out = mockSearch(catalog, { limit: 20 });
    const oversized: SearchProductsOutput = { results: [...out.results, ...out.results], total_matches: 40 };
    expect(renderProductList(oversized).value.match(/<li class="result">/g)).toHaveLength(20);
  });

  it("has an empty state and escapes product text", () => {
    expect(renderProductList({ results: [], total_matches: 0 }).value).toContain("No products matched");
    const evil = { ...mockSearch(catalog, { limit: 1 }) };
    evil.results = evil.results.map((r) => ({ ...r, title: "<script>x</script>", url: "javascript:alert(1)" }));
    const markup = renderProductList(evil).value;
    expect(markup).not.toContain("<script>");
    expect(markup).not.toContain("javascript:");
  });
});

describe("product card", () => {
  const state = { sku: "NF-001-S", country: "US", quantity: 1, canCallTools: true };

  it("shows variant prices in the selected country's currency, verbatim", () => {
    const markup = renderProductCard(product, state).value;
    expect(markup).toContain("177.99 USD");
    expect(markup).not.toContain("140.00 GBP");
    expect(markup).toContain('value="NF-001-M"');
    expect(markup).toContain("Out of stock");
    expect(markup).toContain(product.returns_policy);
    expect(markup).toContain(`href="${product.url}"`);
  });

  it("shows only the chosen country's shipping options", () => {
    const markup = renderShipping(product, "GB").value;
    for (const s of product.shipping.filter((o) => o.country === "GB")) {
      expect(markup).toContain(`${s.price.amount} ${s.price.currency}`);
    }
    expect(markup).not.toContain("USD");
  });

  it("hides the availability check when the host cannot call tools", () => {
    expect(renderProductCard(product, { ...state, canCallTools: false }).value).not.toContain("availability-form");
  });

  it("describes availability answers and errors", () => {
    const base = {
      sku: "NF-001-S",
      product_id: "nf-001",
      ship_to_country: "GB",
      quantity_requested: 2,
      quantity_available: 4,
      unit_price: { amount: "140.00", currency: "GBP" },
    };
    const ok = (out: object) => renderAvailability({ structuredContent: out }).value;
    expect(ok({ ...base, available: true, reason: "AVAILABLE" })).toContain("140.00 GBP");
    expect(ok({ ...base, quantity_requested: 9, available: false, reason: "INSUFFICIENT_STOCK" })).toContain(
      "Only 4 available",
    );
    expect(ok({ ...base, available: false, reason: "OUT_OF_STOCK" })).toContain("out of stock");
  });

  it("reads tool errors from the text content and escapes them", () => {
    const error = { error: { code: "UNSUPPORTED_COUNTRY", message: "No <b>US</b>" } };
    const markup = renderAvailability({
      isError: true,
      content: [{ type: "text", text: JSON.stringify(error) }],
    }).value;
    expect(markup).toContain("No &lt;b&gt;US&lt;/b&gt;");
    expect(markup).toContain('role="alert"');
  });

  it("falls back to a generic message for unparseable errors", () => {
    expect(renderAvailability({ isError: true, content: [{ type: "text", text: "boom" }] }).value).toContain(
      "The tool returned an error.",
    );
    expect(renderToolError(undefined).value).toContain("The tool returned an error.");
  });
});
