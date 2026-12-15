import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AskTile } from "@/components/ask-tile";
import { ShopBrowser } from "@/components/shop-browser";
import type { DemoId } from "@/components/try-mcp-button";
import { catalog, categories, inCategory, shopEntry } from "@/lib/catalog";
import { categoryName } from "@/lib/format";

export const dynamicParams = false;
export const generateStaticParams = () => categories.map((category) => ({ category }));

type Props = { params: Promise<{ category: string }> };

// The grid's one editorial tile: a question a shopper in this aisle would ask. No facts are stated here.
const ASK: Record<string, { line: string; demo?: DemoId; note?: { href: string; go: string } }> = {
  jackets: { line: "Not sure which shell? Ask what suits a wet weekend on the fells.", demo: "jacket" },
  footwear: { line: "Between sizes, or between boot and shoe? Ask before you choose.", demo: "boot" },
  bags: { line: "Day or overnight? Ask which pack carries a wet weekend's kit." },
  camping: {
    line: "Planning a night out? Ask your assistant to put the whole kit together.",
    note: { href: "/field-notes/packing-for-a-wet-weekend", go: "See it done for a wet weekend" },
  },
  accessories: { line: "Missing a piece? Ask what goes with the kit you already own." },
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: categoryName((await params).category) };
}

export default async function CategoryPage({ params }: Props) {
  const { category } = await params;
  const list = inCategory(category);
  if (!list.length) notFound();
  const ask = ASK[category];
  return (
    <ShopBrowser
      entries={list.map(shopEntry)}
      dispatch={catalog.store.dispatch}
      title={<h1 className="tb-title">{categoryName(category)}</h1>}
      feature={ask ? <AskTile line={ask.line} demo={ask.demo} note={ask.note} /> : undefined}
    />
  );
}
