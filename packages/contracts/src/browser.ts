// Browser-safe part of @agent-ready/contracts: types, constants and pure helpers.
// No Node built-ins, so the UI bundle can import it as "@agent-ready/contracts/browser".
// The main entry re-exports all of this and adds the schema loaders, which read files.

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
  /** Phase 2: set by get_shipping_options once delivery dates are computed (spec 02). */
  estimated_arrival?: Arrival;
  /** Phase 2: the next dispatch cut-off, ISO 8601 date-time with offset. */
  order_within?: string;
}

/** ISO 8601 calendar date, e.g. "2026-12-11". */
export type IsoDate = string;

export interface Arrival {
  earliest: IsoDate;
  latest: IsoDate;
}

export const KIT_ROLES = [
  "shelter",
  "sleep",
  "cooking",
  "fuel",
  "light",
  "hydration",
  "carry",
  "shell",
  "midlayer",
  "insulation",
  "footwear",
  "socks",
  "headwear",
  "gloves",
  "poles",
] as const;
export type KitRole = (typeof KIT_ROLES)[number];

export interface Fit {
  /** Id of a chart in store.size_charts. */
  size_chart: string;
  fit: "slim" | "regular" | "relaxed";
  note: string;
}

export interface Compatibility {
  /** Tokens such as "gas:screw-thread". An item that requires a token works with any item that provides it. */
  provides: string[];
  requires: string[];
}

export interface SizeChartRow {
  /** Matches a variant's size, length or back_length option. */
  size: string;
  uk_size?: string;
  measurements: Record<string, { min: number; max: number }>;
}

export interface SizeChart {
  id: string;
  title: string;
  rows: SizeChartRow[];
}

export interface Dispatch {
  timezone: string;
  /** "HH:MM" local time. Orders before it on a dispatch day ship that day. */
  cutoff_local: string;
  /** ISO weekdays, 1 = Monday. */
  dispatch_weekdays: number[];
  holidays: { date: IsoDate; name: string }[];
  holidays_source?: string;
  note?: string;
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
  kit_role?: KitRole;
  fit?: Fit;
  compatibility?: Compatibility;
}

export interface Market {
  country: Country;
  currency: Currency;
}

export interface Catalog {
  schema_version: "1";
  store: {
    name: string;
    base_url: string;
    markets: Market[];
    dispatch?: Dispatch;
    size_charts?: SizeChart[];
  };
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
  /** Phase 2: with an arrive_by filter, the fastest option that meets it. */
  delivery?: { service: string; estimated_arrival: Arrival };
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
    /** Phase 2 (spec 02): accepted by the schema now, applied once spec 02 lands. */
    arrive_by?: IsoDate;
    compatible_with?: string;
    kit_role?: KitRole;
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
  /** Testing only; ignored unless the server's fixed clock is on (spec 02). */
  order_date?: string;
}
export interface GetShippingOptionsOutput {
  sku: string;
  product_id: string;
  ship_to_country: Country;
  options: ShippingOption[];
}

// ---- Phase 2 tool inputs and outputs (planned; see PLANNED_TOOL_NAMES) ----

export interface RecommendSizeInput {
  product_id: string;
  usual_uk_size?: string;
  measurements?: Partial<
    Record<"chest_cm" | "foot_length_mm" | "height_cm" | "hand_circumference_cm" | "torso_cm" | "uk_shoe_size", number>
  >;
}
export interface RecommendSizeOutput {
  product_id: string;
  size_chart: string | null;
  recommended: { sku: string; size: string; in_stock: boolean } | null;
  confidence: "high" | "medium" | "low";
  reason: string;
  /** Measurements still needed, by name. Empty when none. */
  needs: string[];
}

export interface BasketLine {
  sku: string;
  product_id: string;
  title: string;
  variant_title: string;
  quantity: number;
  unit_price: Money;
  line_total: Money;
  in_stock: boolean;
  kit_role?: KitRole;
}

export interface Basket {
  /** Opaque handle. Every change returns a new one; pass the latest. */
  basket_id: string;
  ship_to_country: Country;
  currency: Currency;
  arrive_by?: IsoDate;
  lines: BasketLine[];
  subtotal: Money;
  shipping: { service: string; price: Money; estimated_arrival: Arrival } | null;
  total: Money;
  warnings: {
    code: "OUT_OF_STOCK" | "INSUFFICIENT_STOCK" | "UNSUPPORTED_COUNTRY" | "MISSES_ARRIVE_BY";
    sku?: string;
    message: string;
  }[];
  expires_at: string;
}

