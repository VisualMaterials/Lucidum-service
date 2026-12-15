// The home page (spec specs/storefront-finish/README.md §5.1, session S4). Image-led sections in the order the
// spec gives, each built from catalogue data and the photo manifest: nothing about a product is typed in here.
import type { CatalogItem } from "@agent-ready/contracts";
import { Carousel } from "@/components/carousel";
import { FellHero } from "@/components/fell-hero";
import { HomeAssist } from "@/components/home-assist";
import { OnwardMark } from "@/components/icons";
import { MarketLink, PriceFrom } from "@/components/market";
import { ProductCard } from "@/components/product-card";
import {
  categories,
  type EditorialPhoto,
  editorialPhoto,
  editorialSrc,
  editorialSrcSet,
  getItem,
  heroPhoto,
  inCategory,
  items,
  onbodyPhoto,
  type Photo,
  productPath,
  shopEntry,
} from "@/lib/catalog";
import { deliveryFacts } from "@/lib/chrome";
import { categoryName, countryLabel } from "@/lib/format";
import { DEMO_ASKS } from "@/lib/mcp-demos";

/** The three category tiles under the hero and the image each uses (image-prompts.md E01, E02, E04). */
const TILES = [
  { category: "jackets", image: "E01" },
  { category: "footwear", image: "E02" },
  { category: "camping", image: "E04" },
];

const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const pieces = (n: number) => `${n} ${n === 1 ? "piece" : "pieces"}`;

export default function Home() {
  const lead = getItem("nf-001");
  const leadPhoto = lead ? heroPhoto(lead.id) : undefined;
  const worn = items.flatMap((i) => {
    const p = onbodyPhoto(i.id);
    return p ? [{ item: i, photo: p }] : [];
  });
  const facts = deliveryFacts();
  const countries = list(facts.markets.map((m) => countryLabel(m.country)));
  const flatlay = editorialPhoto("E06");
  const packs = editorialPhoto("E07");
  const kit = editorialPhoto("E08");
  const talk = editorialPhoto("E09");
  const fog = editorialPhoto("E10");

  return (
    <>
      {lead && leadPhoto && (
        <FellHero
          categories={categories.map((c) => ({ id: c, name: categoryName(c), count: inCategory(c).length }))}
          total={items.length}
          lead={lead}
          leadPhoto={leadPhoto}
          leadPath={productPath(lead)}
        />
      )}

      {/* Three category tiles, edge to edge. */}
      <section aria-label="Shop by category" className="home-tiles">
        {TILES.map(({ category, image }, n) => {
          const photo = editorialPhoto(image);
          const count = inCategory(category).length;
          if (!photo || count === 0) return null;
          return (
            <EdTile
              key={category}
              photo={photo}
              href={`/c/${category}`}
              title={categoryName(category)}
              go={pieces(count)}
              sizes="(min-width: 768px) 33vw, 100vw"
              eager={n === 0}
            />
          );
        })}
      </section>

      <div className="home-sec">
        <Carousel title="New this season" seeAll={{ href: "/search", label: `All ${items.length} pieces` }}>
          {items.map((i) => {
            const e = shopEntry(i);
            return (
              <ProductCard key={i.id} item={i} photos={e.photos} href={e.path} sizes="(min-width: 1024px) 23vw, 72vw" />
            );
          })}
        </Carousel>
      </div>

      {worn.length > 0 && (
        <div className="home-sec">
          <Carousel title="Worn on the fell">
            {worn.map(({ item, photo }) => (
              <WornCard key={item.id} item={item} photo={photo} />
            ))}
          </Carousel>
        </div>
      )}

      <HomeAssist asks={DEMO_ASKS} />

      {flatlay && packs && (
        <section aria-label="Footwear and packs" className="home-two">
          <EdTile
            photo={flatlay}
            href="/c/footwear"
            title="Underfoot, and the small things"
            go="Shop footwear"
            sizes="(min-width: 768px) 50vw, 100vw"
          />
          <EdTile
            photo={packs}
            href="/c/bags"
            title="Packs for a day out, or four"
            go="Shop packs"
            sizes="(min-width: 768px) 50vw, 100vw"
          />
        </section>
      )}

      {kit && talk && (
        <section aria-labelledby="notes-h" className="home-sec home-notes">
          <h2 id="notes-h" className="wrap notes-h">
            Field notes
          </h2>
          <div className="notes">
            <Note
              photo={kit}
              wide
              title="Packing for a wet weekend"
              body="Two nights' wild camping in the rain, for two: the kit from Northfield's own list and what's in stock, found the way your assistant would find it."
              href="/field-notes/packing-for-a-wet-weekend"
              go="Read the kit list"
            />
            <Note
              photo={talk}
              title="How this store talks to assistants"
              body="One catalogue behind these pages and the assistant: the same prices, stock and delivery dates."
              href="/how-it-works"
              go="How it works"
            />
          </div>
        </section>
      )}

      {fog && (
        <section aria-label="Delivery and returns" className="home-band">
          <img
            src={editorialSrc(fog)}
            srcSet={editorialSrcSet(fog)}
            sizes="100vw"
            width={fog.w}
            height={fog.h}
            alt={fog.alt}
            loading="lazy"
            decoding="async"
          />
          <div className="band-text">
            <p className="serif">Delivery to {countries}.</p>
            {facts.returns && <p className="band-sub">{facts.returns}</p>}
          </div>
        </section>
      )}
    </>
  );
}

