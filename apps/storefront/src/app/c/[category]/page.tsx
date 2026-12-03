import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Contours } from "@/components/contours";
import { ProductList } from "@/components/product-list";
import { categories, inCategory } from "@/lib/catalog";
import { categoryName } from "@/lib/format";

export const dynamicParams = false;
export const generateStaticParams = () => categories.map((category) => ({ category }));

type Props = { params: Promise<{ category: string }> };

const LINES: Record<string, string> = {
  jackets: "Shells and layers for weather that changes by the hour.",
  footwear: "Boots and shoes for scree, bog and wet grass.",
  bags: "Packs for a day out and for the nights in between.",
  camping: "Shelter, sleep and a hot drink at the end of it.",
  accessories: "The small things you notice when they're missing.",
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: categoryName((await params).category) };
}

export default async function CategoryPage({ params }: Props) {
  const { category } = await params;
  const list = inCategory(category);
  if (!list.length) notFound();
  return (
    <>
      <section className="relative overflow-hidden rule-b">
        <Contours seed={`cat-${category}`} cx={0.78} cy={0.55} className="absolute inset-0 w-full h-full opacity-80" />
        <div className="wrap relative py-14 md:py-20">
          <h1 className="text-[2.5rem] md:text-[3.125rem]">{categoryName(category)}</h1>
          <p className="mt-3 text-[17px] text-ink-2 max-w-[44ch]">{LINES[category]}</p>
          <p className="narrow mt-4 text-[15px] text-ink-2">
            {list.length} {list.length === 1 ? "piece" : "pieces"}
          </p>
        </div>
      </section>
      <div className="wrap mt-10">
        <ProductList items={list} columns={list.length >= 4 ? 4 : 3} />
      </div>
    </>
  );
}
