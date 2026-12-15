import type { CatalogItem } from "@agent-ready/contracts";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Carousel } from "@/components/carousel";
import { Gallery, type GalleryImage } from "@/components/gallery";
import { ProductCard } from "@/components/product-card";
import { PhotoPending, ProductPhoto } from "@/components/product-image";
import { Purchase } from "@/components/purchase";
import { RecentlyViewed } from "@/components/recently-viewed";
import { catalog, getItem, inCategory, items, photosFor, scenePhoto, shopEntry } from "@/lib/catalog";
import { categoryName, countryLabel, specRow } from "@/lib/format";

export const dynamicParams = false;
export const generateStaticParams = () => items.map((i) => ({ id: i.id }));

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const item = getItem((await params).id);
  return item ? { title: item.title, description: item.description } : {};
}

const SHOT_LABEL = {
  hero: "Front",
  onbody: "Worn",
  angle: "Another angle",
  detail: "Detail",
  scene: "On the hill",
} as const;
/** Gallery order: the product, then worn, then the other angle and the detail. */
const SHOT_ORDER = Object.keys(SHOT_LABEL);

const card = (i: CatalogItem) => {
  const e = shopEntry(i);
  return <ProductCard key={i.id} item={i} photos={e.photos} href={e.path} sizes="(min-width: 1024px) 23vw, 44vw" />;
};

/** Items that work with this one: one provides what the other requires (e.g. stove and canister thread). */
const goesWith = (item: CatalogItem) => {
  const needs = new Set(item.compatibility?.requires ?? []);
  const gives = new Set(item.compatibility?.provides ?? []);
  return items.filter(
    (o) =>
      o.id !== item.id &&
      ((o.compatibility?.provides ?? []).some((t) => needs.has(t)) ||
        (o.compatibility?.requires ?? []).some((t) => gives.has(t))),
  );
};

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1).replace(/-/g, " ");

export default async function ProductPage({ params }: Props) {
  const item = getItem((await params).id);
  if (!item) notFound();
  const photos = photosFor(item.id)
    .filter((p) => p.kind !== "scene")
    .sort((a, b) => SHOT_ORDER.indexOf(a.kind) - SHOT_ORDER.indexOf(b.kind));
  const scene = scenePhoto(item.id);
  const images: GalleryImage[] = photos.map((p) => ({
    src: `/photos/${item.id}/${p.kind}-${p.widths[1] ?? p.widths[0]}.webp`,
    srcSet: p.widths.map((w) => `/photos/${item.id}/${p.kind}-${w}.webp ${w}w`).join(", "),
    full: `/photos/${item.id}/${p.kind}-${p.widths.at(-1)}.webp`,
    alt: p.alt,
    w: p.w,
    h: p.h,
    label: SHOT_LABEL[p.kind],
  }));
  const specs = Object.entries(item.attributes).map(([k, v]) => specRow(k, v));
  const features = item.tags.map(cap); // the fit note sits by the sizes, in the buy panel
  const partners = goesWith(item);
  const more = inCategory(item.category).filter((i) => i.id !== item.id);
  const everyCard = Object.fromEntries(items.map((i) => [i.id, card(i)]));

  return (
    <>
      <div className="pdp">
        <div className="pdp-gallery">{images.length ? <Gallery images={images} /> : <PhotoPending item={item} />}</div>
        <div className="pdp-panel">
          <Purchase
            item={item}
            dispatch={catalog.store.dispatch}
            chart={catalog.store.size_charts?.find((c) => c.id === item.fit?.size_chart)}
          />
        </div>
      </div>

      <section className="details" aria-label="Product details">
        {specs.length > 0 && (
          <div className="details-row">
            <h2>Specification</h2>
            <dl className="narrow">
              {specs.map((s) => (
                <div key={s.label}>
                  <dt>{s.label}</dt>
                  <dd>{s.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
        {features.length > 0 && (
          <div className="details-row">
            <h2>Features</h2>
            <ul>
              {features.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="details-row">
          <h2>Delivery</h2>
          <dl className="narrow">
            {item.shipping.map((s) => (
              <div key={`${s.country}-${s.service}`}>
                <dt>
                  {countryLabel(s.country)}, {s.service.toLowerCase()}
                </dt>
                <dd>
                  {s.min_days === s.max_days
                    ? `${s.max_days} working day${s.max_days === 1 ? "" : "s"}`
                    : `${s.min_days}–${s.max_days} working days`}
                  , {s.price.amount} {s.price.currency}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {item.returns_policy && (
          <div className="details-row">
            <h2>Returns</h2>
            <p>{item.returns_policy}</p>
          </div>
        )}
      </section>

      {scene && (
        <figure className="mt-24">
          <ProductPhoto item={item} photo={scene} sizes="100vw" className="max-h-[78vh] object-cover" />
          <figcaption className="wrap narrow text-xs text-ink-2 mt-2">{scene.alt}. Illustrative.</figcaption>
        </figure>
      )}

      <div className="pdp-rails">
        {partners.length > 0 && <Carousel title="Goes with">{partners.map(card)}</Carousel>}
        {more.length > 0 && (
          <Carousel
            title={`More ${categoryName(item.category).toLowerCase()}`}
            seeAll={{ href: `/c/${item.category}`, label: `All ${categoryName(item.category).toLowerCase()}` }}
          >
            {more.map(card)}
          </Carousel>
        )}
        <RecentlyViewed current={item.id} cards={everyCard} />
      </div>
    </>
  );
}
