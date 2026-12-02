import type { CatalogItem } from "@agent-ready/contracts";
import { heroPhoto, productPath } from "@/lib/catalog";
import { itemStock } from "@/lib/format";
import { CategoryGlyph } from "./icons";
import { MarketLink, PriceFrom } from "./market";
import { PhotoPending, ProductPhoto } from "./product-image";

const STOCK_TEXT = { in: "In stock", low: "Low stock", out: "Out of stock" } as const;
const STOCK_CLASS = { in: "text-moss", low: "text-alert", out: "text-alert" } as const;

/** Compact ruled index: one line per product, like a map key. Used where products are secondary (related items). */
export function ProductIndex({ items }: { items: CatalogItem[] }) {
  return (
    <ul className="rule-t">
      {items.map((item) => {
        const photo = heroPhoto(item.id);
        const stock = itemStock(item);
        return (
          <li key={item.id} className="rule-b">
            <MarketLink
              href={productPath(item)}
              className="group grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-4 py-3"
            >
              {photo ? (
                <ProductPhoto item={item} photo={photo} sizes="56px" />
              ) : (
                <span className="aspect-[4/5] bg-photo grid place-items-center" title="Photography to come">
                  <CategoryGlyph category={item.category} className="w-1/2 text-ink-2/60" />
                </span>
              )}
              <span className="min-w-0">
                <span className="block font-semibold tracking-tight group-hover:text-water">{item.title}</span>
                <span className={`narrow text-[15px] ${STOCK_CLASS[stock]}`}>{STOCK_TEXT[stock]}</span>
              </span>
              <span className="narrow text-[15px] text-right">
                <PriceFrom item={item} />
              </span>
            </MarketLink>
          </li>
        );
      })}
    </ul>
  );
}

/** A ruled grid of products (docs/style.md: hairlines, not boxed cards). */
export function ProductList({ items, columns = 3 }: { items: CatalogItem[]; columns?: 3 | 4 }) {
  return (
    <ul
      className={`grid grid-cols-2 gap-x-6 gap-y-10 ${columns === 4 ? "lg:grid-cols-4" : "md:grid-cols-3"} rule-t pt-8`}
    >
      {items.map((item) => {
        const photo = heroPhoto(item.id);
        const stock = itemStock(item);
        return (
          <li key={item.id} className="min-w-0">
            <MarketLink href={productPath(item)} className="group block">
              {photo ? (
                <ProductPhoto item={item} photo={photo} sizes="(min-width: 768px) 30vw, 46vw" />
              ) : (
                <PhotoPending item={item} />
              )}
              <div className="mt-3 rule-t pt-3 grid gap-1">
                <h3 className="text-base md:text-lg font-semibold tracking-tight leading-tight group-hover:text-water">
                  {item.title}
                </h3>
                <p className="narrow text-[15px] flex flex-wrap justify-between gap-x-3">
                  <PriceFrom item={item} />
                  <span className={STOCK_CLASS[stock]}>{STOCK_TEXT[stock]}</span>
                </p>
              </div>
            </MarketLink>
          </li>
        );
      })}
    </ul>
  );
}
