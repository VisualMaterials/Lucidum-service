// The product card (spec §4.4.5): a 4:5 tile, the second angle on hover or focus, a badge from real stock,
// and three quiet lines under it. The whole card is one link. Server-renderable; prices follow the market.
import type { CatalogItem } from "@agent-ready/contracts/browser";
import type { Photo } from "@/lib/catalog";
import { categoryName, itemStock, LOW_STOCK } from "@/lib/format";
import { CategoryGlyph } from "./icons";
import { MarketLink, PriceFrom } from "./market";

export interface CardPhotos {
  hero?: Photo;
  angle?: Photo;
}

const srcSet = (id: string, p: Photo) => p.widths.map((w) => `/photos/${id}/${p.kind}-${w}.webp ${w}w`).join(", ");

/** "Only 2 left" when the whole item is nearly gone; "Out of stock" when it is. Otherwise no badge. */
export function stockBadge(item: CatalogItem): string | undefined {
  const total = item.variants.reduce((n, v) => n + v.stock, 0);
  if (total === 0) return "Out of stock";
  if (total <= LOW_STOCK) return `Only ${total} left`;
  return undefined;
}

const DOT = { in: ["in", "In stock"], low: ["low", "Low stock in some sizes"], out: ["out", "Out of stock"] } as const;

export function ProductCard({
  item,
  photos,
  sizes,
  priority,
  href,
}: {
  item: CatalogItem;
  photos: CardPhotos;
  sizes: string;
  priority?: boolean;
  href: string;
}) {
  const { hero, angle } = photos;
  const badge = stockBadge(item);
  const [dot, dotText] = DOT[itemStock(item)];
  return (
    <MarketLink href={href} className={`pc ${angle ? "has-angle" : ""}`}>
      <span className="pc-tile">
        {hero ? (
          <>
            <img
              className="pc-img"
              src={`/photos/${item.id}/hero-${hero.widths[1] ?? hero.widths[0]}.webp`}
              srcSet={srcSet(item.id, hero)}
              sizes={sizes}
              width={hero.w}
              height={hero.h}
              alt={hero.alt}
              loading={priority ? "eager" : "lazy"}
              fetchPriority={priority ? "high" : undefined}
              decoding="async"
            />
            {angle && (
              <img
                className="pc-img pc-alt"
                src={`/photos/${item.id}/angle-${angle.widths[0]}.webp`}
                srcSet={srcSet(item.id, angle)}
                sizes={sizes}
                width={angle.w}
                height={angle.h}
                alt=""
                loading="lazy"
                decoding="async"
              />
            )}
          </>
        ) : (
          <span className="pc-pending">
            <CategoryGlyph category={item.category} className="glyph" />
            <span className="note">Photography to come</span>
          </span>
        )}
        {badge && <span className={`pc-badge ${badge === "Out of stock" ? "out" : ""}`}>{badge}</span>}
      </span>
      <span className="pc-text">
        <span className="pc-cat">{categoryName(item.category)}</span>
        <span className="pc-name">{item.title}</span>
        <span className="pc-price">
          <PriceFrom item={item} />
          <span className={`pc-dot ${dot}`} aria-hidden="true" />
          <span className="sr-only">{dotText}</span>
        </span>
      </span>
    </MarketLink>
  );
}
