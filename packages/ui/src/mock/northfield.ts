// Mock tool outputs built from the fixture, shaped exactly like the frozen
// output schemas. Used only by the preview page and tests. This is NOT the
// server's logic (spec 02 owns search ranking and availability rules); it is
// just enough to feed the UI realistic structuredContent.
import type {
  Arrival,
  Basket,
  BasketLine,
  BasketOutput,
  Catalog,
  CatalogItem,
  CheckAvailabilityInput,
  CheckAvailabilityOutput,
  Country,
  Currency,
  GetProductOutput,
  GetShippingOptionsOutput,
  KitRole,
  Money,
  ProductSummary,
  RecommendSizeInput,
  RecommendSizeOutput,
  SearchProductsOutput,
  ShippingOption,
  StartCheckoutOutput,
  ToolError,
} from "@agent-ready/contracts";

function toolError(code: ToolError["error"]["code"], message: string): ToolError {
  return { error: { code, message } };
}

/**
 * Every product as a summary, in fixture order, priced in `currency`. Only the
 * kit_role and in_stock_only filters are applied, so the basket view's
 * alternatives can be previewed; other filters are spec 02's.
 */
export function mockSearch(
  catalog: Catalog,
  opts: { currency?: Currency; limit?: number; kitRole?: KitRole; inStockOnly?: boolean } = {},
): SearchProductsOutput {
  const currency = opts.currency ?? "GBP";
  const limit = Math.min(opts.limit ?? 20, 20);
  const items = catalog.items.filter(
    (item) =>
      (!opts.kitRole || item.kit_role === opts.kitRole) &&
      (!opts.inStockOnly || item.variants.some((v) => v.stock > 0)),
  );
  const summaries: ProductSummary[] = items.map((item, index) => {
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
      score: items.length - index,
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

// ---- Phase 2 mocks (spec 06 preview only) ----
// Simplified stand-ins for specs 02 to 04 so every view state can be previewed
// before those tools exist. Dates: dispatch on weekdays that are not fixture
// holidays, cut-off 14:00 store time, read in UTC (London is on UTC in winter;
// the real server uses Europe/London properly). None of this is the server's logic.

const DAY = 24 * 60 * 60_000;

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function isDispatchDay(catalog: Catalog, d: Date): boolean {
  const weekday = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
  const dispatch = catalog.store.dispatch;
  const weekdays = dispatch?.dispatch_weekdays ?? [1, 2, 3, 4, 5];
  return weekdays.includes(weekday) && !(dispatch?.holidays ?? []).some((h) => h.date === isoDay(d));
}

function cutoffHour(catalog: Catalog): number {
  return Number((catalog.store.dispatch?.cutoff_local ?? "14:00").slice(0, 2));
}

/** The next dispatch instant (cut-off on a dispatch day) at or after `now`. */
export function mockNextCutoff(catalog: Catalog, now: Date): Date {
  const hour = cutoffHour(catalog);
  let d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour));
  while (!isDispatchDay(catalog, d) || d.getTime() <= now.getTime()) d = new Date(d.getTime() + DAY);
  return d;
}

function addBusinessDays(catalog: Catalog, from: Date, days: number): Date {
  let d = from;
  let left = days;
  while (left > 0) {
    d = new Date(d.getTime() + DAY);
    if (isDispatchDay(catalog, d)) left--;
  }
  return d;
}

export function mockArrival(catalog: Catalog, option: ShippingOption, now: Date): Arrival {
  const dispatch = mockNextCutoff(catalog, now);
  return {
    earliest: isoDay(addBusinessDays(catalog, dispatch, option.min_days)),
    latest: isoDay(addBusinessDays(catalog, dispatch, option.max_days)),
  };
}

function withDates(catalog: Catalog, option: ShippingOption, now: Date): ShippingOption {
  return {
    ...option,
    estimated_arrival: mockArrival(catalog, option, now),
    order_within: mockNextCutoff(catalog, now).toISOString().replace(".000Z", "Z"),
  };
}

export function mockShippingOptions(
  catalog: Catalog,
  input: { sku: string; ship_to_country: Country },
  now: Date,
): GetShippingOptionsOutput | ToolError {
  const product = catalog.items.find((item) => item.variants.some((v) => v.sku === input.sku));
  if (!product) return toolError("NOT_FOUND", `No SKU ${input.sku}.`);
  const options = product.shipping.filter((s) => s.country === input.ship_to_country);
  if (options.length === 0) {
    return toolError("UNSUPPORTED_COUNTRY", `${product.title} does not ship to ${input.ship_to_country}.`);
  }
  return {
    sku: input.sku,
    product_id: product.id,
    ship_to_country: input.ship_to_country,
    options: options.map((o) => withDates(catalog, o, now)),
  };
}

function sizeOf(variant: { options: Record<string, string> }): string | undefined {
  return variant.options.size ?? variant.options.length ?? variant.options.back_length;
}

/** Usual UK size against the chart's uk_size ranges ("8-10", "7"). */
function ukSizeMatches(range: string, usual: string): boolean {
  const n = Number(usual);
  if (Number.isNaN(n)) return range === usual;
  const [lo, hi] = range.split("-").map(Number);
  return lo !== undefined && n >= lo && n <= (hi ?? lo);
}

export function mockRecommendSize(catalog: Catalog, input: RecommendSizeInput): RecommendSizeOutput | ToolError {
  const product = catalog.items.find((item) => item.id === input.product_id);
  if (!product) return toolError("NOT_FOUND", `No product with id ${input.product_id}.`);
  const chart = catalog.store.size_charts?.find((c) => c.id === product.fit?.size_chart);
  if (!product.fit || !chart) {
    return {
      product_id: product.id,
      size_chart: null,
      recommended: null,
      confidence: "low",
      reason: `${product.title} comes in one size, so there is nothing to choose.`,
      needs: [],
    };
  }
  const measurementKeys = [...new Set(chart.rows.flatMap((r) => Object.keys(r.measurements)))];
  let index = -1;
  let basis = "";
  for (const [key, value] of Object.entries(input.measurements ?? {})) {
    index = chart.rows.findIndex((r) => {
      const m = r.measurements[key];
      return m !== undefined && value !== undefined && value >= m.min && value <= m.max;
    });
    if (index >= 0) {
      basis = `your ${key.replace(/_/g, " ")} of ${value}`;
      break;
    }
  }
  if (index < 0 && input.usual_uk_size && chart.rows.some((r) => r.uk_size)) {
    index = chart.rows.findIndex((r) => r.uk_size !== undefined && ukSizeMatches(r.uk_size, input.usual_uk_size ?? ""));
    if (index >= 0) basis = `your usual UK ${input.usual_uk_size}`;
  }
  if (index < 0) {
    return {
      product_id: product.id,
      size_chart: chart.id,
      recommended: null,
      confidence: "low",
      reason: `The ${chart.title} chart goes by ${measurementKeys.map((k) => k.replace(/_/g, " ")).join(" or ")}.`,
      needs: measurementKeys,
    };
  }
  // The fit note that changes the answer: slim footwear runs small, so go up one.
  const goUp = product.fit.fit === "slim" && chart.id === "footwear" && index + 1 < chart.rows.length;
  const row = chart.rows[goUp ? index + 1 : index];
  const variant = product.variants.find((v) => sizeOf(v) === row?.size);
  if (!row || !variant) return toolError("INTERNAL", `No variant for size ${row?.size}.`);
  return {
    product_id: product.id,
    size_chart: chart.id,
    recommended: { sku: variant.sku, size: row.size, in_stock: variant.stock > 0 },
    confidence: goUp ? "medium" : "high",
    reason: `${row.size} from the ${chart.title} chart for ${basis}.${goUp ? ` ${product.fit.note}` : ""}`,
    needs: [],
  };
}

interface MockBasketState {
  ship_to_country: Country;
  arrive_by?: string;
  lines: { sku: string; quantity: number }[];
  expired?: boolean;
}

function money(minor: number, currency: Money["currency"]): Money {
  return { amount: `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, "0")}`, currency };
}

function minor(m: Money): number {
  const [a = "0", b = "0"] = m.amount.split(".");
  return Number(a) * 100 + Number(b);
}

/** In-memory baskets for the preview host. Every write returns a new id, like the real signed handle. */
export class MockBaskets {
  private readonly baskets = new Map<string, MockBasketState>();
  private next = 1;
  private readonly catalog: Catalog;
  private readonly now: () => Date;
  constructor(catalog: Catalog, now: () => Date) {
    this.catalog = catalog;
    this.now = now;
  }

  private save(state: MockBasketState): string {
    const id = `${state.expired ? "expired" : "mock-basket"}-${this.next++}`;
    this.baskets.set(id, state);
    return id;
  }

  private load(id: string): MockBasketState | ToolError {
    const state = this.baskets.get(id);
    if (!state) return toolError("INVALID_INPUT", "That basket_id is not valid.");
    if (state.expired) return toolError("BASKET_EXPIRED", "This basket has expired. Start a new one.");
    return state;
  }

  private product(sku: string): { product: CatalogItem; variant: CatalogItem["variants"][number] } | undefined {
    for (const product of this.catalog.items) {
      const variant = product.variants.find((v) => v.sku === sku);
      if (variant) return { product, variant };
    }
    return undefined;
  }

  view(id: string, state: MockBasketState): Basket {
    const currency = this.catalog.store.markets.find((m) => m.country === state.ship_to_country)?.currency ?? "GBP";
    const warnings: Basket["warnings"] = [];
    const lines: BasketLine[] = [];
    for (const l of state.lines) {
      const found = this.product(l.sku);
      if (!found) continue;
      const { product, variant } = found;
      const unit = variant.prices.find((p) => p.currency === currency) ?? money(0, currency);
      lines.push({
        sku: l.sku,
        product_id: product.id,
        title: product.title,
        variant_title: variant.title,
        quantity: l.quantity,
        unit_price: unit,
        line_total: money(minor(unit) * l.quantity, currency),
        in_stock: variant.stock >= l.quantity && variant.stock > 0,
        ...(product.kit_role ? { kit_role: product.kit_role } : {}),
      });
      if (variant.stock === 0) {
        warnings.push({
          code: "OUT_OF_STOCK",
          sku: l.sku,
          message: `${product.title}, ${variant.title} is out of stock.`,
        });
      } else if (variant.stock < l.quantity) {
        warnings.push({
          code: "INSUFFICIENT_STOCK",
          sku: l.sku,
          message: `Only ${variant.stock} of ${product.title} left; you asked for ${l.quantity}.`,
        });
      }
      if (!product.shipping.some((s) => s.country === state.ship_to_country)) {
        warnings.push({
          code: "UNSUPPORTED_COUNTRY",
          sku: l.sku,
          message: `${product.title} doesn't ship to ${state.ship_to_country}.`,
        });
      }
    }
    // Cheapest service every line's product offers to the country, at the dearest line's price for it.
    const perProduct = lines.map((l) =>
      (this.catalog.items.find((i) => i.id === l.product_id)?.shipping ?? []).filter(
        (s) => s.country === state.ship_to_country && s.price.currency === currency,
      ),
    );
    const services =
      perProduct[0]?.map((s) => s.service).filter((svc) => perProduct.every((p) => p.some((s) => s.service === svc))) ??
      [];
    const candidates = services.map((svc) =>
      perProduct
        .map((p) => p.find((s) => s.service === svc) as ShippingOption)
        .reduce((a, b) => (minor(b.price) > minor(a.price) ? b : a)),
    );
    const cheapest = candidates.reduce<ShippingOption | undefined>(
      (a, b) => (!a || minor(b.price) < minor(a.price) ? b : a),
      undefined,
    );
    const shipping = cheapest
      ? {
          service: cheapest.service,
          price: cheapest.price,
          estimated_arrival: mockArrival(this.catalog, cheapest, this.now()),
        }
      : null;
    if (shipping && state.arrive_by && shipping.estimated_arrival.latest > state.arrive_by) {
      warnings.push({
        code: "MISSES_ARRIVE_BY",
        message: `${shipping.service} may not arrive by ${state.arrive_by}: latest estimate ${shipping.estimated_arrival.latest}.`,
      });
    }
    const subtotal = lines.reduce((sum, l) => sum + minor(l.line_total), 0);
    return {
      basket_id: id,
      ship_to_country: state.ship_to_country,
      currency,
      ...(state.arrive_by ? { arrive_by: state.arrive_by } : {}),
      lines,
      subtotal: money(subtotal, currency),
      shipping,
      total: money(subtotal + (shipping ? minor(shipping.price) : 0), currency),
      warnings,
      expires_at: new Date(this.now().getTime() + DAY).toISOString().replace(/\.\d{3}Z$/, "Z"),
    };
  }

  private write(state: MockBasketState): BasketOutput {
    const id = this.save(state);
    return { basket: this.view(id, state) };
  }

  create(input: { ship_to_country: Country; arrive_by?: string }, opts: { expired?: boolean } = {}): BasketOutput {
    return this.write({ ...input, lines: [], ...(opts.expired ? { expired: true } : {}) });
  }

  /** Seed a basket directly (preview scenarios). */
  seed(state: MockBasketState): BasketOutput {
    return this.write(state);
  }

  get(input: { basket_id: string }): BasketOutput | ToolError {
    const state = this.load(input.basket_id);
    return "error" in state ? state : { basket: this.view(input.basket_id, state) };
  }

  add(input: { basket_id: string; sku: string; quantity?: number }): BasketOutput | ToolError {
    const state = this.load(input.basket_id);
    if ("error" in state) return state;
    if (!this.product(input.sku)) return toolError("NOT_FOUND", `No SKU ${input.sku}.`);
    const quantity = input.quantity ?? 1;
    const existing = state.lines.find((l) => l.sku === input.sku);
    const lines = existing
      ? state.lines.map((l) => (l.sku === input.sku ? { ...l, quantity: Math.min(10, l.quantity + quantity) } : l))
      : [...state.lines, { sku: input.sku, quantity }];
    return this.write({ ...state, lines });
  }

  update(input: { basket_id: string; sku: string; quantity: number }): BasketOutput | ToolError {
    const state = this.load(input.basket_id);
    if ("error" in state) return state;
    if (!state.lines.some((l) => l.sku === input.sku))
      return toolError("NOT_FOUND", `${input.sku} is not in the basket.`);
    const lines = state.lines
      .map((l) => (l.sku === input.sku ? { ...l, quantity: input.quantity } : l))
      .filter((l) => l.quantity > 0);
    return this.write({ ...state, lines });
  }

  checkout(input: { basket_id: string }, baseUrl: string): StartCheckoutOutput | ToolError {
    const out = this.get(input);
    if ("error" in out) return out;
    return {
      checkout_url: `${baseUrl}/checkout?basket=${encodeURIComponent(input.basket_id)}`,
      basket: out.basket,
      note: "Demo store: no order is placed and no payment is taken.",
    };
  }
}

/**
 * Answers every tool a view can call, from the fixture. Used by the preview
 * host and the bridge tests. Unknown tools return NOT_FOUND.
 */
export function createMockServer(catalog: Catalog, now: () => Date = () => new Date()) {
  const baskets = new MockBaskets(catalog, now);
  return {
    baskets,
    call(name: string, args: Record<string, unknown>): object {
      switch (name) {
        case "search_products": {
          const filters = (args.filters ?? {}) as { currency?: Currency; kit_role?: KitRole; in_stock_only?: boolean };
          return mockSearch(catalog, {
            ...(filters.currency ? { currency: filters.currency } : {}),
            ...(filters.kit_role ? { kitRole: filters.kit_role } : {}),
            ...(filters.in_stock_only ? { inStockOnly: true } : {}),
            limit: typeof args.limit === "number" ? args.limit : 10,
          });
        }
        case "get_product":
          return mockGetProduct(catalog, String(args.id));
        case "check_availability":
          return mockCheckAvailability(catalog, args as unknown as CheckAvailabilityInput);
        case "get_shipping_options":
          return mockShippingOptions(catalog, args as { sku: string; ship_to_country: Country }, now());
        case "recommend_size":
          return mockRecommendSize(catalog, args as unknown as RecommendSizeInput);
        case "create_basket":
          return baskets.create(args as { ship_to_country: Country; arrive_by?: string });
        case "get_basket":
          return baskets.get(args as { basket_id: string });
        case "add_to_basket":
          return baskets.add(args as { basket_id: string; sku: string; quantity?: number });
        case "update_basket_line":
          return baskets.update(args as { basket_id: string; sku: string; quantity: number });
        case "start_checkout":
          return baskets.checkout(args as { basket_id: string }, catalog.store.base_url);
        default:
          return toolError("NOT_FOUND", `Preview host has no tool ${name}.`);
      }
    },
  };
}
export type MockServer = ReturnType<typeof createMockServer>;
