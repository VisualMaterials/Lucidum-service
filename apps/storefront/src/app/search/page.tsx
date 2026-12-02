import type { Metadata } from "next";
import { SearchClient } from "@/components/search-client";
import { categories, heroPhoto, items } from "@/lib/catalog";
import { categoryName } from "@/lib/format";

export const metadata: Metadata = { title: "Search" };

export default function SearchPage() {
  const withPhotos = items.map((item) => ({ item, photo: heroPhoto(item.id) ?? null }));
  return (
    <div className="wrap pt-10">
      <h1 className="text-[2.375rem] md:text-[3.125rem]">Search</h1>
      <SearchClient entries={withPhotos} categories={categories.map((c) => ({ id: c, name: categoryName(c) }))} />
    </div>
  );
}
