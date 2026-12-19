"use client";
// The buy panel (spec §4.4.12): category, title, SKU, price, sizes, stock, the delivery promise (§6.2),
// Add to bag (the shared demo basket, §9 Q2) with the assistant beside it, and returns in a line.
// Everything shown comes from the catalogue item passed in; no payment is ever taken.
import type { CatalogItem, Dispatch, SizeChart } from "@agent-ready/contracts/browser";
import { useEffect, useState } from "react";
import { addToBag, BagError, openBag, useBag } from "@/lib/bag";
import { deliveryPromise, deliveryRule, shipsToLine } from "@/lib/delivery";
import {
  categoryName,
  countryLabel,
  currencyFor,
  formatMoney,
  priceIn,
  stockLabel,
  stockState,
  variantLabel,
} from "@/lib/format";
import { MarketLink, useMarket } from "./market";
import { SizeFinder } from "./size-finder";
import { TryMcpButton } from "./try-mcp-button";

const STATE_CLASS = { in: "text-moss", low: "text-alert", out: "text-alert" } as const;
const DEMO = { "nf-001": "size", "nf-005": "boot", "nf-010": "ship" } as const;

type AddState =
  | { kind: "idle" }
  | { kind: "adding" }
  | { kind: "added"; label: string }
  | { kind: "error"; message: string };

export function Purchase({ item, dispatch, chart }: { item: CatalogItem; dispatch?: Dispatch; chart?: SizeChart }) {
  const country = useMarket();
  const currency = currencyFor(country);
  const bag = useBag(country);
  const firstInStock = Math.max(
    0,
    item.variants.findIndex((v) => v.stock > 0),
  );
  const [selected, setSelected] = useState(firstInStock);
  const [add, setAdd] = useState<AddState>({ kind: "idle" });
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []);

  const variant = item.variants[selected] ?? item.variants[0];
  if (!variant) return null;
  const price = priceIn(variant, currency);
  const single = item.variants.length === 1;
  const optionName = Object.keys(variant.options)[0] ?? "option";
  const state = stockState(variant.stock);
  const others = item.variants.filter((v) => v !== variant && v.stock > 0).map(variantLabel);
  const ships = item.shipping.some((s) => s.country === country);
  const promise = dispatch && now !== null ? deliveryPromise(item.shipping, country, dispatch, now) : undefined;
  const rows = promise?.options ?? deliveryRule(item.shipping, country);

  // Why the button can't add, in the words it shows.
  const blocked = !ships
    ? `Doesn't ship to ${countryLabel(country)}`
    : !price
      ? `Not sold in ${currency}`
      : variant.stock === 0
        ? single
          ? "Out of stock"
          : `Out of stock in ${variantLabel(variant)}`
        : undefined;

  const onAdd = async () => {
    setAdd({ kind: "adding" });
    try {
      const basket = await addToBag(country, variant.sku);
      openBag(basket);
      setAdd({ kind: "added", label: single ? item.title : `${item.title}, ${variantLabel(variant)}` });
    } catch (e) {
      setAdd({ kind: "error", message: e instanceof BagError ? e.message : "The bag couldn't be updated. Try again." });
    }
  };

  return (
    <div className="buy">
      <MarketLink href={`/c/${item.category}`} className="buy-cat quiet">
        {categoryName(item.category)}
      </MarketLink>
      <h1 className="buy-title">{item.title}</h1>
      <p className="buy-sku narrow">SKU {variant.sku}</p>
      <p className="buy-price fade-swap" aria-live="polite">
        {price ? formatMoney(price) : `Not sold in ${currency}`}
      </p>
      <p className="buy-desc">{item.description}</p>

      {!single && (
        <fieldset className="buy-sizes">
          <legend className="narrow">
            {optionName.charAt(0).toUpperCase() + optionName.slice(1).replace(/_/g, " ")}
            {item.fit && <span className="buy-fit">{item.fit.note}</span>}
          </legend>
          <div className="buy-opts">
            {item.variants.map((v, i) => {
              const out = v.stock === 0;
              return (
                <button
                  key={v.sku}
                  type="button"
                  aria-pressed={i === selected}
                  onClick={() => {
                    setSelected(i);
                    setAdd({ kind: "idle" });
                  }}
                  className={out ? "out" : undefined}
                >
                  {variantLabel(v)}
                  {out && <span className="sr-only"> (out of stock)</span>}
                </button>
              );
            })}
          </div>
          {chart && (
            <SizeFinder
              item={item}
              chart={chart}
              onPick={(sku) => {
                const i = item.variants.findIndex((v) => v.sku === sku);
                if (i >= 0) setSelected(i);
                setAdd({ kind: "idle" });
              }}
            />
          )}
        </fieldset>
      )}

      <p className={`buy-stock fade-swap ${STATE_CLASS[state]}`} aria-live="polite">
        {single ? stockLabel(variant.stock) : `${stockLabel(variant.stock)} in ${variantLabel(variant)}.`}
        {state === "out" && others.length > 0 && <span className="text-ink-2"> {others.join(", ")} in stock.</span>}
      </p>

      <section className="buy-ship" aria-labelledby="ship-h">
        <h2 id="ship-h" className="narrow">
          {rows.length
            ? promise
              ? `${promise.orderBy} for delivery to ${countryLabel(country)}`
              : `Delivery to ${countryLabel(country)}`
            : `Delivery`}
        </h2>
        {rows.length ? (
          <dl>
            {rows.map((o) => (
              <div key={o.service}>
                <dt>{o.service}</dt>
                <dd className="fade-swap">{o.arrives}</dd>
                <dd className="narrow">{formatMoney(o.price)}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>
            Doesn't ship to {countryLabel(country)}. Ships to {shipsToLine(item.shipping)}.
          </p>
        )}
      </section>

      <div className="buy-act">
        <button
          type="button"
          className="buy-add"
          onClick={() => {
            if (add.kind !== "adding") void onAdd();
          }}
          // While adding, aria-disabled rather than disabled: a disabled button drops keyboard focus, and the bag
          // drawer hands focus back to whatever opened it.
          disabled={blocked !== undefined}
          aria-disabled={add.kind === "adding" || undefined}
          aria-describedby="buy-status"
        >
          {blocked ?? (add.kind === "adding" ? "Adding…" : "Add to bag")}
        </button>
        <p id="buy-status" className="buy-status" aria-live="polite">
          {add.kind === "added" && (
            <>
              Added to your bag: {add.label}.{" "}
              {bag && (
                <button type="button" className="link" onClick={() => openBag()} aria-haspopup="dialog">
                  View bag ({bag.count})
                </button>
              )}
            </>
          )}
          {add.kind === "error" && <span className="text-alert">{add.message}</span>}
        </p>
        <TryMcpButton
          demo={DEMO[item.id as keyof typeof DEMO] ?? "jacket"}
          product={{ title: item.title, category: item.category }}
          className="notice-ask buy-ask"
        >
          Ask your assistant about this
        </TryMcpButton>
        <p className="buy-note">
          A demo store, so no payment is taken. The bag is the same demo basket your assistant builds.
        </p>
      </div>

      {item.returns_policy && <p className="buy-returns">{item.returns_policy}</p>}
    </div>
  );
}
