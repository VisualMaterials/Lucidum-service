import type {
  Basket,
  CatalogItem,
  CheckAvailabilityOutput,
  Country,
  RecommendSizeInput,
  RecommendSizeOutput,
  ShippingOption,
  Variant,
} from "@agent-ready/contracts";
import { parseToolError } from "@agent-ready/contracts/browser";

/** The parts of a CallToolResult the availability view reads. */
export interface ToolResultLike {
  isError?: boolean | undefined;
  content?: unknown[] | undefined;
  structuredContent?: unknown;
}

import { cutoffMessage, fastestOption, formatArrival } from "../lib/dates";
import { formatDays, formatMoney } from "../lib/format";
import { html, type SafeHtml } from "../lib/html";
import { countryName, currencyForCountry, pricesToShow, shippingCountries, shippingFor } from "../lib/view-model";
import { productImage, renderToolError, stockBadge, storeLink } from "./common";

export interface CardState {
  sku: string;
  country: Country | undefined;
  quantity: number;
  /** Whether the host can proxy tool calls (serverTools capability). */
  canCallTools: boolean;
  /**
   * get_shipping_options results by `${sku}|${country}`. Once spec 02 lands they
   * carry estimated_arrival and order_within; until then they look like
   * product.shipping and the card shows day ranges.
   */
  shippingBySku?: Record<string, ShippingOption[]>;
  /** Used for the cut-off countdown. */
  now?: Date;
}

export function shippingKey(sku: string, country: Country): string {
  return `${sku}|${country}`;
}

/** Options to show: the per-SKU tool result when there is one, else the product's own list. */
export function optionsFor(product: CatalogItem, state: CardState): ShippingOption[] {
  if (!state.country) return [];
  return state.shippingBySku?.[shippingKey(state.sku, state.country)] ?? shippingFor(product, state.country);
}

function variantPrices(variant: Variant, product: CatalogItem, country: Country | undefined): string {
  const currency = country ? currencyForCountry(product, country) : undefined;
  return pricesToShow(variant, currency).map(formatMoney).join(" / ");
}

function stockText(variant: Variant): string {
  return variant.stock > 0 ? `${variant.stock} in stock` : "Out of stock";
}

function renderVariantOption(variant: Variant, product: CatalogItem, state: CardState): SafeHtml {
  const id = `variant-${variant.sku}`;
  return html`<li class="variant">
  <input type="radio" name="variant" id="${id}" value="${variant.sku}" ${variant.sku === state.sku ? html`checked` : ""}>
  <label for="${id}">
    <span class="variant-title">${variant.title}</span>
    <span class="variant-price" data-price>${variantPrices(variant, product, state.country)}</span>
    <span class="variant-stock ${variant.stock > 0 ? "text-ok" : "text-out"}">${stockText(variant)}</span>
  </label>
</li>`;
}

export function renderVariants(product: CatalogItem, state: CardState): SafeHtml {
  return html`<fieldset class="variants">
  <legend>Options <span class="hint">(display only)</span></legend>
  <ul role="list">${product.variants.map((v) => renderVariantOption(v, product, state))}</ul>
</fieldset>`;
}

function renderShippingOption(option: ShippingOption): SafeHtml {
  const when = option.estimated_arrival
    ? html`<span class="ship-days">Arrives ${formatArrival(option.estimated_arrival)}</span>`
    : html`<span class="ship-days">${formatDays(option.min_days, option.max_days)}</span>`;
  return html`<li><span class="ship-service">${option.service}</span> <span class="ship-price" data-price>${formatMoney(option.price)}</span> ${when}</li>`;
}

/** Shipping options for the country, with arrival dates and the next cut-off when the tool returned them. */
export function renderShipping(
  product: CatalogItem,
  country: Country | undefined,
  state?: Pick<CardState, "sku" | "shippingBySku" | "now">,
): SafeHtml {
  if (!country) return html`<p class="text-out">This product does not ship to any listed country.</p>`;
  const options = state
    ? optionsFor(product, { ...state, country, quantity: 1, canCallTools: false })
    : shippingFor(product, country);
  const fastest = fastestOption(options);
  const cutoff = fastest ? cutoffMessage(fastest, state?.now ?? new Date()) : undefined;
  return html`${cutoff ? html`<p class="cutoff" id="cutoff">${cutoff}</p>` : ""}
<ul class="shipping-options" role="list">${options.map(renderShippingOption)}</ul>`;
}

