"use client";
import { useEffect, useState } from "react";
import { type BagLine, readBag, writeBag } from "@/lib/bag";
import { BASE, href } from "@/lib/paths";
import type { BagIndex } from "@/lib/site";
import { FigLeaf } from "./icons";

interface Money {
  amount: string;
  currency: string;
}
interface ApiBasket {
  basket_id: string;
  ship_to_country: string;
  lines: {
    sku: string;
    product_id: string;
    title: string;
    variant_title: string;
    quantity: number;
    line_total: Money;
  }[];
  subtotal: Money;
  shipping: { service: string; price: Money; estimated_arrival: { earliest: string; latest: string } } | null;
  total: Money;
  warnings: string[];
}
interface Row {
  id: string;
  sku: string;
  title: string;
  variant: string;
  qty: number;
  total: number;
}

const money = (n: number, c = "GBP") => new Intl.NumberFormat("en-GB", { style: "currency", currency: c }).format(n);

/**
 * The bag (mode "bag") or the checkout hand-off (mode "checkout"). Checkout with ?basket=<id> shows the basket an
 * assistant built, read from this site's /api/basket; otherwise it shows the bag kept in this browser.
 */
export function BagView({ index, mode }: { index: BagIndex; mode: "bag" | "checkout" }) {
  const [lines, setLines] = useState<BagLine[] | null>(null);
  const [api, setApi] = useState<ApiBasket | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = mode === "checkout" ? new URLSearchParams(location.search).get("basket") : null;
    if (id) {
      fetch(`${BASE}/api/basket?basket=${encodeURIComponent(id)}`, { cache: "no-store" })
        .then(async (r) =>
          r.ok ? setApi((await r.json()) as ApiBasket) : setError("This basket link has expired or isn't valid."),
        )
        .catch(() => setError("Couldn't load that basket just now."));
      return;
    }
    const sync = () => setLines(readBag());
    sync();
    window.addEventListener("sf:bag", sync);
    return () => window.removeEventListener("sf:bag", sync);
  }, [mode]);

  const rows: Row[] = api
    ? api.lines.map((l) => ({
        id: l.product_id,
        sku: l.sku,
        title: l.title,
        variant: l.variant_title,
        qty: l.quantity,
        total: Number(l.line_total.amount),
      }))
    : (lines ?? []).flatMap((l) => {
        const p = index[l.id];
        return p
          ? [
              {
                id: l.id,
                sku: l.sku,
                title: p.title,
                variant: p.variants[l.sku] ?? "",
                qty: l.qty,
                total: p.price * l.qty,
              },
            ]
          : [];
      });
  const currency = api?.total.currency ?? "GBP";
  const subtotal = api ? Number(api.subtotal.amount) : rows.reduce((s, r) => s + r.total, 0);
  const shipping = api ? (api.shipping ? Number(api.shipping.price.amount) : null) : rows.length ? 3.95 : 0;

  const setQty = (sku: string, qty: number) => {
    const next = (lines ?? []).map((l) => (l.sku === sku ? { ...l, qty } : l)).filter((l) => l.qty > 0);
    writeBag(next);
  };

  if (error)
    return (
      <p className="empty">
        {error} <a href={href("/")}>Back to the shop</a>
      </p>
    );
  if (!api && lines === null) return <p className="count">Loading…</p>;
  if (!rows.length) {
    return (
      <div className="empty">
        <p>Your bag is empty, but the shop isn't.</p>
        <p>
          <a className="btn" href={href("/gift-finder")}>
            Find a gift
          </a>
        </p>
      </div>
    );
  }
  return (
    <div className="bag">
      <div className="lines">
        {api ? <p className="demo-note">Your assistant put this basket together. Check it, then carry on.</p> : null}
        {rows.map((r) => {
          const p = index[r.id];
          return (
            <div className="line" key={r.sku}>
              <span className="mini">
                {p?.img ? (
                  <img src={p.img} alt="" width={96} height={120} />
                ) : (
                  <span className={`placeholder tint-${p?.tint ?? "peony"}`}>
                    <FigLeaf className="ph-leaf" />
                  </span>
                )}
              </span>
              <span>
                <a href={href(`/products/${r.id}`)}>
                  <strong>{r.title}</strong>
                </a>
                <br />
                <span className="count">
                  {r.variant && r.variant !== "One size" ? `${r.variant} · ` : ""}Qty {r.qty}
                </span>
                {!api && mode === "bag" ? (
                  <>
                    {" · "}
                    <button type="button" className="linkbtn" onClick={() => setQty(r.sku, r.qty + 1)}>
                      Add one
                    </button>
                    {" · "}
                    <button type="button" className="linkbtn" onClick={() => setQty(r.sku, r.qty - 1)}>
                      Remove one
                    </button>
                  </>
                ) : null}
              </span>
              <strong>{money(r.total, currency)}</strong>
            </div>
          );
        })}
      </div>
      <aside className="summary" aria-label="Order summary">
        <div className="row">
          <span>Subtotal</span>
          <span>{money(subtotal, currency)}</span>
        </div>
        <div className="row">
          <span>Gift wrap</span>
          <span>Free</span>
        </div>
        <div className="row">
          <span>{api?.shipping?.service ?? "UK standard delivery"}</span>
          <span>{shipping === null ? "Doesn't ship there" : money(shipping, currency)}</span>
        </div>
        {api?.shipping ? (
          <p className="count">
            Arrives{" "}
            {api.shipping.estimated_arrival.earliest === api.shipping.estimated_arrival.latest
              ? api.shipping.estimated_arrival.earliest
              : `${api.shipping.estimated_arrival.earliest} to ${api.shipping.estimated_arrival.latest}`}
          </p>
        ) : null}
        <div className="row total">
          <span>Total</span>
          <span>{money(api ? Number(api.total.amount) : subtotal + (shipping ?? 0), currency)}</span>
        </div>
        {mode === "bag" ? (
          <a className="btn" href={href("/checkout")}>
            Checkout
          </a>
        ) : (
          <button type="button" className="btn" disabled>
            Pay (demo: switched off)
          </button>
        )}
        <p className="demo-note">Demo shop: no order is placed and nothing is paid.</p>
      </aside>
    </div>
  );
}
