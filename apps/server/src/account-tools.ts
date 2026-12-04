import { createHash } from "node:crypto";
import type {
  Catalog,
  CatalogItem,
  DemoAccount,
  DemoAccounts,
  GetMyOrdersInput,
  GetMyOrdersOutput,
  GetMySizesOutput,
  RequestExchangeInput,
  RequestExchangeOutput,
  Variant,
} from "@agent-ready/contracts";
import { ToolFailure } from "./errors.ts";

/** Used when a product's returns policy states no "within N days". Matches the Northfield fixture. */
export const DEFAULT_RETURNS_DAYS = 30;
export const DEFAULT_ORDERS_LIMIT = 10;
/** Dates in orders and returns windows are the shop's local calendar dates. */
export const STORE_TIMEZONE = "Europe/London";

const DAY_MS = 86_400_000;

/** The shop's calendar date for an instant, as YYYY-MM-DD. */
export function localDate(ms: number, timeZone = STORE_TIMEZONE): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
}

const addDays = (isoDate: string, days: number): string =>
  new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** "within 30 days of delivery" in the product's returns policy, or the default. */
export function returnsWindowDays(item: CatalogItem): number {
  const m = /within\s+(\d{1,3})\s+days/i.exec(item.returns_policy ?? "");
  return m?.[1] ? Number(m[1]) : DEFAULT_RETURNS_DAYS;
}

/**
 * Fallback when recommend_size has no advice: the neighbouring in-stock variant in the
 * product's own size order (variants are listed smallest first in the fixture). Returns
 * undefined when the reason is not about fit or there is no in-stock neighbour.
 */
export function suggestFitSwap(
  item: CatalogItem,
  sku: string,
  reason: RequestExchangeInput["reason"],
): Variant | undefined {
  if (reason !== "too_small" && reason !== "too_big") return undefined;
  const i = item.variants.findIndex((v) => v.sku === sku);
  if (i < 0) return undefined;
  const step = reason === "too_small" ? 1 : -1;
  for (let j = i + step; j >= 0 && j < item.variants.length; j += step) {
    const v = item.variants[j];
    if (v && v.stock > 0) return v;
  }
  return undefined;
}

/** Spec 03's recommend_size, narrowed to what an exchange needs. */
export type SizeAdvisor = (productId: string, usualUkSize: string) => { sku: string; size: string } | null;

/**
 * The three account tools (spec 05) over the fictional demo accounts. Every method takes
 * the verified token subject; callers never pass an account id. Nothing is written:
 * request_exchange checks the request and returns a simulated reference.
 */
export class AccountTools {
  private readonly accounts = new Map<string, DemoAccount>();
  private readonly bySku = new Map<string, { item: CatalogItem; variant: Variant }>();

  private readonly advise: SizeAdvisor | undefined;

  constructor(accounts: DemoAccounts, catalog: Catalog, advise?: SizeAdvisor) {
    this.advise = advise;
    for (const a of accounts.accounts) this.accounts.set(a.id, a);
    for (const item of catalog.items)
      for (const variant of item.variants) this.bySku.set(variant.sku, { item, variant });
  }

  private account(subject: string): DemoAccount {
    const account = this.accounts.get(subject);
    // A verified token for an account this server does not hold: ask the shopper to sign in again.
    if (!account) throw new ToolFailure("AUTH_REQUIRED", "Please sign in again to see your account.");
    return account;
  }

  getMyOrders(subject: string, input: GetMyOrdersInput): GetMyOrdersOutput {
    const limit = input.limit ?? DEFAULT_ORDERS_LIMIT;
    const orders = [...this.account(subject).orders]
      .sort((a, b) => (a.placed_on < b.placed_on ? 1 : a.placed_on > b.placed_on ? -1 : 0))
      .slice(0, limit);
    return { orders };
  }

  getMySizes(subject: string): GetMySizesOutput {
    return { saved_sizes: [...this.account(subject).saved_sizes] };
  }

