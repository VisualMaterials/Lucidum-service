/**
 * Basket and checkout handoff (phase 2, spec 04). Level 5, "transactional", in the
 * form that works for a UK store today: the assistant builds the basket, the shopper
 * finishes on the store's own checkout page. No payment, no order, no database.
 *
 * Every read rebuilds the basket from the catalogue: prices, stock and shipping are
 * never taken from the handle, so a price change shows on the next call.
 *
 * Shipping rule (a demo rule, stated so it can be checked): the basket ships as one
 * parcel. A service is offered only if every line's product offers it to the
 * country; it costs the highest of those products' prices for it, and arrives when
 * the slowest of them would. The basket shows the cheapest such service, or with
 * `arrive_by`, the cheapest one that arrives in time when there is one.
 */
import { estimateArrival, localDate } from "@agent-ready/catalog-core";
import type {
  AddToBasketInput,
  Arrival,
  Basket,
  BasketIdInput,
  BasketLine,
  BasketOutput,
  Catalog,
  CatalogItem,
  Country,
  CreateBasketInput,
  Currency,
  Dispatch,
  Money,
  StartCheckoutOutput,
  UpdateBasketLineInput,
  Variant,
} from "@agent-ready/contracts";
import {
  BASKET_MAX_LINES,
  BASKET_MAX_QUANTITY,
  BASKET_TTL_MS,
  type BasketSigner,
  type BasketState,
} from "./basket-token.ts";
import { ToolFailure } from "./errors.ts";

export const CHECKOUT_PATH = "/checkout";

/**
 * Dispatch rules for a catalogue without `store.dispatch` (the ACP and Shopify samples):
 * weekdays, 14:00 London cut-off, no holidays. Fictional, like the fixture's.
 */
export const DEFAULT_DISPATCH: Dispatch = {
  timezone: "Europe/London",
  cutoff_local: "14:00",
  dispatch_weekdays: [1, 2, 3, 4, 5],
  holidays: [],
};
export const CHECKOUT_NOTE =
  "Demo store: the checkout page shows the basket only. No order is placed and no payment is taken.";

const pence = (amount: string): number => {
  const [whole = "0", frac = "00"] = amount.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0").slice(0, 2));
};
const money = (p: number, currency: Currency): Money => ({
  amount: `${Math.floor(p / 100)}.${String(p % 100).padStart(2, "0")}`,
  currency,
});

/** The later of two ISO dates (they compare correctly as strings). */
const laterDate = (a: string, b: string): string => (a > b ? a : b);

type Warning = Basket["warnings"][number];

export class BasketTools {
  private readonly bySku = new Map<string, { item: CatalogItem; variant: Variant }>();
  private readonly marketCurrency = new Map<Country, Currency>();

  private readonly catalog: Catalog;
  private readonly signer: BasketSigner;
  private readonly now: () => number;

  constructor(catalog: Catalog, signer: BasketSigner, now: () => number) {
    this.catalog = catalog;
    this.signer = signer;
    this.now = now;
    for (const item of catalog.items)
      for (const variant of item.variants) this.bySku.set(variant.sku, { item, variant });
    for (const m of catalog.store.markets) this.marketCurrency.set(m.country, m.currency);
  }

  private currencyFor(country: Country): Currency {
    const currency = this.marketCurrency.get(country);
    if (!currency) {
      throw new ToolFailure("UNSUPPORTED_COUNTRY", `The store does not sell to ${country}.`, {
        ship_to_country: country,
        supported_countries: [...this.marketCurrency.keys()],
      });
    }
    return currency;
  }

  private today(): string {
    const tz = this.catalog.store.dispatch?.timezone ?? DEFAULT_DISPATCH.timezone;
    return localDate(this.now(), tz);
  }

  private read(basketId: string): BasketState {
    return this.signer.decode(basketId, this.now());
  }

