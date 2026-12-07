"use client";
// The header's behaviour: over the fell hero it is transparent and lies on top of it; once the page
// scrolls (or anywhere else) it is canvas with a hairline. The fell hero reads data-over to lay itself out.
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { DEFAULT_COUNTRY } from "@/lib/format";
import { SearchMark } from "./icons";
import { useMarket } from "./market";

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

/** A plain GET form to the search page: works without JavaScript. The overlay arrives with spec S2. */
export function HeaderSearch() {
  const country = useMarket();
  return (
    <search className="head-search">
      <form action="/search" method="get">
        <label htmlFor="head-q" className="sr-only">
          Search the store
        </label>
        <SearchMark className="ico" />
        <input id="head-q" name="q" type="search" placeholder="Search" autoComplete="off" enterKeyHint="search" />
        {country !== DEFAULT_COUNTRY && <input type="hidden" name="m" value={country} />}
      </form>
    </search>
  );
}
