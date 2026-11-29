import type { CatalogItem, CheckAvailabilityOutput, Country, ShippingOption, Variant } from "@agent-ready/contracts";
import { parseToolError } from "@agent-ready/contracts/browser";

/** The parts of a CallToolResult the availability view reads. */
export interface ToolResultLike {
  isError?: boolean | undefined;
  content?: unknown[] | undefined;
  structuredContent?: unknown;
}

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
  return html`<li><span class="ship-service">${option.service}</span> <span class="ship-price" data-price>${formatMoney(option.price)}</span> <span class="ship-days">${formatDays(option.min_days, option.max_days)}</span></li>`;
}

export function renderShipping(product: CatalogItem, country: Country | undefined): SafeHtml {
  if (!country) return html`<p class="text-out">This product does not ship to any listed country.</p>`;
  const options = shippingFor(product, country);
  return html`<ul class="shipping-options" role="list">${options.map(renderShippingOption)}</ul>`;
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
      <div id="shipping">${renderShipping(product, state.country)}</div>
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
    <section class="card-section" aria-labelledby="returns-heading">
      <h2 id="returns-heading">Returns</h2>
      <p>${product.returns_policy}</p>
    </section>
    <p class="card-actions">${storeLink(product.url, product.title, "button button-secondary store-link")}</p>
  </div>
</article>`;
}
