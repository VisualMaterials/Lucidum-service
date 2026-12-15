import type { CatalogItem } from "@agent-ready/contracts";
import { CATEGORIES, photo } from "@/lib/site";
import { FigLeaf } from "./icons";

/** The product's photo, or a designed placeholder in its category colour while the photo is still to be made. */
export function ProductImage({ item, sizes, priority }: { item: CatalogItem; sizes: string; priority?: boolean }) {
  const p = photo(item.id);
  if (p) {
    return (
      <img
        src={p.src}
        srcSet={p.srcSet}
        sizes={sizes}
        width={p.width}
        height={p.height}
        alt={item.image_alt}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
      />
    );
  }
  const tint = CATEGORIES.find((c) => c.id === item.category)?.tint ?? "peony";
  return (
    <div className={`placeholder tint-${tint}`} role="img" aria-label={`${item.title}: photograph to come`}>
      <span className="ph-name">{item.title.split(",")[0]}</span>
      <FigLeaf className="ph-leaf" />
      <span className="ph-note">Photograph to come</span>
    </div>
  );
}
