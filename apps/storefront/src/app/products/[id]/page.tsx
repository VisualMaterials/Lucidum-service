import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Contours } from "@/components/contours";
import { Gallery, type GalleryImage } from "@/components/gallery";
import { MarketLink } from "@/components/market";
import { PhotoPending, ProductPhoto } from "@/components/product-image";
import { ProductIndex } from "@/components/product-list";
import { Purchase } from "@/components/purchase";
import { getItem, inCategory, items, photosFor, scenePhoto } from "@/lib/catalog";
import { categoryName, specRow } from "@/lib/format";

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
    alt: p.alt,
    w: p.w,
    h: p.h,
    label: SHOT_LABEL[p.kind],
  }));
  const specs = Object.entries(item.attributes).map(([k, v]) => specRow(k, v));
  const related = inCategory(item.category)
    .filter((i) => i.id !== item.id)
    .slice(0, 3);

  return (
    <>
      <div className="wrap pt-6">
        <nav aria-label="Breadcrumb" className="narrow text-xs text-ink-2">
          <MarketLink href={`/c/${item.category}`} className="hover:text-water">
            {categoryName(item.category)}
          </MarketLink>
          <span aria-hidden="true"> / </span>
          <span>{item.title}</span>
        </nav>
      </div>

      <div className="wrap grid gap-10 pt-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-16">
        <div className="min-w-0">{images.length ? <Gallery images={images} /> : <PhotoPending item={item} />}</div>

        <div className="min-w-0 lg:pt-2 relative">
          <Contours
            seed={item.id}
            rings={9}
            cx={0.85}
            cy={0.1}
            className="absolute -top-12 -right-4 w-80 h-60 opacity-80 pointer-events-none hidden lg:block"
          />
          <p className="narrow text-[15px] text-ink-2 relative">{item.brand}</p>
          <h1 className="text-[2.375rem] md:text-[3.125rem] mt-1 relative">{item.title}</h1>
          <p className="mt-4 text-[17px] max-w-[54ch] relative">{item.description}</p>
          <div className="mt-8">
            <Purchase item={item} />
          </div>
        </div>
      </div>

      <div className="wrap mt-16 grid gap-10 md:grid-cols-2 md:gap-16">
        {specs.length > 0 && (
          <section aria-labelledby="specs-h">
            <h2 id="specs-h" className="text-xl">
              Specification
            </h2>
            <dl className="narrow mt-4 rule-t">
              {specs.map((s) => (
                <div key={s.label} className="flex justify-between gap-6 py-2 rule-b text-[15px]">
                  <dt className="text-ink-2">{s.label}</dt>
                  <dd className="text-right tabular-nums">{s.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        <section aria-labelledby="returns-h">
          <h2 id="returns-h" className="text-xl">
            Returns
          </h2>
          <p className="mt-4 rule-t pt-3 text-[15px] max-w-[52ch]">{item.returns_policy}</p>
        </section>
      </div>

      {scene && (
        <figure className="mt-20">
          <ProductPhoto item={item} photo={scene} sizes="100vw" className="max-h-[78vh] object-cover" />
          <figcaption className="wrap narrow text-xs text-ink-2 mt-2">{scene.alt}. Illustrative.</figcaption>
        </figure>
      )}

      {related.length > 0 && (
        <section aria-labelledby="related-h" className="wrap mt-20">
          <h2 id="related-h" className="text-xl mb-6">
            More {categoryName(item.category).toLowerCase()}
          </h2>
          <div className="max-w-3xl">
            <ProductIndex items={related} />
          </div>
        </section>
      )}
    </>
  );
}
