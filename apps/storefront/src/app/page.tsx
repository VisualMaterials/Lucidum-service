import type { CatalogItem } from "@agent-ready/contracts";
import { Contours } from "@/components/contours";
import { PathMark } from "@/components/icons";
import { MarketLink, PriceFrom } from "@/components/market";
import { ProductPhoto } from "@/components/product-image";
import { categories, getItem, heroPhoto, inCategory, photographed, productPath, scenePhoto } from "@/lib/catalog";
import { categoryName, itemStock, specRow } from "@/lib/format";

export default function Home() {
  const lead = getItem("nf-001");
  const leadPhoto = lead ? heroPhoto(lead.id) : undefined;
  const sceneItem = photographed.find((i) => scenePhoto(i.id));
  const scene = sceneItem ? scenePhoto(sceneItem.id) : undefined;
  const featured = getItem("nf-005") ?? photographed[0];
  const others = photographed.filter((i) => i.id !== featured?.id);
  const leadSpecs = lead
    ? ["waterproof_rating_mm", "weight_g", "material"]
        .filter((k) => lead.attributes[k])
        .map((k) => specRow(k, lead.attributes[k] ?? ""))
    : [];

  return (
    <>
      {/* First screen: the survey sheet. Headline and map-margin specs left, the product on its hill right. */}
      <section className="wrap grid gap-8 pt-8 md:pt-12 md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] md:gap-12 items-end">
        <div className="min-w-0 md:pb-10">
          <h1 className="text-[2.5rem] sm:text-[3.125rem] lg:text-[4.1875rem] max-w-[11ch]">
            Made for the wet side of the hill.
          </h1>
          <p className="mt-5 text-[17px] max-w-[44ch] text-ink-2">
            Kit for fells, bothies and long days in British weather, described the way a map describes a hill: exactly.
          </p>
          {lead && (
            <dl className="narrow mt-8 max-w-sm rule-t text-[15px]">
              <div className="flex justify-between gap-4 py-2 rule-b">
                <dt className="text-ink-2">Shown</dt>
                <dd>
                  <MarketLink href={productPath(lead)} className="link">
                    {lead.title}
                  </MarketLink>
                </dd>
              </div>
              {leadSpecs.map((s) => (
                <div key={s.label} className="flex justify-between gap-4 py-2 rule-b">
                  <dt className="text-ink-2">{s.label}</dt>
                  <dd className="text-right">{s.value}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-4 py-2 rule-b">
                <dt className="text-ink-2">From</dt>
                <dd>
                  <PriceFrom item={lead} />
                </dd>
              </div>
            </dl>
          )}
        </div>
        <div className="min-w-0 relative">
          <Contours seed="home-fellside" className="absolute inset-0 w-full h-full" label="Contour map of a fell" />
          {lead && leadPhoto && (
            <MarketLink href={productPath(lead)} className="relative block w-[62%] ml-[22%] mt-[8%] mb-[6%]">
              <ProductPhoto item={lead} photo={leadPhoto} sizes="(min-width: 768px) 32vw, 62vw" priority />
            </MarketLink>
          )}
          <p className="narrow text-xs text-contour-deep absolute right-0 bottom-0">NY 2134 0721</p>
        </div>
      </section>

      {/* Photographed this season: one lead piece large, the rest smaller and offset, not three equal tiles. */}
      {featured && (
        <section
          aria-labelledby="new-h"
          className="wrap mt-24 grid gap-10 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:gap-14 md:items-end"
        >
          <div className="order-2 md:order-1 min-w-0">
            <FeatureTile item={featured} sizes="(min-width: 768px) 48vw, 92vw" large />
          </div>
          <div className="order-1 md:order-2 min-w-0">
            <h2 id="new-h" className="text-2xl md:text-[2.375rem] max-w-[14ch]">
              Photographed this season
            </h2>
            <p className="mt-3 text-[15px] text-ink-2 max-w-[40ch]">
              The first pieces through the studio. The rest of the range follows; until then their pages say so.
            </p>
            <MarketLink href="/search" className="link text-[15px] mt-3 inline-block">
              Search all twenty pieces
            </MarketLink>
            <div className="mt-10 grid grid-cols-2 gap-6">
              {others.map((i) => (
                <FeatureTile key={i.id} item={i} sizes="(min-width: 768px) 22vw, 46vw" />
              ))}
            </div>
          </div>
        </section>
      )}

      {scene && sceneItem && (
        <section className="mt-24 relative">
          <ProductPhoto item={sceneItem} photo={scene} sizes="100vw" className="max-h-[82vh] object-cover" />
          <div className="wrap">
            <div className="md:absolute md:bottom-8 md:max-w-sm bg-paper p-5 mt-0 rule-t md:border-0">
              <p className="font-extrabold text-xl tracking-tight leading-tight">
                Pitch where the wall breaks the wind.
              </p>
              <p className="mt-2 text-[15px] text-ink-2">
                {sceneItem.title}: {sceneItem.description}
              </p>
              <MarketLink href={productPath(sceneItem)} className="link text-[15px] mt-3 inline-block">
                See the {sceneItem.title}
              </MarketLink>
            </div>
          </div>
        </section>
      )}

      <section
        aria-labelledby="range-h"
        className="wrap mt-24 grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]"
      >
        <div>
          <h2 id="range-h" className="text-xl">
            The range
          </h2>
          <p className="mt-3 text-ink-2 text-[15px] max-w-[36ch]">
            Twenty pieces, each with its weight, rating and delivery stated. Nothing vague.
          </p>
        </div>
        <ul className="rule-t">
          {categories.map((c) => {
            const n = inCategory(c).length;
            return (
              <li key={c} className="rule-b">
                <MarketLink href={`/c/${c}`} className="flex items-baseline justify-between gap-6 py-4 group">
                  <span className="text-lg font-semibold tracking-tight group-hover:text-water">{categoryName(c)}</span>
                  <span className="narrow text-[15px] text-ink-2">
                    {n} {n === 1 ? "piece" : "pieces"}
                  </span>
                </MarketLink>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="wrap mt-24">
        <div className="bg-card border-[1.5px] border-ink p-6 md:p-10 grid gap-6 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:items-end">
          <div>
            <h2 className="text-2xl md:text-[2.375rem] max-w-[16ch]">Your assistant can shop this store.</h2>
            <p className="mt-4 max-w-[52ch] text-[17px]">
              Connect Claude or another assistant and ask it what to take: what fits a budget, what's in your size, what
              ships to you and how soon. It reads the same catalogue as these pages.
            </p>
          </div>
          <div className="grid gap-3 md:justify-items-end">
            <a href="/connect" className="link inline-flex items-center gap-2 text-lg">
              <PathMark className="w-6 h-6" />
              Connect your assistant
            </a>
            <a href="/how-it-works" className="text-[15px] text-ink-2 hover:text-water">
              How it works
            </a>
          </div>
        </div>
      </section>
    </>
  );
}

const STOCK = {
  in: ["In stock", "text-moss"],
  low: ["Low stock", "text-alert"],
  out: ["Out of stock", "text-alert"],
} as const;

function FeatureTile({ item, sizes, large }: { item: CatalogItem; sizes: string; large?: boolean }) {
  const photo = heroPhoto(item.id);
  if (!photo) return null;
  const [stockText, stockClass] = STOCK[itemStock(item)];
  return (
    <MarketLink href={productPath(item)} className="group block min-w-0">
      <ProductPhoto item={item} photo={photo} sizes={sizes} />
      <div className="mt-3 rule-t pt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span
          className={`font-semibold tracking-tight leading-tight group-hover:text-water ${large ? "text-xl" : "text-base"}`}
        >
          {item.title}
        </span>
        <span className="narrow text-[15px] flex gap-3">
          <PriceFrom item={item} />
          <span className={stockClass}>{stockText}</span>
        </span>
      </div>
    </MarketLink>
  );
}
