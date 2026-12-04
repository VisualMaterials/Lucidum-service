// Side-by-side compare table for 2 or 3 products (spec 06). Every value comes
// from a get_product result, or from the search result the shopper ticked.
import type { CatalogItem, Country, Currency, Money, ProductSummary, ShippingOption } from "@agent-ready/contracts";
import { fastestOption, formatArrival } from "../lib/dates";
import { formatDays, formatMoney } from "../lib/format";
import { html, type SafeHtml } from "../lib/html";
import { compareMoney } from "../lib/money";
import { countryName, shippingFor } from "../lib/view-model";
import { productImage, renderToolError, storeLink } from "./common";

export const COMPARE_MIN = 2;
export const COMPARE_MAX = 3;

export interface CompareItem {
  id: string;
  /** Present once get_product has answered. */
  product?: CatalogItem;
  /** The row the shopper ticked in the list, when there was one. */
  summary?: ProductSummary;
  /** get_product failed for this id. */
  error?: string;
  /** get_shipping_options for the product's default variant and the country, when the host could call it. */
  shipping?: ShippingOption[];
}

export interface CompareOptions {
  country: Country | undefined;
  currency: Currency;
  /** Host accepts ui/message, so "Ask about these" can work. */
  canMessage: boolean;
  /** There is a list to go back to (false when the assistant opened the table with show_compare and no list). */
  canGoBack: boolean;
}

const UNITS: Record<string, string> = { mm: "mm", g: "g", l: "L", ml: "ml", c: "°C", cm: "cm", hours: "hours" };

/** "waterproof_rating_mm" → "Waterproof rating (mm)". */
export function attributeLabel(key: string): string {
  const perPair = key.endsWith("_pair");
  const parts = (perPair ? key.slice(0, -"_pair".length) : key).split("_");
  const last = parts.at(-1) ?? "";
  const unit = parts.length > 1 ? UNITS[last] : undefined;
  const words = (unit ? parts.slice(0, -1) : parts).join(" ") + (perPair ? " per pair" : "");
  const label = words.charAt(0).toUpperCase() + words.slice(1);
  return unit ? `${label} (${unit})` : label;
}

/** Attribute keys across the products, in first-seen order. */
export function attributeKeys(products: readonly CatalogItem[]): string[] {
  const keys: string[] = [];
  for (const p of products) for (const k of Object.keys(p.attributes)) if (!keys.includes(k)) keys.push(k);
  return keys;
}

/** The search result's "from" price, else the lowest variant price in the currency, exactly as returned. */
export function comparePrice(item: CompareItem, currency: Currency): Money | undefined {
  if (item.summary) return item.summary.price_from;
  let lowest: Money | undefined;
  for (const v of item.product?.variants ?? []) {
    const p = v.prices.find((m) => m.currency === currency);
    if (p && (!lowest || (compareMoney(p, lowest) ?? 0) < 0)) lowest = p;
  }
  return lowest;
}

function stockText(product: CatalogItem): SafeHtml {
  const total = product.variants.length;
  const inStock = product.variants.filter((v) => v.stock > 0).length;
  if (inStock === 0) return html`<span class="text-out">Out of stock</span>`;
  if (total === 1) return html`<span class="text-ok">In stock</span>`;
  return html`<span class="text-ok">${inStock} of ${total} options in stock</span>`;
}

/** Fastest delivery to the country, from the tool's arrival dates when it gave them, else its day ranges. */
export function fastestDelivery(item: CompareItem, country: Country | undefined): string {
  if (item.summary?.delivery) {
    const d = item.summary.delivery;
    return `${formatArrival(d.estimated_arrival)} (${d.service})`;
  }
  const product = item.product;
  if (!product || !country) return "Not known";
  const options = item.shipping ?? shippingFor(product, country);
  if (options.length === 0) return `Doesn't ship to ${countryName(country)}`;
  const dated = fastestOption(options);
  if (dated) return `${formatArrival(dated.estimated_arrival)} (${dated.service})`;
  const quickest = options.reduce((a, b) => (b.max_days < a.max_days ? b : a));
  return `${formatDays(quickest.min_days, quickest.max_days)} (${quickest.service})`;
}

