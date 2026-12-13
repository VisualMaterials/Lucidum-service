"use client";
// The store's own checkout page, opened from the link an assistant gets from `start_checkout`.
// It shows the basket the assistant built, read from GET /api/basket (same origin), and the demo
// notice. Deliberately no form: it collects no names, addresses or card details.
import type { Basket } from "@agent-ready/contracts/browser";
import { useEffect, useState } from "react";
import { countryLabel, formatMoney } from "@/lib/format";
import { SurveyMark } from "./icons";

/** Where the basket API lives. Empty: this origin (production). Set for a storefront dev server. */
const API_ORIGIN = process.env.NEXT_PUBLIC_BASKET_API_ORIGIN ?? "";
const MAX_HANDLE = 2048;

type State =
  | { kind: "loading" }
  | { kind: "none" }
  | { kind: "error"; message: string }
  | { kind: "ready"; basket: Basket };

const longDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });

const expiry = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "long",
    day: "numeric",
    month: "long",
  });

export function CheckoutClient() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("basket") ?? "";
    if (!id) return setState({ kind: "none" });
    if (id.length > MAX_HANDLE) return setState({ kind: "error", message: "This basket link is not valid." });
    const controller = new AbortController();
    fetch(`${API_ORIGIN}/api/basket?basket=${encodeURIComponent(id)}`, { signal: controller.signal })
      .then(async (res) => {
        const body = (await res.json()) as { basket?: Basket; error?: { message?: string } };
        if (res.ok && body.basket) setState({ kind: "ready", basket: body.basket });
        else setState({ kind: "error", message: body.error?.message ?? "This basket could not be loaded." });
      })
      .catch((e: unknown) => {
        if ((e as { name?: string }).name !== "AbortError") {
          setState({ kind: "error", message: "This basket could not be loaded. Try again shortly." });
        }
      });
    return () => controller.abort();
  }, []);

  return (
    <div className="mt-6 grid gap-8 md:grid-cols-[minmax(0,1fr)_22rem] items-start">
      <section aria-labelledby="basket-h" aria-busy={state.kind === "loading"}>
        <h2 id="basket-h" className="text-xl">
          Your basket
        </h2>
        <div aria-live="polite">
          {state.kind === "loading" && <p className="mt-4 text-ink-2">Loading your basket…</p>}
          {state.kind === "none" && (
            <p className="mt-4 max-w-[52ch]">
              No basket here yet. Add something to your bag, or ask your assistant to build a basket from the Northfield
              catalogue and open the checkout link it gives you.
            </p>
          )}
          {state.kind === "error" && (
            <p className="mt-4 max-w-[52ch] text-alert" data-testid="checkout-error">
              {state.message}
            </p>
          )}
          {state.kind === "ready" && <BasketView basket={state.basket} />}
        </div>
      </section>

      <aside
        aria-labelledby="demo-h"
        className="order-first md:order-none bg-band border-[1.5px] border-ink p-4 grid grid-cols-[28px_minmax(0,1fr)] gap-3"
        data-testid="demo-panel"
      >
        <SurveyMark className="w-7 h-7 text-ink" />
        <div className="grid gap-2">
          <h2 id="demo-h" className="font-medium leading-snug text-base">
            Demo store: no order is placed and no payment is taken.
          </h2>
          <p className="text-[15px] text-ink-2">
            Northfield Outdoor is fictional. A real shop would take your delivery and payment details here, on its own
            site. This page only shows your basket, built on this site or by your assistant, with today's prices, stock
            and delivery dates.
          </p>
        </div>
      </aside>
    </div>
  );
}

function BasketView({ basket }: { basket: Basket }) {
  if (basket.lines.length === 0) return <p className="mt-4">This basket is empty.</p>;
  return (
    <div className="mt-4 grid gap-6">
      <ul className="grid">
        {basket.lines.map((l) => (
          <li key={l.sku} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 rule-b py-3">
            <a className="link font-medium" href={`/products/${encodeURIComponent(l.product_id)}`}>
              {l.title}
            </a>
            <span className="narrow whitespace-nowrap text-right">{formatMoney(l.line_total)}</span>
            <span className="text-[15px] text-ink-2">
              {l.variant_title} · {l.quantity} × {formatMoney(l.unit_price)}
              {!l.in_stock && <span className="text-alert"> · Not enough in stock</span>}
            </span>
          </li>
        ))}
      </ul>

      {basket.warnings.length > 0 && (
        <ul className="grid gap-1 text-[15px] text-alert" aria-label="Basket warnings">
          {basket.warnings.map((w) => (
            <li key={`${w.code}-${w.sku ?? ""}`}>{w.message}</li>
          ))}
        </ul>
      )}

      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-y-2 text-[17px] max-w-md">
        <dt>Subtotal</dt>
        <dd className="narrow text-right pl-4">{formatMoney(basket.subtotal)}</dd>
        <dt>
          Delivery to {countryLabel(basket.ship_to_country)}
          {basket.shipping && (
            <span className="block text-[15px] text-ink-2">
              {basket.shipping.service}, arrives{" "}
              {basket.shipping.estimated_arrival.earliest === basket.shipping.estimated_arrival.latest
                ? longDate(basket.shipping.estimated_arrival.earliest)
                : `${longDate(basket.shipping.estimated_arrival.earliest)} to ${longDate(basket.shipping.estimated_arrival.latest)}`}
            </span>
          )}
        </dt>
        <dd className="narrow text-right pl-4">
          {basket.shipping ? formatMoney(basket.shipping.price) : "Not available"}
        </dd>
        <dt className="font-medium rule-t pt-2">Total</dt>
        <dd className="narrow font-medium text-right rule-t pt-2 pl-4" data-testid="checkout-total">
          {formatMoney(basket.total)}
        </dd>
      </dl>
      {basket.arrive_by && <p className="text-[15px] text-ink-2">Needed by {longDate(basket.arrive_by)}.</p>}
      <p className="narrow text-xs text-ink-2">This basket link expires at {expiry(basket.expires_at)} UK time.</p>
    </div>
  );
}
