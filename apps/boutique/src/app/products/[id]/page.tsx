import { notFound } from "next/navigation";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Pic } from "@/components/pic";
import { ProductCard } from "@/components/product-card";
import { ProductImage } from "@/components/product-image";
import { href } from "@/lib/paths";
import { byId, CATEGORIES, catalog, items, photo, priceLabel, sub } from "@/lib/site";
import { Purchase } from "./purchase";

export const dynamicParams = false;
export const generateStaticParams = () => items.map((i) => ({ id: i.id }));

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const item = byId((await params).id);
  return { title: item?.title ?? "Product", description: item?.description };
}

const LABELS: Record<string, string> = {
  skin_type: "Skin type",
  size: "Size",
  scent_family: "Scent",
  vegan: "Vegan",
  key_ingredients: "Key ingredients",
  material: "Material",
  care: "Care",
  burn_time_hours: "Burn time (hours)",
  wax: "Wax",
  capacity_ml: "Capacity (ml)",
  height_cm: "Height (cm)",
  length_cm: "Length (cm)",
  lasts_weeks: "Lasts (weeks)",
  pages: "Pages",
  contents: "In the box",
  personalisable: "Personalise",
};

export default async function Product({ params }: { params: Promise<{ id: string }> }) {
  const item = byId((await params).id);
  if (!item) notFound();
  const cat = CATEGORIES.find((c) => c.id === item.category);
  const requires = item.compatibility?.requires ?? [];
  const provides = item.compatibility?.provides ?? [];
  const fits = items.filter(
    (o) =>
      o.id !== item.id &&
      ((o.compatibility?.provides ?? []).some((t) => requires.includes(t)) ||
        (o.compatibility?.requires ?? []).some((t) => provides.includes(t))),
  );
  const pairId = item.attributes.pairs_with;
  const pair = pairId ? byId(pairId) : undefined;
  const related = items.filter((o) => o.category === item.category && o.id !== item.id).slice(0, 4);
  const extraDays = (item.shipping.find((s) => s.country === "GB" && s.service === "Next day")?.min_days ?? 1) - 1;
  const usOk = item.shipping.some((s) => s.country === "US");
  const facts = Object.entries(item.attributes).filter(([k]) => LABELS[k]);
  return (
    <>
      <Header current={`/c/${item.category}`} />
      <main id="main">
        <div className="wrap">
          <nav className="crumbs" aria-label="Breadcrumb">
            <a href={href("/")}>Shop</a> / <a href={href(`/c/${item.category}`)}>{cat?.name}</a> /{" "}
            <span aria-current="page">{item.title}</span>
          </nav>
          <div className="pdp">
            <div className="pdp-gallery">
              <div className="pdp-media">
                <ProductImage item={item} sizes="(max-width: 900px) 100vw, 55vw" priority />
              </div>
              {photo(`${item.id}-detail`) ? (
                <div className="pdp-media">
                  <Pic
                    name={`${item.id}-detail`}
                    sizes="(max-width: 900px) 100vw, 55vw"
                    alt={`${item.title}, in use`}
                  />
                </div>
              ) : null}
            </div>
            <div className="pdp-info">
              <p className="eyebrow">{sub(item)}</p>
              <h1>{item.title}</h1>
              <p className="pdp-price">{priceLabel(item)}</p>
              <p className="lede">{item.description}</p>
              <Purchase
                id={item.id}
                variants={item.variants.map((v) => ({ sku: v.sku, title: v.title, stock: v.stock }))}
                rules={
                  catalog.store.dispatch ?? { cutoff_local: "14:00", dispatch_weekdays: [1, 2, 3, 4, 5], holidays: [] }
                }
                extraDays={extraDays}
              />
              <div className="delivery" data-gate-cap="stock-and-shipping">
                <strong>Free gift wrap, always</strong>
                <span>
                  UK next day £6.95 or standard £3.95 (2 to 4 days). Ireland €6.50.{" "}
                  {usOk ? "US $12." : "This one doesn't ship to the US."}
                  {extraDays ? ` Personalised notebooks take ${extraDays} extra working days.` : ""}
                </span>
              </div>
              {fits.length || pair ? (
                <div className="pairs">
                  <strong>{fits.length ? "Fits this" : "Goes well with"}</strong>
                  {[...fits, ...(pair ? [pair] : [])].map((o) => (
                    <a key={o.id} href={href(`/products/${o.id}`)}>
                      <span className="mini">
                        <ProductImage item={o} sizes="64px" />
                      </span>
                      <span>{o.title}</span>
                      <span>{priceLabel(o)}</span>
                    </a>
                  ))}
                </div>
              ) : null}
              <div className="details">
                <details open>
                  <summary>Details</summary>
                  <dl>
                    {facts.map(([k, v]) => (
                      <div key={k} className="contents-row">
                        <dt>{LABELS[k]}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
                {item.attributes.how_to_use ? (
                  <details>
                    <summary>How to use</summary>
                    <p>{item.attributes.how_to_use}</p>
                  </details>
                ) : null}
                <details>
                  <summary>Delivery and returns</summary>
                  <p>{item.returns_policy}</p>
                  <p>Ingredient lists and policies are illustrative: Sorrel &amp; Fig is a fictional shop.</p>
                </details>
              </div>
            </div>
          </div>
        </div>
        <section className="section cat-peony">
          <div className="wrap">
            <div className="section-head">
              <h2>
                More from <em>{cat?.name}</em>
              </h2>
            </div>
            <div className="grid">
              {related.map((o) => (
                <ProductCard key={o.id} item={o} />
              ))}
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
