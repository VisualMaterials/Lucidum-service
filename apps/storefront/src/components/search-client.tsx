"use client";
import type { CatalogItem } from "@agent-ready/contracts/browser";
// Same ranking function and filters as the MCP tool `search_products` (apps/server/src/ranking.ts),
// over the same catalogue, so a shopper and an assistant see the same results.
import { rank } from "@agent-ready/server/ranking";
import { useEffect, useMemo, useState } from "react";
import type { Photo } from "@/lib/catalog";
import { countryLabel, currencyFor, formatMoney, itemStock, priceFrom } from "@/lib/format";
import { useMarket } from "./market";
import { PhotoPending } from "./product-image";

const MAX_QUERY = 200;
const EXAMPLES = ["waterproof jacket", "2-person tent", "boots for rocky paths", "warm hat"];

export function SearchClient({
  entries,
  categories,
}: {
  entries: { item: CatalogItem; photo: Photo | null }[];
  categories: { id: string; name: string }[];
}) {
  const country = useMarket();
  const currency = currencyFor(country);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [inStock, setInStock] = useState(false);
  const [shipsHere, setShipsHere] = useState(false);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    setQ((p.get("q") ?? "").slice(0, MAX_QUERY));
  }, []);

  const results = useMemo(() => {
    const pool = entries
      .map((e) => e.item)
      .filter((i) => !category || i.category === category)
      .filter((i) => !inStock || i.variants.some((v) => v.stock > 0))
      .filter((i) => !shipsHere || i.shipping.some((s) => s.country === country));
    return q.trim() ? rank(pool, q) : [];
  }, [entries, q, category, inStock, shipsHere, country]);

  const photoFor = (id: string) => entries.find((e) => e.item.id === id)?.photo ?? null;

  return (
    <div className="mt-6">
      <search>
        <form onSubmit={(e) => e.preventDefault()} className="grid gap-4">
          <label htmlFor="q" className="sr-only">
            Search the catalogue
          </label>
          <input
            id="q"
            type="search"
            value={q}
            maxLength={MAX_QUERY}
            onChange={(e) => setQ(e.target.value)}
            placeholder="What are you heading out for?"
            className="w-full h-14 px-4 text-lg bg-card border border-ink rounded-[2px] placeholder:text-ink-2"
          />
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-[15px]">
            <label className="flex items-center gap-2">
              <span className="text-ink-2">Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-9 px-2 bg-transparent border border-rule rounded-[2px]"
              >
                <option value="">All</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 min-h-11">
              <input type="checkbox" checked={inStock} onChange={(e) => setInStock(e.target.checked)} />
              In stock only
            </label>
            <label className="flex items-center gap-2 min-h-11">
              <input type="checkbox" checked={shipsHere} onChange={(e) => setShipsHere(e.target.checked)} />
              Ships to {countryLabel(country)}
            </label>
            <span className="narrow text-xs text-ink-2 ml-auto">Same results your assistant sees</span>
          </div>
        </form>
      </search>

      <div className="mt-8 rule-t" aria-live="polite">
        {!q.trim() ? (
          <div className="pt-6 text-[15px] text-ink-2">
            <p>Try one of these:</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {EXAMPLES.map((ex) => (
                <li key={ex}>
                  <button
                    type="button"
                    onClick={() => setQ(ex)}
                    className="h-11 px-3 border border-rule rounded-[2px] text-ink hover:border-ink-2"
                  >
                    {ex}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : results.length === 0 ? (
          <div className="pt-6 text-[15px]">
            <p className="font-semibold">Nothing matches "{q}".</p>
            <p className="text-ink-2 mt-1">
              Try fewer words, or browse{" "}
              {categories.map((c, i) => (
                <span key={c.id}>
                  <a href={`/c/${c.id}`} className="link">
                    {c.name.toLowerCase()}
                  </a>
                  {i < categories.length - 1 ? ", " : "."}
                </span>
              ))}
            </p>
          </div>
        ) : (
          <ol className="divide-y divide-rule">
            <li className="narrow text-xs text-ink-2 py-3">
              {results.length} {results.length === 1 ? "result" : "results"}, ranked by match
            </li>
            {results.map(({ item, score }) => {
              const photo = photoFor(item.id);
              const price = priceFrom(item, currency);
              const stock = itemStock(item);
              return (
                <li key={item.id}>
                  <a
                    href={new URL(item.url).pathname}
                    className="grid grid-cols-[72px_minmax(0,1fr)_auto] gap-4 py-4 items-center group"
                  >
                    {photo ? (
                      <img
                        src={`/photos/${item.id}/hero-${photo.widths[0]}.webp`}
                        alt=""
                        width={photo.widths[0]}
                        height={Math.round((photo.widths[0] ?? 0) * 1.25)}
                        className="w-[72px] h-auto bg-photo"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-[72px]">
                        <PhotoPending item={item} />
                      </div>
                    )}
                    <span className="min-w-0">
                      <span className="block font-semibold group-hover:text-water">{item.title}</span>
                      <span className="block text-[15px] text-ink-2 truncate">{item.description}</span>
                    </span>
                    <span className="narrow text-right text-[15px] whitespace-nowrap">
                      {price ? formatMoney(price) : ""}
                      <span className={`block text-xs ${stock === "in" ? "text-moss" : "text-alert"}`}>
                        {stock === "in" ? "In stock" : stock === "low" ? "Low stock" : "Out of stock"}
                      </span>
                      <span className="sr-only">Match score {score}</span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
