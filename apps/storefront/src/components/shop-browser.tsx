"use client";
// The collection and search grid (spec §4.4.10, §5.2, §5.4): a toolbar (name and count; Filter, Sort,
// density), a right-hand filter drawer and the full-bleed grid. Filters use search_products' rules
// (lib/shop.ts, checked against the tool in test/shop.test.ts) and live in the URL so a view can be shared.
import type { CatalogItem, Dispatch } from "@agent-ready/contracts/browser";
import { rank } from "@agent-ready/server/ranking";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { countryLabel, currencyFor } from "@/lib/format";
import {
  activeCount,
  applyFilters,
  filtersFromParams,
  filtersToParams,
  NO_FILTERS,
  priceSteps,
  type ShopFilters,
  SORTS,
  type SortKey,
  sizeOptions,
  sortItems,
  storeToday,
  weightSteps,
} from "@/lib/shop";
import { CloseMark } from "./icons";
import { useMarket } from "./market";
import { type CardPhotos, ProductCard } from "./product-card";

export interface ShopEntry {
  item: CatalogItem;
  photos: CardPhotos;
  path: string;
}

export function ShopBrowser({
  entries,
  title,
  dispatch,
  query = "",
  feature,
  empty,
}: {
  entries: ShopEntry[];
  title: ReactNode;
  dispatch?: Dispatch;
  /** Search mode: rank by this query first, as search_products does. */
  query?: string;
  /** A full-width tile placed after the second row (or at the end of a short grid). */
  feature?: ReactNode;
  /** What to show when nothing matches. */
  empty?: ReactNode;
}) {
  const country = useMarket();
  const [filters, setFilters] = useState<ShopFilters>(NO_FILTERS);
  const [sort, setSort] = useState<SortKey>("featured");
  const [large, setLarge] = useState(false);
  const [now, setNow] = useState(0);
  const drawer = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const countId = useId();

  // Read the view from the URL once, after hydration.
  useEffect(() => {
    const p = filtersFromParams(new URLSearchParams(window.location.search));
    setFilters(p.filters);
    setSort(p.sort);
    setLarge(new URLSearchParams(window.location.search).get("view") === "large");
    setNow(Date.now());
  }, []);

  const write = (f: ShopFilters, s: SortKey, big = large) => {
    setFilters(f);
    setSort(s);
    setLarge(big);
    const p = filtersToParams(f, s, new URLSearchParams(window.location.search));
    if (big) p.set("view", "large");
    else p.delete("view");
    const qs = p.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  };

  const byId = useMemo(() => new Map(entries.map((e) => [e.item.id, e])), [entries]);
  const pool = useMemo(() => entries.map((e) => e.item), [entries]);
  const shown = useMemo(() => {
    const filtered = applyFilters(pool, filters, { country, now: now || Date.now(), dispatch });
    const ordered = query.trim() ? rank(filtered, query).map((r) => r.item) : filtered;
    return sort === "featured" ? ordered : sortItems(ordered, sort, country);
  }, [pool, filters, sort, country, now, dispatch, query]);

  const active = activeCount(filters);
  const featureAt = Math.min(8, shown.length);
  const sortLabel = (id: SortKey, label: string) => (id === "featured" && query ? "Best match" : label);

  return (
    <div className="shop">
      <div className="toolbar wrap">
        <div className="tb-l">
          {title}
          <p id={countId} className="tb-count" aria-live="polite">
            {shown.length} {shown.length === 1 ? "product" : "products"}
          </p>
        </div>
        <div className="tb-r">
          <button
            ref={opener}
            type="button"
            className="tb-btn"
            aria-haspopup="dialog"
            onClick={() => drawer.current?.showModal()}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M3 6h14M6 10h8M8.5 14h3" />
            </svg>
            Filter{active > 0 && <span className="tb-n">{active}</span>}
          </button>
          <label className="tb-sort">
            <span className="sr-only">Sort by</span>
            <select value={sort} onChange={(e) => write(filters, e.target.value as SortKey)}>
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {sortLabel(s.id, s.label)}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="tb-density">
            <legend className="sr-only">Grid size</legend>
            <button type="button" aria-pressed={!large} onClick={() => write(filters, sort, false)} title="Small">
              <span className="sr-only">Small</span>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6z" />
              </svg>
            </button>
            <button type="button" aria-pressed={large} onClick={() => write(filters, sort, true)} title="Large">
              <span className="sr-only">Large</span>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M3 3h6v14H3zM11 3h6v14h-6z" />
              </svg>
            </button>
          </fieldset>
        </div>
      </div>

      {shown.length > 0 ? (
        <ul className={`shop-grid ${large ? "large" : ""}`}>
          {shown.map((item, i) => {
            const e = byId.get(item.id);
            if (!e) return null;
            return [
              i === featureAt && feature ? (
                <li key="feature" className="grid-feature">
                  {feature}
                </li>
              ) : null,
              <li key={item.id}>
                <ProductCard
                  item={item}
                  photos={e.photos}
                  href={e.path}
                  priority={i < 4}
                  sizes={
                    large
                      ? "(min-width: 768px) 50vw, 100vw"
                      : "(min-width: 1280px) 25vw, (min-width: 1024px) 33vw, 50vw"
                  }
                />
              </li>,
            ];
          })}
          {featureAt === shown.length && feature && (
            <li key="feature-end" className="grid-feature">
              {feature}
            </li>
          )}
        </ul>
      ) : (
        <div className="shop-empty wrap">
          <p className="serif">Nothing here matches {active > 0 ? "these filters" : "that"}.</p>
          {active > 0 && (
            <button type="button" className="link" onClick={() => write(NO_FILTERS, sort)}>
              Clear the filters
            </button>
          )}
          {empty}
        </div>
      )}

      <FilterDrawer
        ref={drawer}
        pool={pool}
        filters={filters}
        dispatch={dispatch}
        today={storeToday(now || Date.now(), dispatch)}
        resultCount={shown.length}
        onChange={(f) => write(f, sort)}
        onClose={() => opener.current?.focus()}
      />
    </div>
  );
}

