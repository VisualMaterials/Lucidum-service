// TypeScript mirror of the frozen JSON Schemas in /contracts.
// The schemas are the source of truth. test/contracts.test.ts checks that
// fixture data and sample tool outputs typed here also validate against them.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type Country = string; // ISO 3166-1 alpha-2, upper case
export type Currency = "GBP" | "USD" | "EUR";

export interface Money {
  /** Decimal string in major units, two places, e.g. "49.00". */
  amount: string;
  currency: Currency;
}

export interface Variant {
  sku: string;
  title: string;
  options: Record<string, string>;
  prices: Money[];
  stock: number;
}

export interface ShippingOption {
  country: Country;
  service: string;
  price: Money;
  min_days: number;
  max_days: number;
}

export interface CatalogItem {
  id: string;
  title: string;
  brand: string;
  category: string;
  description: string;
  tags: string[];
  attributes: Record<string, string>;
  url: string;
  image_url: string;
  image_alt: string;
  variants: Variant[];
  shipping: ShippingOption[];
  returns_policy: string;
}

export interface Market {
  country: Country;
  currency: Currency;
}

export interface Catalog {
  schema_version: "1";
  store: { name: string; base_url: string; markets: Market[] };
  items: CatalogItem[];
}

export interface ProductSummary {
  id: string;
  title: string;
  brand: string;
  category: string;
  url: string;
  image_url: string;
  image_alt: string;
  price_from: Money;
  in_stock: boolean;
  score: number;
}

// ---- Tool inputs and outputs ----

export interface SearchProductsInput {
  query: string;
  filters?: {
    category?: string;
    max_price?: number;
    currency?: Currency;
    in_stock_only?: boolean;
    ship_to_country?: Country;
  };
  limit?: number;
}
export interface SearchProductsOutput {
  results: ProductSummary[];
  total_matches: number;
}

export interface GetProductInput {
  id: string;
}
export interface GetProductOutput {
  product: CatalogItem;
}

export interface CheckAvailabilityInput {
  sku: string;
  quantity: number;
  ship_to_country: Country;
}
export interface CheckAvailabilityOutput {
  sku: string;
  product_id: string;
  ship_to_country: Country;
  quantity_requested: number;
  quantity_available: number;
  available: boolean;
  reason: "AVAILABLE" | "OUT_OF_STOCK" | "INSUFFICIENT_STOCK";
  unit_price: Money;
}

export interface GetShippingOptionsInput {
  sku: string;
  ship_to_country: Country;
}
export interface GetShippingOptionsOutput {
  sku: string;
  product_id: string;
  ship_to_country: Country;
  options: ShippingOption[];
}

export type ToolErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "UNSUPPORTED_COUNTRY"
  | "RATE_LIMITED"
  | "UNAUTHORIZED"
  | "INTERNAL";

export interface ToolError {
  error: { code: ToolErrorCode; message: string; details?: Record<string, unknown> };
}

const TOOL_ERROR_CODES: readonly ToolErrorCode[] = [
  "INVALID_INPUT",
  "NOT_FOUND",
  "UNSUPPORTED_COUNTRY",
  "RATE_LIMITED",
  "UNAUTHORIZED",
  "INTERNAL",
];

/** Build the content of an `isError: true` tool result (see contracts/README.md). */
export function toolErrorContent(error: ToolError): [{ type: "text"; text: string }] {
  return [{ type: "text", text: JSON.stringify(error) }];
}

/**
 * Read the ToolError from a tool result. Errors travel as JSON in the single
 * text content block, not in structuredContent (see contracts/README.md).
 * Returns undefined if the result is not an error or its text is not a ToolError.
 */
export function parseToolError(result: {
  isError?: boolean | undefined;
  content?: unknown[] | undefined;
}): ToolError | undefined {
  if (!result.isError) return undefined;
  const block = result.content?.[0] as { type?: unknown; text?: unknown } | undefined;
  if (block?.type !== "text" || typeof block.text !== "string") return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(block.text);
  } catch {
    return undefined;
  }
  const error = (parsed as { error?: { code?: unknown; message?: unknown; details?: unknown } } | null)?.error;
  if (!error || typeof error.message !== "string") return undefined;
  if (!TOOL_ERROR_CODES.includes(error.code as ToolErrorCode)) return undefined;
  const details =
    error.details && typeof error.details === "object" && !Array.isArray(error.details)
      ? (error.details as Record<string, unknown>)
      : undefined;
  return { error: { code: error.code as ToolErrorCode, message: error.message, ...(details ? { details } : {}) } };
}

export const TOOL_NAMES = ["search_products", "get_product", "check_availability", "get_shipping_options"] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

export const UI_RESOURCE_URIS = {
  productList: "ui://catalog/product-list",
  productCard: "ui://catalog/product-card",
} as const;

// ---- Raw schemas ----

export interface ToolDefinition {
  name: ToolName;
  title: string;
  description: string;
  annotations: {
    title: string;
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
  _meta?: { ui?: { resourceUri: string } };
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
}

/** Absolute path to the repo's /contracts directory. */
export const CONTRACTS_DIR = join(dirname(fileURLToPath(import.meta.url)), "../../../contracts");

const readJson = (rel: string): unknown => JSON.parse(readFileSync(join(CONTRACTS_DIR, rel), "utf8"));

export function loadToolDefinitions(): ToolDefinition[] {
  return TOOL_NAMES.map((name) => readJson(`tools/${name}.json`) as ToolDefinition);
}

export function loadCatalogSchema(): Record<string, unknown> {
  return readJson("catalog.schema.json") as Record<string, unknown>;
}

export function loadErrorSchema(): Record<string, unknown> {
  return readJson("error.schema.json") as Record<string, unknown>;
}
