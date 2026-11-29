import type { ToolError } from "@agent-ready/contracts";
import { html, type SafeHtml, safeHttpUrl } from "../lib/html";

/** Product image. If it fails to load, the app swaps it for a placeholder (see apps/shared.ts). */
export function productImage(src: string, alt: string, className: string): SafeHtml {
  const url = safeHttpUrl(src);
  if (!url) return placeholder(alt, className);
  return html`<img class="${className}" src="${url}" alt="${alt}" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-fallback-alt="${alt}">`;
}

export function placeholder(alt: string, className: string): SafeHtml {
  return html`<div class="${className} img-placeholder" role="img" aria-label="${alt}"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 5h16v14H4z M4 16l5-5 4 4 2-2 5 5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg></div>`;
}

/** "View on store" link. The app routes clicks through the host's openLink. */
export function storeLink(url: string, productTitle: string, className = "store-link"): SafeHtml {
  const href = safeHttpUrl(url);
  if (!href) return html``;
  return html`<a class="${className}" href="${href}" target="_blank" rel="noopener noreferrer" aria-label="View on store: ${productTitle} (opens the store's site)" data-open-link>View on store</a>`;
}

export function stockBadge(inStock: boolean, label?: string): SafeHtml {
  const text = label ?? (inStock ? "In stock" : "Out of stock");
  return html`<span class="badge ${inStock ? "badge-ok" : "badge-out"}">${text}</span>`;
}

export function renderStatus(message: string, busy = false): SafeHtml {
  return html`<p class="status" role="status" ${busy ? html`aria-busy="true"` : ""}>${message}</p>`;
}

export function isToolError(value: unknown): value is ToolError {
  return (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof (value as ToolError).error?.message === "string"
  );
}

export function renderToolError(value: unknown): SafeHtml {
  const message = isToolError(value) ? value.error.message : "The tool returned an error.";
  return html`<p class="error" role="alert">${message}</p>`;
}
