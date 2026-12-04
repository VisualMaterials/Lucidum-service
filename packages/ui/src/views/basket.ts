// Basket view (ui://catalog/basket, spec 06). Shows a basket exactly as the
// basket tools returned it, grouped by kit role, with an optional budget the
// shopper types. Prices are never computed for display except the gap between
// the returned total and the shopper's own budget, which is exact (minor units).
import type { Basket, BasketLine, KitRole, Money, ToolError } from "@agent-ready/contracts";
import { KIT_ROLES } from "@agent-ready/contracts/browser";
import { formatArrival, formatDate } from "../lib/dates";
import { formatMoney } from "../lib/format";
import { html, type SafeHtml } from "../lib/html";
import { compareMoney, fromMinorUnits, toMinorUnits } from "../lib/money";
import { countryName } from "../lib/view-model";
import { renderToolError, stockBadge } from "./common";

export const MAX_ALTERNATIVES = 2;

const ROLE_LABELS: Record<KitRole, string> = {
  shelter: "Shelter",
  sleep: "Sleep",
  cooking: "Cooking",
  fuel: "Fuel",
  light: "Light",
  hydration: "Water",
  carry: "Packs",
  shell: "Waterproofs",
  midlayer: "Mid layers",
  insulation: "Insulation",
  footwear: "Footwear",
  socks: "Socks",
  headwear: "Hats",
  gloves: "Gloves",
  poles: "Poles",
};

export function roleLabel(role: KitRole | undefined): string {
  return role ? ROLE_LABELS[role] : "Other";
}

export interface RoleGroup {
  role: KitRole | undefined;
  lines: BasketLine[];
}

/** Lines grouped by kit role, in KIT_ROLES order, with role-less lines last as "Other". */
export function groupByRole(lines: readonly BasketLine[]): RoleGroup[] {
  const groups: RoleGroup[] = [];
  for (const role of [...KIT_ROLES, undefined]) {
    const inRole = lines.filter((l) => l.kit_role === role);
    if (inRole.length > 0) groups.push({ role, lines: inRole });
  }
  return groups;
}

/** A cheaper in-stock product for the same role, priced from a get_product result. */
export interface Alternative {
  product_id: string;
  title: string;
  sku: string;
  variant_title: string;
  /** The variant's price in the basket's currency, exactly as returned. */
  price: Money;
}

export interface AlternativesState {
  role: KitRole;
  /** The line a swap would replace: the dearest line in the role. */
  replaces: BasketLine;
  status: "loading" | "done" | "error";
  items: Alternative[];
}

export interface BasketViewState {
  canCallTools: boolean;
  /** Host can open links (for checkout). */
  canOpenLinks: boolean;
  budget?: Money | undefined;
  /** The shopper's budget input as typed, kept when re-rendering. */
  budgetInput?: string;
  /** Typed budget couldn't be read. */
  budgetInvalid?: boolean;
  alternatives?: AlternativesState | undefined;
}

export type BudgetStatus =
  | { kind: "none" }
  | { kind: "under"; spare: Money }
  | { kind: "over"; over: Money; role: RoleGroup | undefined };

/** Role whose lines cost the most in total (ties: earlier in KIT_ROLES). Only roles that are set count. */
export function dearestRole(lines: readonly BasketLine[]): RoleGroup | undefined {
  let best: { group: RoleGroup; minor: number } | undefined;
  for (const group of groupByRole(lines)) {
    if (!group.role) continue;
    const minor = group.lines.reduce((sum, l) => sum + (toMinorUnits(l.line_total.amount) ?? 0), 0);
    if (!best || minor > best.minor) best = { group, minor };
  }
  return best?.group;
}

/** The dearest single line in a group, by unit price. */
export function dearestLine(group: RoleGroup): BasketLine | undefined {
  return group.lines.reduce<BasketLine | undefined>(
    (a, b) => (!a || (compareMoney(b.unit_price, a.unit_price) ?? 0) > 0 ? b : a),
    undefined,
  );
}

