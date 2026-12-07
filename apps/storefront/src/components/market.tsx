"use client";
// The shopper's market (country + currency) lives in the URL as ?m=GB, never in a cookie (spec 06).
import type { CatalogItem, Variant } from "@agent-ready/contracts/browser";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  type Country,
  countryLabel,
  currencyFor,
  DEFAULT_COUNTRY,
  formatMoney,
  isCountry,
  MARKETS,
  priceFrom,
  priceIn,
} from "@/lib/format";

export function useMarket(): Country {
  const [country, setCountry] = useState<Country>(DEFAULT_COUNTRY);
  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get("m");
    if (isCountry(m)) setCountry(m);
  }, []);
  return country;
}

/** Keeps ?m= on internal links so the market follows the shopper around the store. */
export function useMarketHref(href: string): string {
  const country = useMarket();
  return country === DEFAULT_COUNTRY ? href : `${href}?m=${country}`;
}

export function MarketLink({ href, children, ...rest }: React.ComponentPropsWithoutRef<"a"> & { href: string }) {
  const to = useMarketHref(href);
  return (
    <a href={to} {...rest}>
      {children}
    </a>
  );
}

/** Delivery country and currency. `visibleLabel` shows the label (menu, footer); otherwise it is for screen readers. */
export function MarketSelect({ visibleLabel = false, className }: { visibleLabel?: boolean; className?: string }) {
  const country = useMarket();
  const path = usePathname();
  return (
    <label className={`market ${className ?? ""}`}>
      <span className={visibleLabel ? "market-l" : "sr-only"}>Deliver to</span>
      <select
        value={country}
        onChange={(e) => {
          const next = e.target.value;
          window.location.assign(next === DEFAULT_COUNTRY ? path : `${path}?m=${next}`);
        }}
      >
        {MARKETS.map((m) => (
          <option key={m.country} value={m.country}>
            {m.label} ({m.currency})
          </option>
        ))}
      </select>
    </label>
  );
}

export function PriceFrom({ item, className }: { item: CatalogItem; className?: string }) {
  const country = useMarket();
  const p = priceFrom(item, currencyFor(country));
  return <span className={`fade-swap ${className ?? ""}`}>{p ? formatMoney(p) : "Not sold here"}</span>;
}

export function VariantPrice({ variant, className }: { variant: Variant; className?: string }) {
  const country = useMarket();
  const p = priceIn(variant, currencyFor(country));
  return <span className={`fade-swap ${className ?? ""}`}>{p ? formatMoney(p) : "Not sold here"}</span>;
}

export function MarketName() {
  return <>{countryLabel(useMarket())}</>;
}