export interface CreateBasketInput {
  ship_to_country: Country;
  arrive_by?: IsoDate;
}
export interface AddToBasketInput {
  basket_id: string;
  sku: string;
  quantity?: number;
}
export interface UpdateBasketLineInput {
  basket_id: string;
  sku: string;
  /** 0 removes the line. */
  quantity: number;
}
export interface BasketIdInput {
  basket_id: string;
}
export interface BasketOutput {
  basket: Basket;
}
export interface StartCheckoutOutput {
  checkout_url: string;
  basket: Basket;
  note: string;
}

export interface OrderLine {
  sku: string;
  product_id: string;
  title: string;
  variant_title: string;
  quantity: number;
  unit_price: Money;
}
export interface Order {
  order_id: string;
  placed_on: IsoDate;
  delivered_on: IsoDate | null;
  status: "placed" | "dispatched" | "delivered";
  ship_to_country: Country;
  lines: OrderLine[];
  shipping: { service: string; price: Money };
  total: Money;
}
export interface SavedSize {
  size_chart: string;
  size: string;
}
export interface GetMyOrdersInput {
  limit?: number;
}
export interface GetMyOrdersOutput {
  orders: Order[];
}
export interface GetMySizesOutput {
  saved_sizes: SavedSize[];
}
export interface RequestExchangeInput {
  order_id: string;
  sku: string;
  new_sku: string;
  reason: "too_small" | "too_big" | "not_as_expected" | "other";
  note?: string;
}
export interface RequestExchangeOutput {
  accepted: boolean;
  reference: string | null;
  order_id: string;
  sku: string;
  new_sku: string;
  reason_code: "ACCEPTED" | "NOT_IN_ORDER" | "OUTSIDE_RETURNS_WINDOW" | "NEW_SKU_OUT_OF_STOCK" | "DIFFERENT_PRODUCT";
  message: string;
}

/** Fictional shoppers for the demo sign-in (contracts/demo-accounts.schema.json). */
export interface DemoAccount {
  id: string;
  display_name: string;
  email: string;
  saved_sizes: SavedSize[];
  orders: Order[];
}
export interface DemoAccounts {
  schema_version: "1";
  note: string;
  accounts: DemoAccount[];
}

export type ToolErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "UNSUPPORTED_COUNTRY"
  | "RATE_LIMITED"
  | "UNAUTHORIZED"
  | "AUTH_REQUIRED"
  | "BASKET_EXPIRED"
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
  "AUTH_REQUIRED",
  "BASKET_EXPIRED",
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

/** Tools the server implements today: the catalogue tools, recommend_size (spec 03), the basket tools (spec 04) and the account tools (spec 05). */
export const TOOL_NAMES = [
  "search_products",
  "get_product",
  "check_availability",
  "get_shipping_options",
  // Phase 2, spec 03.
  "recommend_size",
  // Phase 2, spec 04.
  "create_basket",
  "add_to_basket",
  "update_basket_line",
  "get_basket",
  "start_checkout",
  // Phase 2, spec 05: need sign-in (ACCOUNT_TOOL_NAMES).
  "get_my_orders",
  "get_my_sizes",
  "request_exchange",
] as const;
/** The four read-only catalogue tools of phase 1. */
export const CATALOG_TOOL_NAMES = TOOL_NAMES.slice(0, 4) as readonly ToolName[];
/** The basket tools (spec 04). They write to the basket handle only; nothing takes payment. */
export const BASKET_TOOL_NAMES: readonly ToolName[] = [
  "create_basket",
  "add_to_basket",
  "update_basket_line",
  "get_basket",
  "start_checkout",
];
export type ToolName = (typeof TOOL_NAMES)[number];

/**
 * Tools that act on the signed-in shopper's demo account (spec 05). They need a bearer
 * token; the server only lists and serves them when sign-in is configured.
 */
export const ACCOUNT_TOOL_NAMES = [
  "get_my_orders",
  "get_my_sizes",
  "request_exchange",
] as const satisfies readonly ToolName[];
export type AccountToolName = (typeof ACCOUNT_TOOL_NAMES)[number];

/** True for tools that need sign-in. */
export const isAccountTool = (name: string): name is AccountToolName =>
  (ACCOUNT_TOOL_NAMES as readonly string[]).includes(name);

/**
 * Phase 2 tools whose contracts are agreed (spec 01) but which no server registers yet.
 * Specs 03 to 05 move each one into TOOL_NAMES when they implement it.
 */
export const PLANNED_TOOL_NAMES = [] as const;
export type PlannedToolName = (typeof PLANNED_TOOL_NAMES)[number];

export const UI_RESOURCE_URIS = {
  productList: "ui://catalog/product-list",
  productCard: "ui://catalog/product-card",
} as const;

// ---- Raw schemas ----

export interface ToolDefinition<N extends string = ToolName> {
  name: N;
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
