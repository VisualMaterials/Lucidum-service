"use client";
// The header's behaviour: over the fell hero it is transparent and lies on top of it; once the page
// scrolls (or anywhere else) it is canvas with a hairline. The fell hero reads data-over to lay itself out.
import { rank } from "@agent-ready/server/ranking";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { DEFAULT_COUNTRY } from "@/lib/format";
import { AskInstead } from "./ask-instead";
import { OnwardMark, SearchMark } from "./icons";
import { useMarket } from "./market";
import { ProductCard } from "./product-card";
import type { ShopEntry } from "./shop-browser";

export function HeaderBar({ children }: { children: ReactNode }) {
  const path = usePathname();
  const over = path === "/";
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (!over) return;
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [over]);

  return (
    <header className="site-head" data-over={over ? "true" : "false"} data-solid={!over || scrolled ? "true" : "false"}>
      <div className="head-row">{children}</div>
    </header>
  );
}

/** Small screens: a link to the search page, which focuses its own field. Sits beside the menu button. */
export function SearchLink() {
  const country = useMarket();
  return (
    <a href={country === DEFAULT_COUNTRY ? "/search" : `/search?m=${country}`} className="head-act head-search-m">
      <SearchMark className="ico" />
      <span className="sr-only">Search</span>
    </a>
  );
}

/**
 * The header search (spec §4.4.4). A plain GET form to the search page, so it works without JavaScript;
 * with it, typing opens an overlay of instant results ranked by search_products' own function, the
 * matching categories, and "Ask your assistant instead" with the query prefilled.
 */
export function HeaderSearch() {
  const country = useMarket();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const loading = useRef(false);
  const box = useRef<HTMLElement>(null);
  const panelId = useId();

  const load = () => {
    if (index || loading.current) return;
    loading.current = true;
    fetch("/search-index.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: SearchIndex) => setIndex(d))
      .catch(() => {
        loading.current = false; // try again on the next focus; the form still submits to /search
      });
  };

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const query = q.trim();
  const hits = useMemo(
    () =>
      index && query
        ? rank(
            index.entries.map((e) => e.item),
            query,
          )
        : [],
    [index, query],
  );
  const byId = useMemo(() => new Map(index?.entries.map((e) => [e.item.id, e]) ?? []), [index]);
  const cats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const h of hits) counts.set(h.item.category, (counts.get(h.item.category) ?? 0) + 1);
    return (index?.categories ?? []).filter((c) => counts.has(c.id)).map((c) => ({ ...c, n: counts.get(c.id) ?? 0 }));
  }, [hits, index]);
  const show = open && query.length > 0;
  const toSearch = (extra = "") => {
    const p = new URLSearchParams({ q: query });
    if (country !== DEFAULT_COUNTRY) p.set("m", country);
    return `/search?${p.toString()}${extra}`;
  };

  return (
    <search
      ref={box}
      className="head-search"
      onKeyDown={(e) => {
        if (e.key === "Escape" && show) {
          setOpen(false);
          box.current?.querySelector("input")?.focus();
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <form action="/search" method="get">
        <label htmlFor="head-q" className="sr-only">
          Search the store
        </label>
        <SearchMark className="ico" />
        <input
          id="head-q"
          name="q"
          type="search"
          placeholder="Search"
          autoComplete="off"
          enterKeyHint="search"
          value={q}
          maxLength={200}
          aria-controls={panelId}
          onFocus={() => {
            load();
            setOpen(true);
          }}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
        />
        {country !== DEFAULT_COUNTRY && <input type="hidden" name="m" value={country} />}
      </form>

      <section id={panelId} className="so" hidden={!show} aria-label="Search suggestions">
        {show && (
          <div className="so-in wrap">
            <div className="so-products">
              <p className="so-h" aria-live="polite">
                {!index
                  ? "Searching…"
                  : hits.length
                    ? `${hits.length} ${hits.length === 1 ? "product" : "products"}`
                    : `Nothing matches "${query}"`}
              </p>
              {hits.length > 0 && (
                <ul className="so-grid">
                  {hits.slice(0, 4).map(({ item }) => {
                    const e = byId.get(item.id);
                    return e ? (
                      <li key={item.id}>
                        <ProductCard
                          item={item}
                          photos={e.photos}
                          href={e.path}
                          sizes="(min-width: 1024px) 15vw, 40vw"
                        />
                      </li>
                    ) : null;
                  })}
                </ul>
              )}
              {hits.length > 4 && (
                <a href={toSearch()} className="quiet so-all">
                  See all {hits.length} results
                  <OnwardMark className="onward" />
                </a>
              )}
            </div>
            <div className="so-side">
              {cats.length > 0 && (
                <>
                  <p className="so-h">Categories</p>
                  <ul className="so-cats">
                    {cats.map((c) => (
                      <li key={c.id}>
                        <a href={`/c/${c.id}${country !== DEFAULT_COUNTRY ? `?m=${country}` : ""}`} className="quiet">
                          {c.name} <span className="n">{c.n}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <AskInstead query={query} compact />
            </div>
          </div>
        )}
      </section>
    </search>
  );
}

interface SearchIndex {
  entries: ShopEntry[];
  categories: { id: string; name: string }[];
}
