// Mock tool outputs built from the fixture, shaped exactly like the frozen
// output schemas. Used only by the preview page and tests. This is NOT the
// server's logic (spec 02 owns search ranking and availability rules); it is
// just enough to feed the UI realistic structuredContent.
import type {
  Catalog,
  CheckAvailabilityInput,
  CheckAvailabilityOutput,
  Currency,
  GetProductOutput,
  ProductSummary,
  SearchProductsOutput,
  ToolError,
} from "@agent-ready/contracts";

function toolError(code: ToolError["error"]["code"], message: string): ToolError {
  return { error: { code, message } };
}

/** Every product as a summary, in fixture order, priced in `currency`. */
export function mockSearch(catalog: Catalog, opts: { currency?: Currency; limit?: number } = {}): SearchProductsOutput {
  const currency = opts.currency ?? "GBP";
  const limit = Math.min(opts.limit ?? 20, 20);
  const summaries: ProductSummary[] = catalog.items.map((item, index) => {
    const prices = item.variants.flatMap((v) => v.prices.filter((p) => p.currency === currency));
    const lowest = prices.reduce((min, p) => (Number(p.amount) < Number(min.amount) ? p : min));
    return {
      id: item.id,
      title: item.title,
      brand: item.brand,
      category: item.category,
      url: item.url,
      image_url: item.image_url,
      image_alt: item.image_alt,
      price_from: lowest,
      in_stock: item.variants.some((v) => v.stock > 0),
      // Placeholder ranking: fixture order. Real scoring is spec 02's.
      score: catalog.items.length - index,
    };
  });
  return { results: summaries.slice(0, limit), total_matches: summaries.length };
}

export function mockGetProduct(catalog: Catalog, id: string): GetProductOutput | ToolError {
  const product = catalog.items.find((item) => item.id === id);
  return product ? { product } : toolError("NOT_FOUND", `No product with id ${id}.`);
}

export function mockCheckAvailability(
  catalog: Catalog,
  input: CheckAvailabilityInput,
): CheckAvailabilityOutput | ToolError {
  const product = catalog.items.find((item) => item.variants.some((v) => v.sku === input.sku));
  const variant = product?.variants.find((v) => v.sku === input.sku);
  if (!product || !variant) return toolError("NOT_FOUND", `No SKU ${input.sku}.`);
  if (!product.shipping.some((s) => s.country === input.ship_to_country)) {
    return toolError("UNSUPPORTED_COUNTRY", `${product.title} does not ship to ${input.ship_to_country}.`);
  }
  const currency = catalog.store.markets.find((m) => m.country === input.ship_to_country)?.currency ?? "GBP";
  const unitPrice = variant.prices.find((p) => p.currency === currency) ?? variant.prices[0];
  if (!unitPrice) return toolError("INTERNAL", `SKU ${input.sku} has no price.`);
  const reason: CheckAvailabilityOutput["reason"] =
    variant.stock === 0 ? "OUT_OF_STOCK" : variant.stock < input.quantity ? "INSUFFICIENT_STOCK" : "AVAILABLE";
  return {
    sku: variant.sku,
    product_id: product.id,
    ship_to_country: input.ship_to_country,
    quantity_requested: input.quantity,
    quantity_available: variant.stock,
    available: reason === "AVAILABLE",
    reason,
    unit_price: unitPrice,
  };
}

/**
 * Wrap a mock output as a CallToolResult. Success: JSON text plus
 * structuredContent. Error: isError with the ToolError as JSON text and no
 * structuredContent, per the error contract.
 */
export function toToolResult(out: object): {
  isError?: true;
  content: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
} {
  const content = [{ type: "text" as const, text: JSON.stringify(out) }];
  if ("error" in out) return { isError: true, content };
  return { content, structuredContent: out as Record<string, unknown> };
}