export function renderSelected(product: CatalogItem, state: CardState): SafeHtml {
  const variant = product.variants.find((v) => v.sku === state.sku);
  if (!variant) return html``;
  return html`<p class="selected-price"><span class="price" data-price>${variantPrices(variant, product, state.country)}</span></p>
<p class="selected-stock">${stockBadge(variant.stock > 0, stockText(variant))} <span class="sku">SKU ${variant.sku}</span></p>`;
}

export function renderAvailability(result: ToolResultLike): SafeHtml {
  if (result.isError) return renderToolError(parseToolError(result));
  const r = result.structuredContent as CheckAvailabilityOutput;
  const where = countryName(r.ship_to_country);
  if (r.available) {
    return html`<p class="text-ok">Available: ${r.quantity_requested} × ${r.sku} can ship to ${where} at <span data-price>${formatMoney(r.unit_price)}</span> each.</p>`;
  }
  if (r.reason === "INSUFFICIENT_STOCK") {
    return html`<p class="text-out">Only ${r.quantity_available} available, so ${r.quantity_requested} can't be ordered for ${where}.</p>`;
  }
  return html`<p class="text-out">${r.sku} is out of stock.</p>`;
}

export function renderProductCard(product: CatalogItem, state: CardState): SafeHtml {
  const countries = shippingCountries(product);
  return html`<article class="product-card" aria-labelledby="product-title">
  <div class="card-media">${productImage(product.image_url, product.image_alt, "card-image")}</div>
  <div class="card-body">
    <p class="card-brand">${product.brand}</p>
    <h1 class="card-title" id="product-title">${product.title}</h1>
    <div id="selected" class="selected">${renderSelected(product, state)}</div>
    <p class="card-description">${product.description}</p>
    ${renderVariants(product, state)}
    <section class="card-section" aria-labelledby="shipping-heading">
      <h2 id="shipping-heading">Shipping</h2>
      ${
        countries.length > 0
          ? html`<label class="field" for="country">Ship to
        <select id="country" name="country">${countries.map(
          (c) => html`<option value="${c}" ${c === state.country ? html`selected` : ""}>${countryName(c)}</option>`,
        )}</select>
      </label>`
          : ""
      }
      <div id="shipping">${renderShipping(product, state.country, state)}</div>
    </section>
    ${
      state.canCallTools && state.country
        ? html`<section class="card-section" aria-labelledby="availability-heading">
      <h2 id="availability-heading">Check availability</h2>
      <div id="availability-form" class="availability-form" role="group" aria-labelledby="availability-heading">
        <label class="field" for="quantity">Quantity
          <input id="quantity" name="quantity" type="number" inputmode="numeric" min="1" max="100" step="1" value="${state.quantity}" required>
        </label>
        <button type="button" id="check-availability" class="button">Check availability</button>
      </div>
      <div id="availability-result" class="availability-result" role="status" aria-live="polite"></div>
    </section>`
        : ""
    }
    ${state.canCallTools && product.fit ? renderSizeSection(product) : ""}
    ${
      state.canCallTools && state.country
        ? html`<section class="card-section" aria-labelledby="basket-heading">
      <h2 id="basket-heading" class="visually-hidden">Basket</h2>
      <p><button type="button" id="add-to-basket" class="button">Add to basket</button></p>
      <div id="basket-result" class="basket-result" role="status" aria-live="polite"></div>
    </section>`
        : ""
    }
    <section class="card-section" aria-labelledby="returns-heading">
      <h2 id="returns-heading">Returns</h2>
      <p>${product.returns_policy}</p>
    </section>
    <p class="card-actions">${storeLink(product.url, product.title, "button button-secondary store-link")}</p>
  </div>
</article>`;
}

