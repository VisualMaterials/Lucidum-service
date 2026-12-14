"use client";
import { useEffect, useMemo, useState } from "react";
import { FigLeaf } from "@/components/icons";
import { href } from "@/lib/paths";
import type { SearchEntry } from "@/lib/site";

export function SearchClient({ index }: { index: SearchEntry[] }) {
  const [q, setQ] = useState("");
  useEffect(() => setQ(new URLSearchParams(location.search).get("q") ?? ""), []);
  const key = q.toLowerCase().trim();
  const words = key.split(/\s+/).filter(Boolean);
  const results = useMemo(() => {
    const ws = key.split(/\s+/).filter(Boolean);
    return ws.length ? index.filter((e) => ws.every((w) => e.text.includes(w))) : [];
  }, [index, key]);
  return (
    <>
      <form
        className="searchbar"
        onSubmit={(e) => {
          e.preventDefault();
          history.replaceState(null, "", `?q=${encodeURIComponent(q)}`);
        }}
      >
        <label className="visually-hidden" htmlFor="q">
          Search the shop
        </label>
        <input
          id="q"
          type="search"
          value={q}
          placeholder="Try candle, bath, under £20…"
          onChange={(e) => setQ(e.target.value)}
        />
        <button className="btn" type="submit">
          Search
        </button>
      </form>
      <p className="count" aria-live="polite">
        {words.length
          ? `${results.length} result${results.length === 1 ? "" : "s"}`
          : "Search by name, scent, skin type or who it's for."}
      </p>
      <div className="grid">
        {results.map((e) => (
          <a key={e.id} className="card" href={href(`/products/${e.id}`)}>
            <span className="card-media">
              {e.img ? (
                <img src={e.img} alt={e.title} width={480} height={600} loading="lazy" />
              ) : (
                <span
                  className={`placeholder tint-${e.category === "beauty" ? "peony" : e.category === "gifts" ? "butter" : "pistachio"}`}
                >
                  <span className="ph-name">{e.title.split(",")[0]}</span>
                  <FigLeaf className="ph-leaf" />
                  <span className="ph-note">Photograph to come</span>
                </span>
              )}
            </span>
            <span className="card-title">{e.title}</span>
            <span className="card-meta">
              <span>{e.sub}</span>
              <span className="price">£{e.price}</span>
            </span>
          </a>
        ))}
      </div>
    </>
  );
}
