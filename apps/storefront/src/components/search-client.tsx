"use client";
// The search page (spec §5.4): one field, then the same toolbar, filters and grid as a category.
// Results are ranked by search_products' own function over the same catalogue (see shop-browser.tsx).
import type { Dispatch } from "@agent-ready/contracts/browser";
import { useEffect, useRef, useState } from "react";
import { AskInstead } from "./ask-instead";
import { MarketLink } from "./market";
import { ShopBrowser, type ShopEntry } from "./shop-browser";

const MAX_QUERY = 200;
const EXAMPLES = ["waterproof jacket", "2-person tent", "boots for rocky paths", "warm hat"];

export function SearchClient({
  entries,
  categories,
  dispatch,
}: {
  entries: ShopEntry[];
  categories: { id: string; name: string }[];
  dispatch?: Dispatch;
}) {
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    setQ((p.get("q") ?? "").slice(0, MAX_QUERY));
    if (!p.get("q")) input.current?.focus();
  }, []);

  const update = (next: string) => {
    setQ(next);
    const p = new URLSearchParams(window.location.search);
    if (next.trim()) p.set("q", next);
    else p.delete("q");
    const qs = p.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  };

  return (
    <>
      <search className="search-hero wrap">
        <form onSubmit={(e) => e.preventDefault()}>
          <label htmlFor="q" className="sr-only">
            Search the store
          </label>
          <input
            ref={input}
            id="q"
            type="search"
            value={q}
            maxLength={MAX_QUERY}
            onChange={(e) => update(e.target.value)}
            placeholder="What are you heading out for?"
            autoComplete="off"
            enterKeyHint="search"
          />
        </form>
      </search>

      {q.trim() ? (
        <ShopBrowser
          key="results"
          entries={entries}
          dispatch={dispatch}
          query={q}
          title={<h1 className="tb-title">Results</h1>}
          empty={<AskInstead query={q} />}
        />
      ) : (
        <div className="search-start wrap">
          <h1 className="sr-only">Search</h1>
          <p className="ss-h">Try</p>
          <ul className="ss-list">
            {EXAMPLES.map((ex) => (
              <li key={ex}>
                <button type="button" className="quiet" onClick={() => update(ex)}>
                  {ex}
                </button>
              </li>
            ))}
          </ul>
          <p className="ss-h">Or browse</p>
          <ul className="ss-list">
            {categories.map((c) => (
              <li key={c.id}>
                <MarketLink href={`/c/${c.id}`} className="quiet">
                  {c.name}
                </MarketLink>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
