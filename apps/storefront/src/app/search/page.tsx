import type { Metadata } from "next";
import { SearchClient } from "@/components/search-client";
import { catalog, categories, items, shopEntry } from "@/lib/catalog";
import { categoryName } from "@/lib/format";

export const metadata: Metadata = { title: "Search" };

export default function SearchPage() {
  return (
    <SearchClient
      entries={items.map(shopEntry)}
      dispatch={catalog.store.dispatch}
      categories={categories.map((c) => ({ id: c, name: categoryName(c) }))}
    />
  );
}
