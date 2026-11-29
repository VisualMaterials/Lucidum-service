import type { ProductSummary, SearchProductsOutput } from "@agent-ready/contracts";
import { formatMoney } from "../lib/format";
import { html, type SafeHtml } from "../lib/html";
import { productImage, stockBadge, storeLink } from "./common";

/** The output schema caps results at 20; the view enforces the same cap. */
export const MAX_RESULTS = 20;

function renderItem(item: ProductSummary): SafeHtml {
  return html`<li class="result">
  <article class="result-body" aria-labelledby="title-${item.id}">
    ${productImage(item.image_url, item.image_alt, "result-image")}
    <div class="result-main">
      <h2 class="result-title" id="title-${item.id}">${item.title}</h2>
      <p class="result-meta">${item.brand} · ${item.category}</p>
      <p class="result-price"><span class="price-label">From</span> <span class="price" data-price>${formatMoney(item.price_from)}</span></p>
    </div>
    <div class="result-side">
      ${stockBadge(item.in_stock)}
      ${storeLink(item.url, item.title)}
    </div>
  </article>
</li>`;
}

export function renderProductList(output: SearchProductsOutput): SafeHtml {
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
  <ul class="results" role="list">${results.map(renderItem)}</ul>
</section>`;
}
