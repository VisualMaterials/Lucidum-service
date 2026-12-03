"use client";
// Where a real shop sells: size, stock, price, delivery, and the demo notice in place of "Add to bag".
// Everything shown comes from the catalogue item passed in.
import type { CatalogItem } from "@agent-ready/contracts/browser";
import { useState } from "react";
import { countryLabel, currencyFor, formatMoney, priceIn, stockLabel, stockState, variantLabel } from "@/lib/format";
import { SurveyMark } from "./icons";
import { useMarket } from "./market";
import { TryMcpButton } from "./try-mcp-button";

const STATE_CLASS = { in: "text-moss", low: "text-alert", out: "text-alert" } as const;

export function Purchase({ item }: { item: CatalogItem }) {
  const country = useMarket();
  const currency = currencyFor(country);
  const firstInStock = Math.max(
    0,
    item.variants.findIndex((v) => v.stock > 0),
  );
  const [selected, setSelected] = useState(firstInStock);
  const variant = item.variants[selected] ?? item.variants[0];
  if (!variant) return null;
  const price = priceIn(variant, currency);
  const options = item.shipping.filter((s) => s.country === country);
  const shipsTo = [...new Set(item.shipping.map((s) => s.country))];
  const single = item.variants.length === 1;
  const optionName = Object.keys(variant.options)[0] ?? "option";
  const state = stockState(variant.stock);
  const others = item.variants.filter((v) => v !== variant && v.stock > 0).map(variantLabel);

  return (
    <div className="grid gap-6">
      <p className="text-2xl font-semibold tracking-tight fade-swap" aria-live="polite">
        {price ? formatMoney(price) : `Not sold in ${currency}`}
      </p>

      {!single && (
        <fieldset>
          <legend className="narrow text-xs text-ink-2 mb-2">
            {optionName.charAt(0).toUpperCase() + optionName.slice(1).replace(/_/g, " ")}
          </legend>
          <div className="flex flex-wrap gap-2">
            {item.variants.map((v, i) => {
              const on = i === selected;
              const out = v.stock === 0;
              return (
                <button
                  key={v.sku}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setSelected(i)}
                  className={`min-w-11 h-11 px-3 rounded-[2px] text-[15px] transition-[border-color,box-shadow] duration-[120ms] ${
                    on ? "border-2 border-water" : "border border-rule hover:border-ink-2"
                  } ${out ? "text-ink-2 line-through decoration-1" : ""}`}
                >
                  {variantLabel(v)}
                  {out && <span className="sr-only"> (out of stock)</span>}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      <p className={`fade-swap text-[15px] ${STATE_CLASS[state]}`} aria-live="polite">
        {single ? stockLabel(variant.stock) : `${stockLabel(variant.stock)} in ${variantLabel(variant)}.`}
        {state === "out" && others.length > 0 && <span className="text-ink-2"> {others.join(", ")} in stock.</span>}
      </p>

      <div className="bg-card border-[1.5px] border-ink p-4 grid grid-cols-[28px_minmax(0,1fr)] gap-3">
        <SurveyMark className="w-7 h-7 text-ink" />
        <div className="grid gap-2">
          <p className="font-semibold leading-snug">This is a demo store, so nothing is for sale.</p>
          <TryMcpButton
            demo={
              item.id === "nf-001" ? "size" : item.id === "nf-005" ? "boot" : item.id === "nf-010" ? "ship" : "jacket"
            }
            ask={`Tell me about the ${item.title}: sizes, stock, and delivery to me.`}
            className="notice-ask"
          >
            Ask your assistant about the {item.title}
          </TryMcpButton>
          <p className="narrow text-xs text-ink-2">It sees the same sizes, stock and prices as this page.</p>
        </div>
      </div>

      <section aria-labelledby="delivery-h" className="rule-t pt-4">
        <h2 id="delivery-h" className="narrow text-xs text-ink-2 font-medium tracking-normal mb-2">
          Delivery to {countryLabel(country)}
        </h2>
        {options.length ? (
          <ul className="grid gap-1 text-[15px]">
            {options.map((o) => (
              <li key={o.service} className="flex justify-between gap-4 rule-b pb-1">
                <span>
                  {o.service}, {o.min_days === o.max_days ? `${o.min_days} day` : `${o.min_days}–${o.max_days} days`}
                </span>
                <span className="narrow whitespace-nowrap">{formatMoney(o.price)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px]">
            Doesn't ship to {countryLabel(country)}. Ships to {shipsTo.map(countryLabel).join(", ")}.
          </p>
        )}
      </section>
    </div>
  );
}
