"use client";
import { useState } from "react";
import { OrderBy } from "@/components/order-by";
import { addToBag } from "@/lib/bag";
import type { Dispatch } from "@/lib/dispatch";
import { href } from "@/lib/paths";

interface V {
  sku: string;
  title: string;
  stock: number;
}

export function Purchase({
  id,
  variants,
  rules,
  extraDays,
}: {
  id: string;
  variants: V[];
  rules: Dispatch;
  extraDays: number;
}) {
  const first = variants.find((v) => v.stock > 0) ?? variants[0];
  const [sku, setSku] = useState(first?.sku ?? "");
  const [added, setAdded] = useState(false);
  const v = variants.find((x) => x.sku === sku);
  const many = variants.length > 1;
  return (
    <>
      {many ? (
        <fieldset className="options">
          <legend className="visually-hidden">Choose an option</legend>
          {variants.map((x) => (
            <button
              key={x.sku}
              type="button"
              className="option"
              aria-pressed={x.sku === sku}
              data-out={x.stock === 0}
              onClick={() => setSku(x.sku)}
            >
              {x.title}
              {x.stock === 0 ? <span className="visually-hidden"> (sold out)</span> : null}
            </button>
          ))}
        </fieldset>
      ) : null}
      <p className="stock">
        <span
          className={`dot${!v || v.stock === 0 ? " dot-out" : v.stock <= 3 ? " dot-low" : ""}`}
          aria-hidden="true"
        />
        {!v || v.stock === 0 ? "Sold out" : v.stock <= 3 ? `Only ${v.stock} left` : "In stock"}
        {v && v.stock > 0 ? (
          <span data-gate-cap="stock-and-shipping">
            {" · "}
            <OrderBy rules={rules} extraDays={extraDays} compact />
          </span>
        ) : null}
      </p>
      <p data-gate-cap="basket-handoff">
        {added ? (
          <a className="btn" href={href("/bag")}>
            Added: view bag
          </a>
        ) : (
          <button
            type="button"
            className="btn"
            disabled={!v || v.stock === 0}
            onClick={() => {
              addToBag(id, sku);
              setAdded(true);
            }}
          >
            {!v || v.stock === 0 ? "Sold out" : "Add to bag"}
          </button>
        )}
      </p>
    </>
  );
}
