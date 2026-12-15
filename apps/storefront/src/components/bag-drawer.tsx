"use client";
// The bag drawer (spec §5.4, §6.2, §6.8): slides in after Add to bag and from the header's Bag. It shows
// the shared demo basket as the server holds it now (lines, delivery, totals), lets the shopper change
// quantities, and hands the same basket on: to the store's checkout page, or to their assistant with
// the basket handle in the first message, so it carries on with get_basket and start_checkout.
import type { Basket } from "@agent-ready/contracts/browser";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { BagError, bagHref, forgetBag, getBag, onOpenBag, setLine, useBag } from "@/lib/bag";
import { arrivalRange } from "@/lib/delivery";
import { countryLabel, formatMoney } from "@/lib/format";
import { bagPrompt, chatUrl } from "@/lib/prompts";
import { CloseMark } from "./icons";
import { MarketLink, useMarket } from "./market";

type State =
  | { kind: "loading" }
  | { kind: "empty" }
  | { kind: "error"; message: string }
  | { kind: "ready"; basket: Basket };

export function BagDrawer() {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const country = useMarket();
  const bag = useBag(country);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const load = useCallback(
    async (id: string | undefined) => {
      if (!id) return setState({ kind: "empty" });
      setState((s) => (s.kind === "ready" ? s : { kind: "loading" }));
      try {
        const basket = await getBag(id);
        setState(basket.lines.length ? { kind: "ready", basket } : { kind: "empty" });
      } catch (e) {
        if (e instanceof BagError && (e.code === "BASKET_EXPIRED" || e.code === "INVALID_INPUT")) {
          forgetBag(country);
          return setState({ kind: "empty" });
        }
        setState({ kind: "error", message: e instanceof BagError ? e.message : "Your bag couldn't be loaded." });
      }
    },
    [country],
  );

  // Opened from anywhere: with the basket when the caller has it (just added), otherwise fetched fresh.
  useEffect(
    () =>
      onOpenBag((basket) => {
        setNote("");
        if (basket) setState(basket.lines.length ? { kind: "ready", basket } : { kind: "empty" });
        else void load(bag?.id);
        if (!ref.current?.open) ref.current?.showModal();
      }),
    [bag?.id, load],
  );

  const close = () => ref.current?.close();

  const change = async (sku: string, title: string, quantity: number) => {
    if (state.kind !== "ready") return;
    setBusy(sku);
    try {
      const basket = await setLine(state.basket.basket_id, sku, quantity);
      setState(basket.lines.length ? { kind: "ready", basket } : { kind: "empty" });
      setNote(quantity === 0 ? `Removed ${title}.` : `${title}: quantity ${quantity}.`);
    } catch (e) {
      setNote(e instanceof BagError ? e.message : "Your bag couldn't be updated. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const count = state.kind === "ready" ? state.basket.lines.reduce((n, l) => n + l.quantity, 0) : 0;

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes a modal dialog natively; this is the backdrop click
    <dialog
      ref={ref}
      className="drawer bag"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
      }}
    >
      <div className="dr-head">
        <h2 id={titleId}>Your bag{count > 0 && <span className="bag-count"> ({count})</span>}</h2>
        <button type="button" className="head-act" onClick={close}>
          <CloseMark className="ico" />
          <span className="sr-only">Close bag</span>
        </button>
      </div>

      <div className="dr-body" aria-busy={state.kind === "loading"}>
        <p className="sr-only" aria-live="polite">
          {note}
        </p>
        {state.kind === "loading" && <p className="bag-msg">Loading your bag…</p>}
        {state.kind === "empty" && (
          <div className="bag-msg">
            <p>Your bag is empty.</p>
            <p className="bag-sub">Anything you add here is also a basket your assistant can open, and the reverse.</p>
          </div>
        )}
        {state.kind === "error" && <p className="bag-msg text-alert">{state.message}</p>}
        {state.kind === "ready" && <Lines basket={state.basket} busy={busy} onChange={change} />}
      </div>

      {state.kind === "ready" && <Foot basket={state.basket} country={country} />}
    </dialog>
  );
}

