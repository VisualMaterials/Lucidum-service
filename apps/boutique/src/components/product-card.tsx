import type { CatalogItem } from "@agent-ready/contracts";
import { href } from "@/lib/paths";
import { inStock, lowStock, priceLabel, sub } from "@/lib/site";
import { ProductImage } from "./product-image";

export function ProductCard({ item, priority }: { item: CatalogItem; priority?: boolean }) {
  const personal = Boolean(item.attributes.personalisable);
  const set = sub(item) === "gift sets";
  return (
    <a className="card" href={href(`/products/${item.id}`)}>
      <div className="card-media">
        <ProductImage item={item} sizes="(max-width: 760px) 50vw, 25vw" priority={priority} />
        <div className="card-badges">
          {set ? <span className="chip">Wrapped</span> : null}
          {personal ? <span className="chip chip-peony">Personalise</span> : null}
          {!inStock(item) ? (
            <span className="chip chip-line">Sold out</span>
          ) : lowStock(item) ? (
            <span className="chip chip-peony">Nearly gone</span>
          ) : null}
        </div>
      </div>
      <span className="card-title">{item.title}</span>
      <span className="card-meta">
        <span>{sub(item).replace(/^\w/, (c) => c.toUpperCase())}</span>
        <span className="price">{priceLabel(item)}</span>
      </span>
    </a>
  );
}
