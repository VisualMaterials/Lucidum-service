/// <reference lib="dom" />
import type { CatalogItem, CheckAvailabilityInput, GetProductOutput } from "@agent-ready/contracts";
import { parseToolError } from "@agent-ready/contracts/browser";
import { defaultCountry, defaultVariant } from "../lib/view-model";
import { renderStatus, renderToolError } from "../views/common";
import {
  type CardState,
  renderAvailability,
  renderProductCard,
  renderSelected,
  renderShipping,
  renderVariants,
} from "../views/product-card";
import { applyHostContext, createApp, getRoot, mount, routeLinksThroughHost } from "./shared";

const root = getRoot();
const app = createApp("catalog-product-card");

function byId<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

let listeners: AbortController | undefined;

function show(product: CatalogItem): void {
  // A new tool result replaces the card; drop the previous card's listeners.
  listeners?.abort();
  listeners = new AbortController();
  const { signal } = listeners;
  const state: CardState = {
    sku: defaultVariant(product).sku,
    country: defaultCountry(product, app.getHostContext()?.locale),
    quantity: 1,
    canCallTools: Boolean(app.getHostCapabilities()?.serverTools),
  };
  mount(root, renderProductCard(product, state).value);

  const refresh = (): void => {
    const selected = byId("selected");
    if (selected) selected.innerHTML = renderSelected(product, state).value;
    const shipping = byId("shipping");
    if (shipping) shipping.innerHTML = renderShipping(product, state.country).value;
    const result = byId("availability-result");
    if (result) result.textContent = "";
  };

  root.addEventListener(
    "change",
    (event) => {
      const target = event.target as HTMLInputElement | HTMLSelectElement;
      if (target.name === "variant") {
        state.sku = target.value;
        refresh();
      } else if (target.name === "country") {
        state.country = target.value;
        // Prices in the variant list follow the country's currency; re-render
        // the list and keep focus on the select the shopper is using.
        const variants = root.querySelector("fieldset.variants");
        if (variants) variants.outerHTML = renderVariants(product, state).value;
        refresh();
      }
    },
    { signal },
  );

  // No <form>: hosts sandbox the iframe, often without allow-forms, which
  // blocks submit events entirely. A button plus Enter in the field instead.
  byId("check-availability")?.addEventListener("click", () => void checkAvailability(state), { signal });
  byId("quantity")?.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void checkAvailability(state);
      }
    },
    { signal },
  );
}

async function checkAvailability(state: CardState): Promise<void> {
  const out = byId("availability-result");
  const quantityInput = byId<HTMLInputElement>("quantity");
  const button = byId<HTMLButtonElement>("check-availability");
  if (!out || !quantityInput || !state.country) return;
  if (!quantityInput.checkValidity()) {
    quantityInput.reportValidity();
    return;
  }
  state.quantity = Number(quantityInput.value);
  const args: CheckAvailabilityInput = { sku: state.sku, quantity: state.quantity, ship_to_country: state.country };
  // #availability-result is already a polite live region; plain text, no nested status.
  out.textContent = "Checking…";
  out.setAttribute("aria-busy", "true");
  if (button) button.disabled = true;
  try {
    // The host forwards this to the MCP server's check_availability tool.
    const result = await app.callServerTool({ name: "check_availability", arguments: { ...args } });
    out.innerHTML = renderAvailability(result).value;
  } catch {
    out.innerHTML = renderToolError(undefined).value;
  } finally {
    out.removeAttribute("aria-busy");
    if (button) button.disabled = false;
  }
}

app.ontoolresult = (result) => {
  if (result.isError) {
    mount(root, renderToolError(parseToolError(result)).value);
    return;
  }
  show((result.structuredContent as unknown as GetProductOutput).product);
};
app.ontoolcancelled = () => mount(root, renderStatus("Request cancelled.").value);
app.onhostcontextchanged = (ctx) => applyHostContext(ctx);

routeLinksThroughHost(app, root);
await app.connect();
applyHostContext(app.getHostContext());
