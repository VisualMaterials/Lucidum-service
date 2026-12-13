import { notFound } from "next/navigation";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { ProductCard } from "@/components/product-card";
import { CATEGORIES, inCategory, sub } from "@/lib/site";
import { SubFilter } from "./sub-filter";

export const dynamicParams = false;
export const generateStaticParams = () => CATEGORIES.map((c) => ({ category: c.id }));

export async function generateMetadata({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params;
  const c = CATEGORIES.find((x) => x.id === category);
  return { title: c?.name ?? "Shop" };
}

export default async function Category({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params;
  const c = CATEGORIES.find((x) => x.id === category);
  if (!c) notFound();
  const list = inCategory(c.id);
  const subs = [...new Set(list.map(sub))];
  return (
    <>
      <Header current={`/c/${c.id}`} />
      <main id="main">
        <section className={`cat-hero cat-${c.tint}`}>
          <div className="wrap">
            <p className="eyebrow">Sorrel &amp; Fig</p>
            <h1>{c.name}</h1>
            <p className="lede">{c.blurb}</p>
            <SubFilter subs={subs} />
          </div>
        </section>
        <div className="wrap">
          <p className="count" id="count">
            {list.length} things, all gift wrapped for free
          </p>
          <div className="grid" id="grid">
            {list.map((item, n) => (
              <div key={item.id} data-sub={sub(item)}>
                <ProductCard item={item} priority={n < 4} />
              </div>
            ))}
          </div>
          <div className="section" />
        </div>
      </main>
      <Footer />
    </>
  );
}