// ---- Find my size (recommend_size) ----

export const MEASUREMENT_LABELS: Record<keyof NonNullable<RecommendSizeInput["measurements"]>, string> = {
  chest_cm: "Chest (cm)",
  foot_length_mm: "Foot length (mm)",
  height_cm: "Height (cm)",
  hand_circumference_cm: "Hand circumference (cm)",
  torso_cm: "Back length (cm)",
  uk_shoe_size: "UK shoe size",
};
export type MeasurementName = keyof typeof MEASUREMENT_LABELS;

export function isMeasurementName(name: string): name is MeasurementName {
  return Object.hasOwn(MEASUREMENT_LABELS, name);
}

function renderSizeSection(product: CatalogItem): SafeHtml {
  return html`<section class="card-section" aria-labelledby="size-heading">
      <h2 id="size-heading">Find my size</h2>
      ${product.fit ? html`<p class="hint">${product.fit.note}</p>` : ""}
      <div class="availability-form" role="group" aria-labelledby="size-heading">
        <label class="field" for="usual-size">Your usual UK size
          <input id="usual-size" name="usual_uk_size" type="text" inputmode="decimal" maxlength="16" autocomplete="off" size="6">
        </label>
        <button type="button" id="find-size" class="button">Find my size</button>
      </div>
      <div id="size-result" class="size-result" role="status" aria-live="polite"></div>
    </section>`;
}

/** The recommendation, its reason, or the measurement(s) still needed with fields to give them. */
export function renderSizeResult(result: ToolResultLike, product: CatalogItem): SafeHtml {
  if (result.isError) return renderToolError(parseToolError(result));
  const r = result.structuredContent as RecommendSizeOutput;
  const needs = r.needs.filter(isMeasurementName);
  if (r.recommended) {
    const variant = product.variants.find((v) => v.sku === r.recommended?.sku);
    return html`<p class="size-answer"><strong>${r.recommended.size}</strong> ${stockBadge(r.recommended.in_stock)}</p>
<p>${r.reason}</p>
<p class="hint">Confidence: ${r.confidence}</p>
${variant ? html`<p><button type="button" class="button button-secondary" id="choose-size" data-sku="${variant.sku}">Choose ${variant.title}</button></p>` : ""}`;
  }
  if (r.needs.length > 0) {
    const names = r.needs.map((n) =>
      isMeasurementName(n) ? MEASUREMENT_LABELS[n].replace(/ \(.*\)$/, "").toLowerCase() : n,
    );
    return html`<p>To recommend a size I need your ${names.join(" and ")}.</p>
${r.reason ? html`<p class="hint">${r.reason}</p>` : ""}
${
  needs.length > 0
    ? html`<div class="availability-form" role="group" aria-label="Measurements">
  ${needs.map(
    (n) => html`<label class="field" for="m-${n}">${MEASUREMENT_LABELS[n]}
    <input id="m-${n}" name="${n}" data-measurement type="number" inputmode="decimal" min="1" step="any" required>
  </label>`,
  )}
  <button type="button" id="send-measurements" class="button">Use my measurements</button>
</div>`
    : ""
}`;
  }
  return html`<p>${r.reason}</p>`;
}

// ---- Add to basket ----

/** Line after an add: what was added and the basket's new total, all as returned. */
export function renderBasketAdded(basket: Basket, sku: string): SafeHtml {
  const line = basket.lines.find((l) => l.sku === sku);
  const count = basket.lines.reduce((n, l) => n + l.quantity, 0);
  const warning = basket.warnings.find((w) => w.sku === sku) ?? basket.warnings.find((w) => !w.sku);
  return html`<p class="text-ok">Added ${line ? `${line.title}, ${line.variant_title}` : sku}. Basket: ${count} ${count === 1 ? "item" : "items"}, <span data-price>${formatMoney(basket.total)}</span> total.</p>
${warning ? html`<p class="text-out">${warning.message}</p>` : ""}`;
}
