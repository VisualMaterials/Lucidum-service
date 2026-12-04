/// <reference lib="dom" />
import type {
  Basket,
  BasketLine,
  CatalogItem,
  GetProductOutput,
  SearchProductsOutput,
  StartCheckoutOutput,
} from "@agent-ready/contracts";
import { parseToolError } from "@agent-ready/contracts/browser";
import { compareMoney, parseBudget } from "../lib/money";
import {
  type Alternative,
  type BasketViewState,
  budgetStatus,
  dearestLine,
  MAX_ALTERNATIVES,
  type RoleGroup,
  renderBasket,
  renderBasketError,
} from "../views/basket";
import { renderStatus, renderToolError } from "../views/common";
import {
  applyHostContext,
  callTool,
  createApp,
  getRoot,
  mount,
  refocus,
  routeLinksThroughHost,
  type ToolResult,
  tellModel,
} from "./shared";

const root = getRoot();
const app = createApp("catalog-basket");

let basket: Basket | undefined;
const state: BasketViewState = { canCallTools: false, canOpenLinks: false };
/** Bumped on each basket change so a slow alternatives lookup for an old basket is dropped. */
let version = 0;

function render(focusId?: string): void {
  if (!basket) return;
  state.canCallTools = Boolean(app.getHostCapabilities()?.serverTools);
  state.canOpenLinks = Boolean(app.getHostCapabilities()?.openLinks);
  mount(root, renderBasket(basket, state).value);
  refocus(focusId);
}

function setStatus(markup: string): void {
  const status = document.getElementById("basket-status");
  if (status) status.innerHTML = markup;
}

/** Show a basket tool's answer: the new basket, the expired notice, or the error. */
function applyResult(result: ToolResult, focusId?: string): boolean {
  if (result.isError) {
    const error = parseToolError(result);
    if (error?.error.code === "BASKET_EXPIRED" || !basket) {
      basket = undefined;
      mount(root, renderBasketError(error).value);
    } else {
      setStatus(renderToolError(error).value);
    }
    return false;
  }
  const out = result.structuredContent as unknown as { basket: Basket };
  basket = out.basket;
  version++;
  render(focusId);
  void refreshAlternatives();
  return true;
}

async function tellBasket(what: string): Promise<void> {
  if (!basket) return;
  await tellModel(
    app,
    `${what} Latest basket_id: ${basket.basket_id}. ${basket.lines.length} line(s), total ${basket.total.amount} ${basket.total.currency}.` +
      (state.budget ? ` Shopper's budget: ${state.budget.amount} ${state.budget.currency}.` : "") +
      " Use this basket_id for further basket changes.",
    { basket_id: basket.basket_id, ...(state.budget ? { budget: state.budget } : {}) },
  );
}

async function setQuantity(line: BasketLine, quantity: number, focusId?: string): Promise<void> {
  if (!basket) return;
  setStatus(renderStatus(quantity === 0 ? `Removing ${line.title}…` : "Updating…").value);
  const ok = applyResult(
    await callTool(app, "update_basket_line", { basket_id: basket.basket_id, sku: line.sku, quantity }),
    focusId,
  );
  if (!ok) return;
  setStatus(
    renderStatus(
      quantity === 0 ? `Removed ${line.title}, ${line.variant_title}.` : `${line.title}: quantity ${quantity}.`,
    ).value,
  );
  await tellBasket(
    quantity === 0
      ? `The shopper removed ${line.title}, ${line.variant_title} (${line.sku}) in the basket view.`
      : `The shopper set ${line.title}, ${line.variant_title} (${line.sku}) to quantity ${quantity} in the basket view.`,
  );
}