export function budgetStatus(basket: Basket, budget: Money | undefined): BudgetStatus {
  if (!budget || budget.currency !== basket.currency) return { kind: "none" };
  const diff = compareMoney(basket.total, budget);
  if (diff === undefined) return { kind: "none" };
  if (diff <= 0) return { kind: "under", spare: { amount: fromMinorUnits(-diff), currency: budget.currency } };
  return {
    kind: "over",
    over: { amount: fromMinorUnits(diff), currency: budget.currency },
    role: dearestRole(basket.lines),
  };
}

function warningsFor(basket: Basket, sku: string): Basket["warnings"] {
  return basket.warnings.filter((w) => w.sku === sku);
}

function renderLine(basket: Basket, line: BasketLine, state: BasketViewState): SafeHtml {
  const id = `qty-${line.sku}`;
  const warnings = warningsFor(basket, line.sku);
  return html`<li class="basket-line" data-sku="${line.sku}">
  <div class="line-main">
    <p class="line-title">${line.title}</p>
    <p class="line-variant">${line.variant_title} · <span data-price>${formatMoney(line.unit_price)}</span> each ${line.in_stock ? "" : stockBadge(false)}</p>
    ${warnings.length > 0 ? html`<ul class="line-warnings" role="list">${warnings.map((w) => html`<li class="warning">${w.message}</li>`)}</ul>` : ""}
  </div>
  <div class="line-side">
    ${
      state.canCallTools
        ? html`<label class="field" for="${id}">Quantity<span class="visually-hidden"> of ${line.title}, ${line.variant_title}</span>
      <input id="${id}" type="number" inputmode="numeric" min="0" max="10" step="1" value="${line.quantity}" data-qty data-sku="${line.sku}" data-current="${line.quantity}">
    </label>
    <button type="button" class="button button-secondary button-small" data-remove="${line.sku}">Remove<span class="visually-hidden"> ${line.title}, ${line.variant_title}</span></button>`
        : html`<span class="line-qty">× ${line.quantity}</span>`
    }
    <span class="line-total price" data-price>${formatMoney(line.line_total)}</span>
  </div>
</li>`;
}

function renderGroup(basket: Basket, group: RoleGroup, state: BasketViewState): SafeHtml {
  const headingId = `role-${group.role ?? "other"}`;
  return html`<section class="basket-group" aria-labelledby="${headingId}">
  <h2 id="${headingId}">${roleLabel(group.role)}</h2>
  <ul class="basket-lines" role="list">${group.lines.map((l) => renderLine(basket, l, state))}</ul>
</section>`;
}

function renderAlternatives(alt: AlternativesState): SafeHtml {
  const heading = html`<h3 id="alt-heading">Cheaper ${roleLabel(alt.role).toLowerCase()} in stock</h3>`;
  if (alt.status === "loading")
    return html`<div class="alternatives" aria-labelledby="alt-heading" aria-busy="true">${heading}<p class="hint">Looking…</p></div>`;
  if (alt.status === "error")
    return html`<div class="alternatives" aria-labelledby="alt-heading">${heading}<p class="hint">Couldn't load alternatives.</p></div>`;
  if (alt.items.length === 0) {
    return html`<div class="alternatives" aria-labelledby="alt-heading">${heading}<p class="hint">Nothing cheaper in stock for ${roleLabel(alt.role).toLowerCase()}.</p></div>`;
  }
  return html`<div class="alternatives" aria-labelledby="alt-heading">${heading}
  <p class="hint">Instead of ${alt.replaces.title} (<span data-price>${formatMoney(alt.replaces.unit_price)}</span>):</p>
  <ul class="alt-list" role="list">${alt.items.map(
    (a) => html`<li class="alt-item">
    <span><span class="alt-title">${a.title}</span>, ${a.variant_title} · <span class="price" data-price>${formatMoney(a.price)}</span></span>
    <button type="button" class="button button-secondary button-small" data-swap="${a.sku}" data-replaces="${alt.replaces.sku}">Swap<span class="visually-hidden"> ${alt.replaces.title} for ${a.title}, ${a.variant_title}</span></button>
  </li>`,
  )}</ul>
</div>`;
}

