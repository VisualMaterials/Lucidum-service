import type { CatalogItem } from "@agent-ready/contracts";
import type { Photo } from "@/lib/catalog";
import { CategoryGlyph } from "./icons";

const srcSet = (id: string, p: Photo) => p.widths.map((w) => `/photos/${id}/${p.kind}-${w}.webp ${w}w`).join(", ");

/** A product photograph at a fixed aspect ratio (no layout shift), on the shoot's backdrop colour. */
export function ProductPhoto({
  item,
  photo,
  sizes,
  priority,
  className,
}: {
  item: CatalogItem;
  photo: Photo;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  return (
    <img
      src={`/photos/${item.id}/${photo.kind}-${photo.widths[1] ?? photo.widths[0]}.webp`}
      srcSet={srcSet(item.id, photo)}
      sizes={sizes}
      width={photo.w}
      height={photo.h}
      alt={photo.alt}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      className={`block w-full h-auto bg-photo ${className ?? ""}`}
    />
  );
}

/** Honest stand-in until a product is photographed: says so, never pretends to be a photo. */
export function PhotoPending({ item }: { item: CatalogItem }) {
  return (
    <div className="aspect-[4/5] w-full bg-photo grid place-items-center relative">
      <CategoryGlyph category={item.category} className="w-1/3 text-ink-2/60" />
      <span className="narrow text-xs text-ink-2 absolute left-3 bottom-3">Photography to come</span>
    </div>
  );
}
