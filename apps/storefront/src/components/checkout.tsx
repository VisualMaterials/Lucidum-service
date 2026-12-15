"use client";
// The store's own checkout page, opened from the link an assistant gets from `start_checkout`.
// It shows the basket the assistant built, read from GET /api/basket (same origin), and the demo
// notice. Deliberately no form: it collects no names, addresses or card details.
import type { Basket } from "@agent-ready/contracts/browser";
import { useEffect, useState } from "react";
import { arrivalRange } from "@/lib/delivery";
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
    <div className="co">
      <section aria-labelledby="basket-h" aria-busy={state.kind === "loading"} className="co-main">
        <h2 id="basket-h" className="co-h">
          Your order
        </h2>
        <div aria-live="polite">
          {state.kind === "loading" && <p className="co-msg">Loading your basket…</p>}
          {state.kind === "none" && (
            <p className="co-msg">
              No basket here yet. Add something to your bag, or ask your assistant to build a basket from the Northfield
              catalogue and open the checkout link it gives you.
            </p>
          )}
          {state.kind === "error" && (
            <p className="co-msg text-alert" data-testid="checkout-error">
              {state.message}
            </p>
          )}
          {state.kind === "ready" && <BasketView basket={state.basket} />}
        </div>
      </section>

      <aside className="co-side" aria-label="Order summary">
        {state.kind === "ready" && state.basket.lines.length > 0 && <Summary basket={state.basket} />}
        <div className="co-demo" data-testid="demo-panel">
          <SurveyMark className="co-mark" />
          <div>
            <h2 className="co-demo-h">Demo store: no order is placed and no payment is taken.</h2>
            <p>
              Northfield Outdoor is fictional. A real shop would take your delivery and payment details here, on its own
              site. This page only shows your basket, built on this site or by your assistant, with today's prices,
              stock and delivery dates.
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}

function BasketView({ basket }: { basket: Basket }) {
  if (basket.lines.length === 0) return <p className="co-msg">This basket is empty.</p>;
  return (
    <>
      <ul className="bag-lines co-lines">
        {basket.lines.map((l) => (
          <li key={l.sku} className="bag-line">
            <span className="bag-img">
              <img src={`/photos/${encodeURIComponent(l.product_id)}/hero-640.webp`} alt="" width={96} height={120} />
            </span>
            <div className="bag-info">
              <a className="bag-name" href={`/products/${encodeURIComponent(l.product_id)}`}>
                {l.title}
              </a>
              <span className="bag-var">
                {l.variant_title}, {l.quantity} × {formatMoney(l.unit_price)}
              </span>
              {!l.in_stock && <span className="bag-warn">Not enough in stock</span>}
            </div>
            <span className="bag-price">{formatMoney(l.line_total)}</span>
          </li>
        ))}
      </ul>
      {basket.warnings.length > 0 && (
        <ul className="bag-warns" aria-label="Basket warnings">
          {basket.warnings.map((w) => (
            <li key={`${w.code}-${w.sku ?? ""}`}>{w.message}</li>
          ))}
        </ul>
      )}
      <p className="co-same">
        The same basket your assistant sees: its <code>get_basket</code> returns these lines, prices and dates.
      </p>
    </>
  );
}

function Summary({ basket }: { basket: Basket }) {
  const ship = basket.shipping;
  return (
    <div className="co-sum">
      <dl className="bag-sum">
        <dt>Subtotal</dt>
        <dd>{formatMoney(basket.subtotal)}</dd>
        <dt>
          Delivery to {countryLabel(basket.ship_to_country)}
          {ship && (
            <span className="bag-when">
              {ship.service}, arrives {arrivalRange(ship.estimated_arrival.earliest, ship.estimated_arrival.latest)}
            </span>
          )}
        </dt>
        <dd>{ship ? formatMoney(ship.price) : "Not available"}</dd>
        <dt className="bag-total">Total</dt>
        <dd className="bag-total" data-testid="checkout-total">
          {formatMoney(basket.total)}
        </dd>
      </dl>
      {basket.arrive_by && <p className="co-note">Needed by {longDate(basket.arrive_by)}.</p>}
      <p className="co-note">This basket link expires at {expiry(basket.expires_at)} UK time.</p>
    </div>
  );
}
