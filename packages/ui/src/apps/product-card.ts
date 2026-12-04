/// <reference lib="dom" />
import type {
  BasketOutput,
  CatalogItem,
  CheckAvailabilityInput,
  GetProductOutput,
  GetShippingOptionsOutput,
  RecommendSizeInput,
} from "@agent-ready/contracts";
import { parseToolError } from "@agent-ready/contracts/browser";
import { defaultCountry, defaultVariant } from "../lib/view-model";
import { renderStatus, renderToolError } from "../views/common";
import {
  type CardState,
  isMeasurementName,
  renderAvailability,
  renderBasketAdded,
  renderProductCard,
  renderSelected,
  renderShipping,
  renderSizeResult,
  renderVariants,
  shippingKey,
} from "../views/product-card";
import { applyHostContext, callTool, createApp, getRoot, mount, routeLinksThroughHost, tellModel } from "./shared";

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
    shippingBySku: {},
  };
  mount(root, renderProductCard(product, state).value);

  const renderShippingNow = (): void => {
    const shipping = byId("shipping");
    if (shipping) shipping.innerHTML = renderShipping(product, state.country, { ...state, now: new Date() }).value;
  };

  /** Arrival dates and cut-off for the selected SKU and country, from get_shipping_options. */
  const loadArrival = async (): Promise<void> => {
    const { sku, country } = state;
    if (!state.canCallTools || !country) return;
    const key = shippingKey(sku, country);
    if (state.shippingBySku?.[key]) return;
    const result = await callTool(app, "get_shipping_options", { sku, ship_to_country: country });
    if (signal.aborted || result.isError) return; // keep the product's own day ranges
    const out = result.structuredContent as unknown as GetShippingOptionsOutput;
    state.shippingBySku = { ...state.shippingBySku, [key]: out.options };
    if (state.sku === sku && state.country === country) renderShippingNow();
  };

  const refresh = (): void => {
    const selected = byId("selected");
    if (selected) selected.innerHTML = renderSelected(product, state).value;
    renderShippingNow();
    const result = byId("availability-result");
    if (result) result.textContent = "";
    const basket = byId("basket-result");
    if (basket) basket.textContent = "";
    void loadArrival();
  };
  void loadArrival();
  // Keep the "Order within…" countdown current while the card is open.
  const timer = setInterval(() => byId("cutoff") && renderShippingNow(), 60_000);
  signal.addEventListener("abort", () => clearInterval(timer));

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
  byId("add-to-basket")?.addEventListener("click", () => void addToBasket(product, state), { signal });
  byId("find-size")?.addEventListener("click", () => void findSize(product), { signal });
  byId("usual-size")?.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void findSize(product);
      }
    },
    { signal },
  );
  // Buttons inside the size result are re-rendered, so delegate.
  root.addEventListener(
    "click",
    (event) => {
      const button = (event.target as Element | null)?.closest("button");
      if (button?.id === "send-measurements") void findSize(product, true);
      if (button?.id === "choose-size" && button.dataset.sku) {
        const radio = byId<HTMLInputElement>(`variant-${button.dataset.sku}`);
        if (radio) {
          radio.checked = true;
          state.sku = button.dataset.sku;
          refresh();
          radio.focus();
        }
      }
    },
    { signal },
  );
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

/** "Find my size": recommend_size with the usual UK size, or with the measurements it asked for. */
async function findSize(product: CatalogItem, withMeasurements = false): Promise<void> {
  const out = byId("size-result");
  const usual = byId<HTMLInputElement>("usual-size");
  if (!out || !usual) return;
  const args: RecommendSizeInput = { product_id: product.id };
  if (usual.value.trim()) args.usual_uk_size = usual.value.trim().slice(0, 16);
  if (withMeasurements) {
    const measurements: NonNullable<RecommendSizeInput["measurements"]> = {};
    for (const field of root.querySelectorAll<HTMLInputElement>("input[data-measurement]")) {
      if (!field.checkValidity()) {
        field.reportValidity();
        return;
      }
      if (isMeasurementName(field.name)) measurements[field.name] = Number(field.value);
    }
    if (Object.keys(measurements).length > 0) args.measurements = measurements;
  }
  out.textContent = "Finding your size…";
  out.setAttribute("aria-busy", "true");
  const result = await callTool(app, "recommend_size", { ...args });
  out.removeAttribute("aria-busy");
  out.innerHTML = renderSizeResult(result, product).value;
  // First measurement field, if any, takes focus so the shopper can answer.
  root.querySelector<HTMLInputElement>("input[data-measurement]")?.focus();
}

/** Basket this card created, so repeated adds go to the same basket. */
let basketId: string | undefined;

/** "Add to basket": create_basket first if needed, then add_to_basket, then tell the assistant the basket id. */
async function addToBasket(product: CatalogItem, state: CardState, retried = false): Promise<void> {
  const out = byId("basket-result");
  const button = byId<HTMLButtonElement>("add-to-basket");
  if (!out || !state.country) return;
  const quantityInput = byId<HTMLInputElement>("quantity");
  const quantity = quantityInput?.checkValidity() ? Number(quantityInput.value) : 1;
  out.textContent = "Adding…";
  if (button) button.disabled = true;
  try {
    if (!basketId) {
      const created = await callTool(app, "create_basket", { ship_to_country: state.country });
      if (created.isError) {
        out.innerHTML = renderToolError(parseToolError(created)).value;
        return;
      }
      basketId = (created.structuredContent as unknown as BasketOutput).basket.basket_id;
    }
    const result = await callTool(app, "add_to_basket", { basket_id: basketId, sku: state.sku, quantity });
    if (result.isError) {
      const error = parseToolError(result);
      if (error?.error.code === "BASKET_EXPIRED" && !retried) {
        basketId = undefined;
        await addToBasket(product, state, true);
        return;
      }
      out.innerHTML = renderToolError(error).value;
      return;
    }
    const { basket } = result.structuredContent as unknown as BasketOutput;
    basketId = basket.basket_id;
    out.innerHTML = renderBasketAdded(basket, state.sku).value;
    const line = basket.lines.find((l) => l.sku === state.sku);
    await tellModel(
      app,
      `The shopper added ${quantity} × ${product.title}${line ? `, ${line.variant_title}` : ""} (${state.sku}) to a basket from the product card. ` +
        `Latest basket_id: ${basket.basket_id}. The basket has ${basket.lines.length} line(s), total ${basket.total.amount} ${basket.total.currency}. ` +
        "Use this basket_id for further basket changes.",
      { basket_id: basket.basket_id, added_sku: state.sku, quantity },
    );
  } finally {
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