function Lines({
  basket,
  busy,
  onChange,
}: {
  basket: Basket;
  busy: string | null;
  onChange: (sku: string, title: string, quantity: number) => void;
}) {
  return (
    <>
      <ul className="bag-lines">
        {basket.lines.map((l) => (
          <li key={l.sku} className="bag-line" aria-busy={busy === l.sku}>
            <MarketLink
              href={`/products/${encodeURIComponent(l.product_id)}`}
              className="bag-img"
              tabIndex={-1}
              aria-hidden="true"
            >
              <img src={`/photos/${encodeURIComponent(l.product_id)}/hero-640.webp`} alt="" width={96} height={120} />
            </MarketLink>
            <div className="bag-info">
              <MarketLink href={`/products/${encodeURIComponent(l.product_id)}`} className="bag-name">
                {l.title}
              </MarketLink>
              <span className="bag-var">{l.variant_title}</span>
              {!l.in_stock && <span className="bag-warn">Not enough in stock</span>}
              <div className="bag-qty">
                <button
                  type="button"
                  className="qty-btn"
                  disabled={busy !== null}
                  onClick={() => onChange(l.sku, l.title, l.quantity - 1)}
                  aria-label={l.quantity === 1 ? `Remove ${l.title}` : `One fewer ${l.title}`}
                >
                  −
                </button>
                <span className="qty-n">
                  <span className="sr-only">Quantity </span>
                  {l.quantity}
                </span>
                <button
                  type="button"
                  className="qty-btn"
                  disabled={busy !== null}
                  onClick={() => onChange(l.sku, l.title, l.quantity + 1)}
                  aria-label={`One more ${l.title}`}
                >
                  +
                </button>
                <button
                  type="button"
                  className="bag-rm quiet"
                  disabled={busy !== null}
                  onClick={() => onChange(l.sku, l.title, 0)}
                >
                  Remove
                </button>
              </div>
            </div>
            <span className="bag-price">{formatMoney(l.line_total)}</span>
          </li>
        ))}
      </ul>
      {basket.warnings.length > 0 && (
        <ul className="bag-warns" aria-label="Bag warnings">
          {basket.warnings.map((w) => (
            <li key={`${w.code}-${w.sku ?? ""}`}>{w.message}</li>
          ))}
        </ul>
      )}
    </>
  );
}

function Foot({ basket, country }: { basket: Basket; country: string }) {
  const place = countryLabel(country);
  const ship = basket.shipping;
  return (
    <div className="bag-foot">
      <dl className="bag-sum">
        <dt>Subtotal</dt>
        <dd>{formatMoney(basket.subtotal)}</dd>
        <dt>
          Delivery to {place}
          {ship && (
            <span className="bag-when">
              {ship.service}, arrives {arrivalRange(ship.estimated_arrival.earliest, ship.estimated_arrival.latest)}
            </span>
          )}
        </dt>
        <dd>{ship ? formatMoney(ship.price) : "Not available"}</dd>
        <dt className="bag-total">Total</dt>
        <dd className="bag-total" data-testid="bag-total">
          {formatMoney(basket.total)}
        </dd>
      </dl>
      <a className="buy-add bag-go" href={bagHref(basket.basket_id, country)}>
        Go to checkout
      </a>
      <div className="bag-hand">
        <p className="bag-hand-h">Or finish in your assistant</p>
        <p className="bag-sub">It opens this same basket, with the same prices and delivery dates.</p>
        <p className="ai-links">
          <a
            href={chatUrl("claude", bagPrompt(basket.basket_id, place, "claude"))}
            target="_blank"
            rel="noopener noreferrer"
            className="link"
          >
            Open in Claude
          </a>
          <a
            href={chatUrl("chatgpt", bagPrompt(basket.basket_id, place, "chatgpt"))}
            target="_blank"
            rel="noopener noreferrer"
            className="link"
          >
            Open in ChatGPT
          </a>
          <span className="ai-note">ChatGPT not yet tested with this store</span>
        </p>
      </div>
      <p className="bag-demo">Demo store: no order is placed and no payment is taken.</p>
    </div>
  );
}
