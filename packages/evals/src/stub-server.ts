// STUB of spec 02's four tools over a catalogue, so the evals can be built and
// tested before the real server lands. It follows the frozen schemas in
// /contracts and the decisions in contracts/README.md. It is not the server
// under test: replace it at the swap point in server.ts.
//
// Stub ranking (deliberately simple, not spec 02's scoring function):
//   score = sum over query tokens of
//     3 if the token is in the title, 2 if in a tag or the category,
//     1 if in the brand, description or an attribute value.
//   Products scoring 0 are not returned. Ties break by product id.
import type {
  Catalog,
  CatalogItem,
  CheckAvailabilityOutput,
  Currency,
  GetProductOutput,
  GetShippingOptionsOutput,
  Money,
  ProductSummary,
  SearchProductsInput,
  SearchProductsOutput,
  ToolDefinition,
  ToolError,
  ToolErrorCode,
  Variant,
} from "@agent-ready/contracts";
import { loadToolDefinitions } from "@agent-ready/contracts";
import { Ajv2020, type ValidateFunction } from "ajv/dist/2020.js";
import type { CatalogServer, ToolCallResult } from "./server.ts";

const STOPWORDS = new Set(
  "a an and any are can do for have i in is it me my of on or please some the to want with you your".split(" "),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter((t) => (t.length > 1 || /\d/.test(t)) && !STOPWORDS.has(t));
}

// Errors carry the ToolError both as a JSON text block and as structuredContent
// (the frozen contract). Readers use parseToolError, so they work with either.
const fail = (code: ToolErrorCode, message: string): ToolCallResult => {
  const body: ToolError = { error: { code, message } };
  return { content: [{ type: "text", text: JSON.stringify(body) }], structuredContent: body, isError: true };
};
const ok = (structuredContent: unknown): ToolCallResult => ({
  content: [{ type: "text", text: JSON.stringify(structuredContent) }],
  structuredContent,
  isError: false,
});

function priceIn(variant: Variant, currency: Currency): Money | undefined {
  return variant.prices.find((p) => p.currency === currency);
}

export function createStubServer(catalog: Catalog): CatalogServer {
  const tools = loadToolDefinitions();
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  const validators = new Map<string, ValidateFunction>(tools.map((t) => [t.name, ajv.compile(t.inputSchema)]));
  const byId = new Map(catalog.items.map((i) => [i.id, i]));
  const bySku = new Map<string, { item: CatalogItem; variant: Variant }>();
  for (const item of catalog.items) for (const variant of item.variants) bySku.set(variant.sku, { item, variant });

  const marketCurrency = (country: string | undefined): Currency =>
    catalog.store.markets.find((m) => m.country === country)?.currency ?? "GBP";

  function score(item: CatalogItem, tokens: string[]): number {
    const title = new Set(tokenize(item.title));
    const tagsAndCategory = new Set(tokenize([...item.tags, item.category].join(" ")));
    const other = new Set(tokenize([item.brand, item.description, ...Object.values(item.attributes)].join(" ")));
    let s = 0;
    for (const t of tokens) {
      if (title.has(t)) s += 3;
      if (tagsAndCategory.has(t)) s += 2;
      if (other.has(t)) s += 1;
    }
    return s;
  }

  function search(input: SearchProductsInput): ToolCallResult {
    const f = input.filters ?? {};
    const currency = f.currency ?? marketCurrency(f.ship_to_country);
    const tokens = tokenize(input.query);
    const matches: ProductSummary[] = [];
    for (const item of catalog.items) {
      if (f.category && item.category !== f.category) continue;
      if (f.ship_to_country && !item.shipping.some((s) => s.country === f.ship_to_country)) continue;
      const inStock = item.variants.some((v) => v.stock > 0);
      if (f.in_stock_only && !inStock) continue;
      const prices = item.variants.map((v) => priceIn(v, currency)).filter((p): p is Money => p !== undefined);
      const cheapest = prices.sort((a, b) => Number(a.amount) - Number(b.amount))[0];
      if (!cheapest) continue;
      if (f.max_price !== undefined && Number(cheapest.amount) > f.max_price) continue;
      const s = score(item, tokens);
      if (s === 0) continue;
      matches.push({
        id: item.id,
        title: item.title,
        brand: item.brand,
        category: item.category,
        url: item.url,
        image_url: item.image_url,
        image_alt: item.image_alt,
        price_from: cheapest,
        in_stock: inStock,
        score: s,
      });
    }
    matches.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    const out: SearchProductsOutput = { results: matches.slice(0, input.limit ?? 10), total_matches: matches.length };
    return ok(out);
  }

  function lookupSku(sku: string, country: string) {
    const hit = bySku.get(sku);
    if (!hit) return { error: fail("NOT_FOUND", `No product variant with SKU ${sku}.`) };
    const options = hit.item.shipping.filter((s) => s.country === country);
    if (options.length === 0) {
      return { error: fail("UNSUPPORTED_COUNTRY", `${hit.item.title} cannot be shipped to ${country}.`) };
    }
    return { ...hit, options };
  }

  async function callTool(name: string, args: unknown): Promise<ToolCallResult> {
    const validate = validators.get(name);
    if (!validate) return fail("INVALID_INPUT", `Unknown tool ${name}.`);
    if (!validate(args)) {
      const detail = (validate.errors ?? []).map((e) => `${e.instancePath || "input"} ${e.message}`).join("; ");
      return fail("INVALID_INPUT", `Invalid input for ${name}: ${detail}.`);
    }
    switch (name) {
      case "search_products":
        return search(args as SearchProductsInput);
      case "get_product": {
        const item = byId.get((args as { id: string }).id);
        if (!item) return fail("NOT_FOUND", `No product with id ${(args as { id: string }).id}.`);
        return ok({ product: item } satisfies GetProductOutput);
      }
      case "check_availability": {
        const a = args as { sku: string; quantity: number; ship_to_country: string };
        const hit = lookupSku(a.sku, a.ship_to_country);
        if ("error" in hit) return hit.error as ToolCallResult;
        const unit = priceIn(hit.variant, marketCurrency(a.ship_to_country));
        if (!unit) return fail("INTERNAL", `No price for ${a.sku} in the market currency.`);
        const available = hit.variant.stock >= a.quantity;
        const out: CheckAvailabilityOutput = {
          sku: a.sku,
          product_id: hit.item.id,
          ship_to_country: a.ship_to_country,
          quantity_requested: a.quantity,
          quantity_available: hit.variant.stock,
          available,
          reason: available ? "AVAILABLE" : hit.variant.stock === 0 ? "OUT_OF_STOCK" : "INSUFFICIENT_STOCK",
          unit_price: unit,
        };
        return ok(out);
      }
      case "get_shipping_options": {
        const a = args as { sku: string; ship_to_country: string };
        const hit = lookupSku(a.sku, a.ship_to_country);
        if ("error" in hit) return hit.error as ToolCallResult;
        const out: GetShippingOptionsOutput = {
          sku: a.sku,
          product_id: hit.item.id,
          ship_to_country: a.ship_to_country,
          options: hit.options,
        };
        return ok(out);
      }
      default:
        return fail("INVALID_INPUT", `Unknown tool ${name}.`);
    }
  }

  return { listTools: (): ToolDefinition[] => tools, callTool };
}