  /**
   * The size to suggest for a fit exchange. First recommend_size from the shopper's saved size
   * on this product's chart, if it points the way the reason does; then the neighbouring size.
   */
  private fitSuggestion(
    account: DemoAccount,
    item: CatalogItem,
    sku: string,
    reason: RequestExchangeInput["reason"],
  ): { variant: Variant; why: string } | undefined {
    if (reason !== "too_small" && reason !== "too_big") return undefined;
    const saved = account.saved_sizes.find((s) => s.size_chart === item.fit?.size_chart);
    const advised = saved && this.advise?.(item.id, saved.size.replace(/^UK\s*/i, ""));
    const order = (x: string) => item.variants.findIndex((v) => v.sku === x);
    if (advised) {
      const variant = item.variants.find((v) => v.sku === advised.sku);
      const wayOk = reason === "too_small" ? order(advised.sku) > order(sku) : order(advised.sku) < order(sku);
      if (variant && variant.stock > 0 && wayOk) {
        return { variant, why: `from your saved size (${saved.size}) and the fit note` };
      }
    }
    const next = suggestFitSwap(item, sku, reason);
    return next
      ? { variant: next, why: `the next size ${reason === "too_small" ? "up" : "down"} in stock` }
      : undefined;
  }

  requestExchange(subject: string, input: RequestExchangeInput, nowMs: number): RequestExchangeOutput {
    const { order_id, sku, new_sku, reason } = input;
    const answer = (
      reason_code: RequestExchangeOutput["reason_code"],
      message: string,
      reference: string | null = null,
    ): RequestExchangeOutput => ({
      accepted: reason_code === "ACCEPTED",
      reference,
      order_id,
      sku,
      new_sku,
      reason_code,
      message,
    });

    if (sku === new_sku) {
      throw new ToolFailure(
        "INVALID_INPUT",
        "The new item is the same as the one you have. Pick another size or colour.",
        {
          sku,
        },
      );
    }
    const account = this.account(subject);
    const order = account.orders.find((o) => o.order_id === order_id);
    // Another shopper's order and a made-up id get the same answer, so ids cannot be probed.
    if (!order) return answer("NOT_IN_ORDER", `There is no order ${order_id} on your account.`);
    const line = order.lines.find((l) => l.sku === sku);
    if (!line) return answer("NOT_IN_ORDER", `Order ${order_id} has no item with SKU ${sku}.`);

    const next = this.bySku.get(new_sku);
    if (!next) throw new ToolFailure("NOT_FOUND", `No product variant with SKU ${new_sku}.`, { sku: new_sku });
    if (next.item.id !== line.product_id) {
      return answer(
        "DIFFERENT_PRODUCT",
        `An exchange swaps ${line.title} for another size or colour of the same product. ${new_sku} is ${next.item.title}.`,
      );
    }

    const item = next.item;
    const days = returnsWindowDays(item);
    if (order.delivered_on === null) {
      return answer(
        "OUTSIDE_RETURNS_WINDOW",
        `Order ${order_id} has not been delivered yet. Exchanges open on delivery and stay open for ${days} days.`,
      );
    }
    const lastDay = addDays(order.delivered_on, days);
    const today = localDate(nowMs);
    if (today > lastDay) {
      return answer(
        "OUTSIDE_RETURNS_WINDOW",
        `The ${days}-day exchange window for order ${order_id} closed on ${lastDay} (delivered ${order.delivered_on}).`,
      );
    }

    const fitNote = item.fit?.note ? ` Fit note: ${item.fit.note}` : "";
    const suggestion = this.fitSuggestion(account, item, sku, reason);
    if (next.variant.stock <= 0) {
      const alt = suggestion?.variant ?? suggestFitSwap(item, sku, reason);
      const altText = alt && alt.sku !== new_sku ? ` ${alt.title} (${alt.sku}) is in stock.` : "";
      return answer(
        "NEW_SKU_OUT_OF_STOCK",
        `${item.title} in ${next.variant.title} is out of stock.${altText}${fitNote}`,
      );
    }

    const reference = `DEMO-EXCH-${createHash("sha256")
      .update(`${subject}\n${order_id}\n${sku}\n${new_sku}`)
      .digest("hex")
      .slice(0, 6)
      .toUpperCase()}`;
    const sizeHint =
      suggestion && suggestion.variant.sku !== new_sku
        ? ` For "${reason.replace("_", " ")}" the suggested size is ${suggestion.variant.title} (${suggestion.variant.sku}), ${suggestion.why}; check before you send it back.`
        : "";
    return answer(
      "ACCEPTED",
      `Demo exchange accepted: send back ${line.title} (${line.variant_title}) by ${lastDay} and ${next.variant.title} ` +
        `would be sent. Demo store: nothing has been stored or sent.${sizeHint}${fitNote}`,
      reference,
    );
  }
}