function cell(item: CompareItem, render: (p: CatalogItem) => SafeHtml | string): SafeHtml {
  if (item.error) return html`<td>—</td>`;
  if (!item.product) return html`<td><span class="hint">Loading…</span></td>`;
  return html`<td>${render(item.product)}</td>`;
}

export function renderCompare(items: readonly CompareItem[], opts: CompareOptions): SafeHtml {
  const loaded = items.flatMap((i) => (i.product ? [i.product] : []));
  const keys = attributeKeys(loaded);
  const busy = items.some((i) => !i.product && !i.error);
  const where = opts.country ? countryName(opts.country) : undefined;
  return html`<section class="compare" aria-labelledby="compare-heading" ${busy ? html`aria-busy="true"` : ""}>
  <div class="compare-bar">
    <h1 class="list-heading" id="compare-heading" tabindex="-1">Comparing ${items.length} products</h1>
    <div class="compare-actions">
      ${opts.canMessage && !busy ? html`<button type="button" class="button" id="ask-about">Ask about these</button>` : ""}
      ${opts.canGoBack ? html`<button type="button" class="button button-secondary" id="back-to-results">Back to results</button>` : ""}
    </div>
  </div>
  <div class="compare-scroll" role="region" aria-labelledby="compare-heading" tabindex="0">
  <table class="compare-table">
    <caption class="visually-hidden">Side-by-side comparison${where ? `, delivery to ${where}` : ""}</caption>
    <thead><tr><td></td>${items.map(
      (i) => html`<th scope="col" id="col-${i.id}">
        ${i.product ? productImage(i.product.image_url, i.product.image_alt, "compare-image") : ""}
        <span class="compare-title">${i.product?.title ?? i.summary?.title ?? i.id}</span>
        ${i.error ? renderToolError({ error: { code: "INTERNAL", message: i.error } }) : ""}
      </th>`,
    )}</tr></thead>
    <tbody>
      <tr><th scope="row">Price</th>${items.map((i) => {
        const price = comparePrice(i, opts.currency);
        if (i.error || !price) return cell(i, () => "—");
        return html`<td><span class="price-label">From</span> <span class="price" data-price>${formatMoney(price)}</span></td>`;
      })}</tr>
      <tr><th scope="row">Stock</th>${items.map((i) => cell(i, stockText))}</tr>
      <tr><th scope="row">Fastest delivery${where ? html`<span class="hint row-hint">to ${where}</span>` : ""}</th>${items.map(
        (i) => cell(i, () => fastestDelivery(i, opts.country)),
      )}</tr>
      <tr><th scope="row">Fit</th>${items.map((i) => cell(i, (p) => p.fit?.note ?? "—"))}</tr>
      ${keys.map(
        (k) =>
          html`<tr><th scope="row">${attributeLabel(k)}</th>${items.map((i) => cell(i, (p) => p.attributes[k] ?? "—"))}</tr>`,
      )}
      <tr><th scope="row"><span class="visually-hidden">Store</span></th>${items.map((i) =>
        cell(i, (p) => storeLink(p.url, p.title)),
      )}</tr>
    </tbody>
  </table>
  </div>
  <p id="compare-status" class="hint" role="status" aria-live="polite"></p>
</section>`;
}

/** The message "Ask about these" sends to the conversation. */
export function compareMessage(items: readonly CompareItem[], query?: string): string {
  const names = items.map((i) => `${i.product?.title ?? i.summary?.title ?? i.id} (${i.id})`);
  const list = names.length === 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  const context = query?.trim() ? ` I searched for "${query.trim()}".` : "";
  return `Compare ${list}. Which suits me best, and why?${context}`;
}