/** Cheapest in-stock variant of a product in the currency, cheaper than `than`, preferring the same option title. */
function cheaperVariant(product: CatalogItem, than: BasketLine): Alternative | undefined {
  const options = product.variants
    .filter((v) => v.stock > 0)
    .flatMap((v) => {
      const price = v.prices.find((p) => p.currency === than.unit_price.currency);
      return price && (compareMoney(price, than.unit_price) ?? 0) < 0 ? [{ v, price }] : [];
    });
  const pick = options.find((o) => o.v.title === than.variant_title) ?? options[0];
  if (!pick) return undefined;
  return {
    product_id: product.id,
    title: product.title,
    sku: pick.v.sku,
    variant_title: pick.v.title,
    price: pick.price,
  };
}

/**
 * Up to two cheaper in-stock products with the same kit role as the dearest
 * role's dearest line. search_products narrows by kit_role and price; each
 * candidate is then read with get_product, so the role and the price shown
 * come from the product itself.
 */
async function loadAlternatives(group: RoleGroup): Promise<Alternative[]> {
  const replaces = dearestLine(group);
  if (!basket || !group.role || !replaces) return [];
  const current = await callTool(app, "get_product", { id: replaces.product_id });
  const query = current.isError
    ? group.role
    : (current.structuredContent as unknown as GetProductOutput).product.category;
  const search = await callTool(app, "search_products", {
    query,
    filters: {
      kit_role: group.role,
      in_stock_only: true,
      ship_to_country: basket.ship_to_country,
      currency: basket.currency,
      max_price: Number(replaces.unit_price.amount),
    },
    limit: 20,
  });
  if (search.isError) throw new Error("search failed");
  const inBasket = new Set(basket.lines.map((l) => l.product_id));
  const candidates = (search.structuredContent as unknown as SearchProductsOutput).results.filter(
    (r) => r.in_stock && !inBasket.has(r.id) && (compareMoney(r.price_from, replaces.unit_price) ?? 0) < 0,
  );
  const found: Alternative[] = [];
  for (const c of candidates.slice(0, 5)) {
    if (found.length >= MAX_ALTERNATIVES) break;
    const result = await callTool(app, "get_product", { id: c.id });
    if (result.isError) continue;
    const product = (result.structuredContent as unknown as GetProductOutput).product;
    if (product.kit_role !== group.role) continue;
    const alt = cheaperVariant(product, replaces);
    if (alt) found.push(alt);
  }
  return found;
}

/** When over budget, (re)load cheaper options for the dearest role. */
async function refreshAlternatives(): Promise<void> {
  if (!basket || !state.canCallTools) return;
  const status = budgetStatus(basket, state.budget);
  const group = status.kind === "over" ? status.role : undefined;
  const replaces = group ? dearestLine(group) : undefined;
  if (!group?.role || !replaces) {
    if (state.alternatives) {
      state.alternatives = undefined;
      render(document.activeElement?.id);
    }
    return;
  }
  const run = version;
  state.alternatives = { role: group.role, replaces, status: "loading", items: [] };
  render(document.activeElement?.id);
  try {
    const items = await loadAlternatives(group);
    if (run !== version) return;
    state.alternatives = { role: group.role, replaces, status: "done", items };
  } catch {
    if (run !== version) return;
    state.alternatives = { role: group.role, replaces, status: "error", items: [] };
  }
  render(document.activeElement?.id);
}

function checkBudget(): void {
  if (!basket) return;
  const input = document.getElementById("budget") as HTMLInputElement | null;
  const typed = input?.value ?? "";
  state.budgetInput = typed;
  if (!typed.trim()) {
    state.budget = undefined;
    state.budgetInvalid = false;
  } else {
    state.budget = parseBudget(typed, basket.currency);
    state.budgetInvalid = !state.budget;
  }
  version++;
  render("budget");
  void refreshAlternatives();
  if (state.budget) void tellBasket(`The shopper set a budget of ${state.budget.amount} ${state.budget.currency}.`);
}