function FilterDrawer({
  ref,
  pool,
  filters,
  dispatch,
  today,
  resultCount,
  onChange,
  onClose,
}: {
  ref: React.RefObject<HTMLDialogElement | null>;
  pool: CatalogItem[];
  filters: ShopFilters;
  dispatch?: Dispatch;
  today: string;
  resultCount: number;
  onChange: (f: ShopFilters) => void;
  onClose: () => void;
}) {
  const country = useMarket();
  const currency = currencyFor(country);
  const titleId = useId();
  const sizes = sizeOptions(pool);
  const prices = priceSteps(pool, country);
  const weights = weightSteps(pool);
  const set = (patch: Partial<ShopFilters>) => onChange({ ...filters, ...patch });

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    d.addEventListener("close", onClose);
    return () => d.removeEventListener("close", onClose);
  }, [ref, onClose]);

  const close = () => ref.current?.close();

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes a modal dialog natively; this is the backdrop click
    <dialog
      ref={ref}
      className="drawer"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
      }}
    >
      <div className="dr-head">
        <h2 id={titleId}>Filter</h2>
        <button type="button" className="head-act" onClick={close}>
          <CloseMark className="ico" />
          <span className="sr-only">Close filters</span>
        </button>
      </div>

      <div className="dr-body">
        {sizes.length > 0 && (
          <fieldset className="dr-set">
            <legend>Size</legend>
            <div className="chips">
              {sizes.map((s) => {
                const on = filters.sizes.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    className="chip"
                    aria-pressed={on}
                    onClick={() => set({ sizes: on ? filters.sizes.filter((x) => x !== s) : [...filters.sizes, s] })}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
            <p className="dr-hint">Shows products with that size in stock.</p>
          </fieldset>
        )}

        {prices.length > 0 && (
          <fieldset className="dr-set">
            <legend>Price</legend>
            <Radio name="price" checked={filters.maxPrice === undefined} onChange={() => set({ maxPrice: undefined })}>
              Any price
            </Radio>
            {prices.map((p) => (
              <Radio key={p} name="price" checked={filters.maxPrice === p} onChange={() => set({ maxPrice: p })}>
                Up to {p} {currency}
              </Radio>
            ))}
          </fieldset>
        )}

        <fieldset className="dr-set">
          <legend>Availability</legend>
          <label className="check">
            <input type="checkbox" checked={filters.available} onChange={(e) => set({ available: e.target.checked })} />
            In stock and ships to {countryLabel(country)}
          </label>
        </fieldset>

        {dispatch && (
          <fieldset className="dr-set">
            <legend>Delivered by</legend>
            <div className="date-row">
              <input
                type="date"
                aria-label={`Arrives in ${countryLabel(country)} on or before`}
                min={today}
                value={filters.arriveBy ?? ""}
                onChange={(e) => set({ arriveBy: e.target.value || undefined })}
              />
              {filters.arriveBy && (
                <button type="button" className="link" onClick={() => set({ arriveBy: undefined })}>
                  Clear date
                </button>
              )}
            </div>
            <p className="dr-hint">
              Uses the store's dispatch cut-off and delivery times, the same dates your assistant gets from
              search_products.
            </p>
          </fieldset>
        )}

        {weights.length > 0 && (
          <fieldset className="dr-set">
            <legend>Weight</legend>
            <Radio
              name="weight"
              checked={filters.maxWeight === undefined}
              onChange={() => set({ maxWeight: undefined })}
            >
              Any weight
            </Radio>
            {weights.map((w) => (
              <Radio key={w} name="weight" checked={filters.maxWeight === w} onChange={() => set({ maxWeight: w })}>
                Up to {w >= 1000 ? `${(w / 1000).toLocaleString("en-GB")} kg` : `${w} g`}
              </Radio>
            ))}
          </fieldset>
        )}
      </div>

      <div className="dr-foot">
        <button
          type="button"
          className="btn-quiet"
          onClick={() => onChange(NO_FILTERS)}
          disabled={activeCount(filters) === 0}
        >
          Clear all
        </button>
        <button type="button" className="btn-ink" onClick={close}>
          Show {resultCount} {resultCount === 1 ? "product" : "products"}
        </button>
      </div>
    </dialog>
  );
}

function Radio({
  name,
  checked,
  onChange,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label className="check">
      <input type="radio" name={name} checked={checked} onChange={onChange} />
      {children}
    </label>
  );
}