  createBasket(input: CreateBasketInput): BasketOutput {
    this.currencyFor(input.ship_to_country);
    if (input.arrive_by !== undefined) {
      const d = new Date(`${input.arrive_by}T00:00:00Z`);
      if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== input.arrive_by) {
        throw new ToolFailure("INVALID_INPUT", `arrive_by ${input.arrive_by} is not a real calendar date.`);
      }
      if (input.arrive_by < this.today()) {
        throw new ToolFailure("INVALID_INPUT", `arrive_by ${input.arrive_by} is in the past.`, { today: this.today() });
      }
    }
    return {
      basket: this.view({
        ship_to_country: input.ship_to_country,
        ...(input.arrive_by ? { arrive_by: input.arrive_by } : {}),
        created_at: this.now(),
        lines: [],
      }),
    };
  }

  addToBasket(input: AddToBasketInput): BasketOutput {
    const state = this.read(input.basket_id);
    const hit = this.bySku.get(input.sku);
    if (!hit) throw new ToolFailure("NOT_FOUND", `No product variant with SKU ${input.sku}.`, { sku: input.sku });
    if (!hit.item.shipping.some((s) => s.country === state.ship_to_country)) {
      throw new ToolFailure(
        "UNSUPPORTED_COUNTRY",
        `${hit.item.title} (${input.sku}) does not ship to ${state.ship_to_country}, this basket's delivery country.`,
        {
          sku: input.sku,
          ship_to_country: state.ship_to_country,
          ships_to: [...new Set(hit.item.shipping.map((s) => s.country))],
        },
      );
    }
    const quantity = input.quantity ?? 1;
    const existing = state.lines.find((l) => l.sku === input.sku);
    if (existing) {
      if (existing.quantity + quantity > BASKET_MAX_QUANTITY) {
        throw new ToolFailure(
          "INVALID_INPUT",
          `A basket line holds at most ${BASKET_MAX_QUANTITY}. ${input.sku} already has ${existing.quantity}.`,
          { sku: input.sku, quantity_in_basket: existing.quantity, max_quantity: BASKET_MAX_QUANTITY },
        );
      }
      existing.quantity += quantity;
    } else {
      if (state.lines.length >= BASKET_MAX_LINES) {
        throw new ToolFailure("INVALID_INPUT", `A basket holds at most ${BASKET_MAX_LINES} different items.`, {
          max_lines: BASKET_MAX_LINES,
        });
      }
      state.lines.push({ sku: input.sku, quantity });
    }
    return { basket: this.view(state) };
  }

  updateBasketLine(input: UpdateBasketLineInput): BasketOutput {
    const state = this.read(input.basket_id);
    const index = state.lines.findIndex((l) => l.sku === input.sku);
    if (index === -1) {
      throw new ToolFailure("NOT_FOUND", `${input.sku} is not in this basket.`, {
        sku: input.sku,
        skus_in_basket: state.lines.map((l) => l.sku),
      });
    }
    if (input.quantity === 0) state.lines.splice(index, 1);
    else (state.lines[index] as { quantity: number }).quantity = input.quantity;
    return { basket: this.view(state) };
  }

  getBasket(input: BasketIdInput): BasketOutput {
    return { basket: this.view(this.read(input.basket_id)) };
  }

  startCheckout(input: BasketIdInput): StartCheckoutOutput {
    const state = this.read(input.basket_id);
    if (state.lines.length === 0) {
      throw new ToolFailure("INVALID_INPUT", "This basket is empty. Add something with add_to_basket first.");
    }
    const basket = this.view(state);
    // Relative to the store's base URL, so a site under a path (/s/<id>) keeps its prefix.
    const base = this.catalog.store.base_url;
    const url = new URL(CHECKOUT_PATH.slice(1), base.endsWith("/") ? base : `${base}/`);
    url.searchParams.set("basket", basket.basket_id);
    return { checkout_url: url.toString(), basket, note: CHECKOUT_NOTE };
  }

  /** Build the basket shown to the shopper from a verified handle and the live catalogue. */
  private view(state: BasketState): Basket {
    const country = state.ship_to_country;
    const currency = this.currencyFor(country);
    const warnings: Warning[] = [];
    const lines: BasketLine[] = [];
    const items: CatalogItem[] = [];
    let subtotal = 0;
    let shippable = true;
    const kept: BasketState["lines"] = [];

    for (const { sku, quantity } of state.lines) {
      const hit = this.bySku.get(sku);
      const unit = hit?.variant.prices.find((p) => p.currency === currency);
      if (!hit || !unit) {
        // The catalogue no longer sells it (or not in this currency): drop the line and say so.
        warnings.push({
          code: "OUT_OF_STOCK",
          sku,
          message: `${sku} is no longer sold and was removed from the basket.`,
        });
        continue;
      }
      kept.push({ sku, quantity });
      const { item, variant } = hit;
      const stock = variant.stock;
      if (stock === 0) {
        warnings.push({ code: "OUT_OF_STOCK", sku, message: `${item.title} (${variant.title}) is out of stock.` });
      } else if (stock < quantity) {
        warnings.push({
          code: "INSUFFICIENT_STOCK",
          sku,
          message: `Only ${stock} of ${item.title} (${variant.title}) in stock; the basket has ${quantity}.`,
        });
      }
      if (!item.shipping.some((s) => s.country === country)) {
        shippable = false;
        warnings.push({
          code: "UNSUPPORTED_COUNTRY",
          sku,
          message: `${item.title} (${variant.title}) does not ship to ${country}.`,
        });
      }
      const lineTotal = pence(unit.amount) * quantity;
      subtotal += lineTotal;
      items.push(item);
      lines.push({
        sku,
        product_id: item.id,
        title: item.title,
        variant_title: variant.title,
        quantity,
        unit_price: unit,
        line_total: money(lineTotal, currency),
        in_stock: stock >= quantity,
        ...(item.kit_role ? { kit_role: item.kit_role } : {}),
      });
    }

    const shipping =
      shippable && items.length > 0 ? this.chooseShipping(items, country, currency, state.arrive_by) : null;
    if (shipping && state.arrive_by && shipping.estimated_arrival.latest > state.arrive_by) {
      warnings.push({
        code: "MISSES_ARRIVE_BY",
        message: `No delivery option is sure to arrive by ${state.arrive_by}. The cheapest arrives ${shipping.estimated_arrival.earliest} to ${shipping.estimated_arrival.latest}.`,
      });
    }
    const total = subtotal + (shipping ? pence(shipping.price.amount) : 0);

    return {
      basket_id: this.signer.encode({ ...state, lines: kept }),
      ship_to_country: country,
      currency,
      ...(state.arrive_by ? { arrive_by: state.arrive_by } : {}),
      lines,
      subtotal: money(subtotal, currency),
      shipping,
      total: money(total, currency),
      warnings,
      expires_at: new Date(state.created_at + BASKET_TTL_MS).toISOString(),
    };
  }

  private chooseShipping(
    items: CatalogItem[],
    country: Country,
    currency: Currency,
    arriveBy: string | undefined,
  ): Basket["shipping"] {
    const orderInstant = new Date(this.now());
    const dispatch = this.catalog.store.dispatch ?? DEFAULT_DISPATCH;
    const unique = [...new Map(items.map((i) => [i.id, i])).values()];
    const services = new Map<string, { price: number; arrival: Arrival; offeredBy: number }>();
    for (const item of unique) {
      for (const option of item.shipping) {
        if (option.country !== country || option.price.currency !== currency) continue;
        const arrival = estimateArrival(option, orderInstant, dispatch).estimated_arrival;
        const seen = services.get(option.service);
        services.set(option.service, {
          price: Math.max(seen?.price ?? 0, pence(option.price.amount)),
          arrival: seen
            ? {
                earliest: laterDate(seen.arrival.earliest, arrival.earliest),
                latest: laterDate(seen.arrival.latest, arrival.latest),
              }
            : arrival,
          offeredBy: (seen?.offeredBy ?? 0) + 1,
        });
      }
    }
    const candidates = [...services.entries()]
      .filter(([, s]) => s.offeredBy === unique.length)
      .sort(([, a], [, b]) => a.price - b.price || (a.arrival.latest < b.arrival.latest ? -1 : 1));
    const inTime = arriveBy ? candidates.filter(([, s]) => s.arrival.latest <= arriveBy) : candidates;
    const best = inTime[0] ?? candidates[0];
    if (!best) return null;
    const [service, s] = best;
    return { service, price: money(s.price, currency), estimated_arrival: s.arrival };
  }
}