/** Swap: remove the line being replaced, then add the cheaper SKU in the same quantity. */
async function swap(replacesSku: string, newSku: string): Promise<void> {
  if (!basket) return;
  const old = basket.lines.find((l) => l.sku === replacesSku);
  const alt = state.alternatives?.items.find((a) => a.sku === newSku);
  if (!old || !alt) return;
  setStatus(renderStatus(`Swapping ${old.title} for ${alt.title}…`).value);
  const added = await callTool(app, "add_to_basket", {
    basket_id: basket.basket_id,
    sku: newSku,
    quantity: old.quantity,
  });
  if (!applyResult(added)) return;
  if (!basket) return;
  const removed = await callTool(app, "update_basket_line", {
    basket_id: basket.basket_id,
    sku: replacesSku,
    quantity: 0,
  });
  if (!applyResult(removed, "basket-title")) return;
  setStatus(renderStatus(`Swapped ${old.title} for ${alt.title}, ${alt.variant_title}.`).value);
  await tellBasket(
    `The shopper swapped ${old.title} (${old.sku}) for ${alt.title}, ${alt.variant_title} (${alt.sku}) to fit their budget.`,
  );
}

async function checkout(): Promise<void> {
  if (!basket) return;
  const button = document.getElementById("checkout") as HTMLButtonElement | null;
  if (button) button.disabled = true;
  setStatus(renderStatus("Opening checkout…").value);
  const result = await callTool(app, "start_checkout", { basket_id: basket.basket_id });
  if (button) button.disabled = false;
  if (result.isError) {
    applyResult(result);
    return;
  }
  const out = result.structuredContent as unknown as StartCheckoutOutput;
  try {
    const opened = await app.openLink({ url: out.checkout_url });
    if (opened.isError) throw new Error("refused");
    setStatus(renderStatus(`Checkout opened. ${out.note}`).value);
  } catch {
    // Host can't open links: give the shopper the link itself.
    const status = document.getElementById("basket-status");
    if (status) {
      status.textContent = `${out.note} `;
      const a = document.createElement("a");
      a.href = out.checkout_url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = "Open checkout";
      status.append(a);
    }
  }
  await tellBasket(`The shopper opened the demo checkout for basket ${out.basket.basket_id}.`);
}

root.addEventListener("change", (event) => {
  const field = event.target as HTMLInputElement;
  if (!field.matches("input[data-qty]") || !basket) return;
  const line = basket.lines.find((l) => l.sku === field.dataset.sku);
  if (!line) return;
  if (!field.checkValidity()) {
    field.reportValidity();
    return;
  }
  const quantity = Number(field.value);
  if (quantity !== line.quantity) void setQuantity(line, quantity, quantity === 0 ? "basket-title" : field.id);
});

root.addEventListener("keydown", (event) => {
  const field = event.target as HTMLElement;
  if (event.key === "Enter" && field.id === "budget") {
    event.preventDefault();
    checkBudget();
  }
});

root.addEventListener("click", (event) => {
  const button = (event.target as Element | null)?.closest("button");
  if (!button || !basket) return;
  if (button.dataset.remove) {
    const line = basket.lines.find((l) => l.sku === button.dataset.remove);
    if (line) void setQuantity(line, 0, "basket-title");
  } else if (button.dataset.swap && button.dataset.replaces) {
    void swap(button.dataset.replaces, button.dataset.swap);
  } else if (button.id === "check-budget") {
    checkBudget();
  } else if (button.id === "checkout") {
    void checkout();
  }
});

app.ontoolresult = (result) => {
  if (result.isError) {
    basket = undefined;
    mount(root, renderBasketError(parseToolError(result)).value);
    return;
  }
  const out = result.structuredContent as unknown as { basket?: Basket };
  if (!out?.basket) {
    mount(root, renderToolError(undefined).value);
    return;
  }
  basket = out.basket;
  version++;
  render();
  void refreshAlternatives();
};
app.ontoolcancelled = () => mount(root, renderStatus("Request cancelled.").value);
app.onhostcontextchanged = (ctx) => applyHostContext(ctx);

routeLinksThroughHost(app, root);
await app.connect();
applyHostContext(app.getHostContext());
