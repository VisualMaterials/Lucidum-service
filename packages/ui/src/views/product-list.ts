import type { ProductSummary, SearchProductsOutput } from "@agent-ready/contracts";
import { formatArrival } from "../lib/dates";
import { formatMoney } from "../lib/format";
import { html, type SafeHtml } from "../lib/html";
import { productImage, stockBadge, storeLink } from "./common";
import { COMPARE_MAX, COMPARE_MIN } from "./compare";

/** The output schema caps results at 20; the view enforces the same cap. */
export const MAX_RESULTS = 20;

export interface ListOptions {
  /** Host can proxy tool calls, so the compare table can fetch products. */
  canCompare: boolean;
  /** Product ids currently ticked for comparison. */
  selected: readonly string[];
}

function renderCompareToggle(item: ProductSummary, selected: readonly string[]): SafeHtml {
  const checked = selected.includes(item.id);
  const full = !checked && selected.length >= COMPARE_MAX;
  return html`<label class="compare-toggle"><input type="checkbox" name="compare" value="${item.id}" ${checked ? html`checked` : ""} ${full ? html`disabled` : ""}> Compare<span class="visually-hidden"> ${item.title}</span></label>`;
}

/** Hint and button above the list. Re-rendered as ticks change. */
export function renderCompareBar(selected: readonly string[]): SafeHtml {
  const n = selected.length;
  const ready = n >= COMPARE_MIN && n <= COMPARE_MAX;
  const hint =
    n === 0
      ? `Tick ${COMPARE_MIN} or ${COMPARE_MAX} products to compare them.`
      : n < COMPARE_MIN
        ? `${n} ticked. Tick one more to compare.`
        : `${n} ticked${n === COMPARE_MAX ? " (the most you can compare)" : ""}.`;
  return html`<p class="compare-hint" id="compare-hint" role="status">${hint}</p>
<button type="button" class="button" id="open-compare" aria-describedby="compare-hint" ${ready ? "" : html`disabled`}>Compare${ready ? ` ${n}` : ""}</button>`;
}

function renderItem(item: ProductSummary, opts: ListOptions): SafeHtml {
  return html`<li class="result">
  <article class="result-body" aria-labelledby="title-${item.id}">
    ${productImage(item.image_url, item.image_alt, "result-image")}
    <div class="result-main">
      <h2 class="result-title" id="title-${item.id}">${item.title}</h2>
      <p class="result-meta">${item.brand} · ${item.category}</p>
      <p class="result-price"><span class="price-label">From</span> <span class="price" data-price>${formatMoney(item.price_from)}</span></p>
      ${item.delivery ? html`<p class="result-arrival">Arrives ${formatArrival(item.delivery.estimated_arrival)} <span class="hint">(${item.delivery.service})</span></p>` : ""}
    </div>
    <div class="result-side">
      ${stockBadge(item.in_stock)}
      ${storeLink(item.url, item.title)}
      ${opts.canCompare ? renderCompareToggle(item, opts.selected) : ""}
    </div>
  </article>
</li>`;
}

export function renderProductList(
  output: SearchProductsOutput,
  opts: ListOptions = { canCompare: false, selected: [] },
): SafeHtml {
  const results = output.results.slice(0, MAX_RESULTS);
  if (results.length === 0) {
    return html`<section class="product-list" aria-label="Product results"><p class="empty">No products matched this search.</p></section>`;
  }
  const summary =
    output.total_matches > results.length
      ? `Showing ${results.length} of ${output.total_matches} matching products`
      : `${results.length} matching ${results.length === 1 ? "product" : "products"}`;
  return html`<section class="product-list" aria-labelledby="results-heading">
  <h1 class="list-heading" id="results-heading">${summary}</h1>
  ${opts.canCompare && results.length >= COMPARE_MIN ? html`<div class="compare-bar" id="compare-bar">${renderCompareBar(opts.selected)}</div>` : ""}
  <ul class="results" role="list">${results.map((r) => renderItem(r, opts))}</ul>
</section>`;
}