function renderBudget(basket: Basket, state: BasketViewState): SafeHtml {
  const status = budgetStatus(basket, state.budget);
  let message: SafeHtml = html``;
  if (state.budgetInvalid) {
    message = html`<p class="text-out">Enter an amount, such as 400 or 400.00.</p>`;
  } else if (status.kind === "under" && state.budget) {
    message = html`<p class="text-ok budget-under">Within budget: <span data-price>${formatMoney(basket.total)}</span> of <span data-price>${formatMoney(state.budget)}</span>, <span data-price>${formatMoney(status.spare)}</span> to spare.</p>`;
  } else if (status.kind === "over" && state.budget) {
    message = html`<p class="text-out budget-over">Over budget by <span data-price>${formatMoney(status.over)}</span>: <span data-price>${formatMoney(basket.total)}</span> against <span data-price>${formatMoney(state.budget)}</span>.${status.role ? ` ${roleLabel(status.role.role)} costs the most.` : ""}</p>`;
  }
  return html`<section class="card-section budget" aria-labelledby="budget-heading">
  <h2 id="budget-heading">Budget</h2>
  <div class="availability-form" role="group" aria-labelledby="budget-heading">
    <label class="field" for="budget">Budget (${basket.currency})
      <input id="budget" type="text" inputmode="decimal" autocomplete="off" size="8" value="${state.budgetInput ?? ""}" ${state.budgetInvalid ? html`aria-invalid="true"` : ""}>
    </label>
    <button type="button" id="check-budget" class="button button-secondary">Check budget</button>
  </div>
  <div id="budget-result" role="status" aria-live="polite">${message}</div>
  ${status.kind === "over" && state.alternatives && state.canCallTools ? renderAlternatives(state.alternatives) : ""}
</section>`;
}

export function renderBasket(basket: Basket, state: BasketViewState): SafeHtml {
  const general = basket.warnings.filter((w) => !w.sku || !basket.lines.some((l) => l.sku === w.sku));
  const count = basket.lines.reduce((n, l) => n + l.quantity, 0);
  return html`<article class="basket" aria-labelledby="basket-title">
  <header class="basket-head">
    <h1 id="basket-title" class="card-title" tabindex="-1">Your basket</h1>
    <p class="hint">${count} ${count === 1 ? "item" : "items"} · Delivering to ${countryName(basket.ship_to_country)}${basket.arrive_by ? ` · Needed by ${formatDate(basket.arrive_by)}` : ""}</p>
  </header>
  ${general.length > 0 ? html`<ul class="basket-warnings" role="list" aria-label="Basket warnings">${general.map((w) => html`<li class="warning">${w.message}</li>`)}</ul>` : ""}
  ${
    basket.lines.length === 0
      ? html`<p class="empty">The basket is empty.</p>`
      : groupByRole(basket.lines).map((g) => renderGroup(basket, g, state))
  }
  <dl class="basket-totals">
    <div><dt>Subtotal</dt><dd data-price>${formatMoney(basket.subtotal)}</dd></div>
    <div><dt>Delivery</dt><dd>${
      basket.shipping
        ? html`<span data-price>${formatMoney(basket.shipping.price)}</span> <span class="hint">${basket.shipping.service}, arrives ${formatArrival(basket.shipping.estimated_arrival)}</span>`
        : html`<span class="text-out">No option delivers every item</span>`
    }</dd></div>
    <div class="basket-total"><dt>Total</dt><dd class="price" data-price>${formatMoney(basket.total)}</dd></div>
  </dl>
  ${basket.lines.length > 0 ? renderBudget(basket, state) : ""}
  ${
    state.canCallTools && basket.lines.length > 0
      ? html`<div class="basket-actions">
    <button type="button" id="checkout" class="button">Go to checkout</button>
    <p class="hint">Demo store: the checkout page places no order and takes no payment.</p>
  </div>`
      : ""
  }
  <div id="basket-status" class="basket-status" role="status" aria-live="polite"></div>
</article>`;
}

/** Expired, tampered or missing baskets. BASKET_EXPIRED gets a plain-language explanation. */
export function renderBasketError(error: ToolError | undefined): SafeHtml {
  if (error?.error.code === "BASKET_EXPIRED") {
    return html`<div class="basket basket-expired" role="alert">
  <h1 class="card-title">This basket has expired</h1>
  <p>Baskets are kept for 24 hours. Ask to start a new one and add the items again.</p>
</div>`;
  }
  return renderToolError(error);
}