function EdTile({
  photo,
  href,
  title,
  go,
  sizes,
  eager,
}: {
  photo: EditorialPhoto;
  href: string;
  title: string;
  go: string;
  sizes: string;
  eager?: boolean;
}) {
  return (
    <MarketLink href={href} className="ed-tile">
      <img
        src={editorialSrc(photo)}
        srcSet={editorialSrcSet(photo)}
        sizes={sizes}
        width={photo.w}
        height={photo.h}
        alt={photo.alt}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
      />
      <span className="ed-cap">
        <span className="serif ed-title">{title}</span>
        <span className="ed-go">
          {go}
          <OnwardMark className="onward" />
        </span>
      </span>
    </MarketLink>
  );
}

function WornCard({ item, photo }: { item: CatalogItem; photo: Photo }) {
  const src = (w: number) => `/photos/${item.id}/onbody-${w}.webp`;
  return (
    <MarketLink href={productPath(item)} className="worn">
      <span className="worn-tile">
        <img
          src={src(photo.widths[0] ?? 640)}
          srcSet={photo.widths.map((w) => `${src(w)} ${w}w`).join(", ")}
          sizes="(min-width: 1024px) 23vw, 72vw"
          width={photo.w}
          height={photo.h}
          alt={photo.alt}
          loading="lazy"
          decoding="async"
        />
      </span>
      <span className="pc-text">
        <span className="pc-name">{item.title}</span>
        <span className="pc-price">
          <PriceFrom item={item} />
        </span>
      </span>
    </MarketLink>
  );
}

function Note({
  photo,
  title,
  body,
  href,
  go,
  wide,
}: {
  photo: EditorialPhoto;
  title: string;
  body: string;
  href: string;
  go: string;
  wide?: boolean;
}) {
  return (
    <article className={`note ${wide ? "wide" : ""}`}>
      <MarketLink href={href} className="note-img" tabIndex={-1} aria-hidden="true">
        <img
          src={editorialSrc(photo)}
          srcSet={editorialSrcSet(photo)}
          sizes={wide ? "(min-width: 768px) 66vw, 100vw" : "(min-width: 768px) 33vw, 100vw"}
          width={photo.w}
          height={photo.h}
          alt=""
          loading="lazy"
          decoding="async"
        />
      </MarketLink>
      <div className="note-text">
        <h3 className="serif">{title}</h3>
        <p>{body}</p>
        <MarketLink href={href} className="quiet ed-go">
          {go}
          <OnwardMark className="onward" />
        </MarketLink>
      </div>
    </article>
  );
}
