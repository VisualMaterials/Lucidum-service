// The header search overlay's data (spec §4.4.4): the catalogue's cards, prerendered to a static JSON file
// at build and fetched only when a shopper focuses the search field, so it isn't in every page's HTML.
import { categories, items, shopEntry } from "@/lib/catalog";
import { categoryName } from "@/lib/format";

export const dynamic = "force-static";

export function GET() {
  return Response.json({
    entries: items.map(shopEntry),
    categories: categories.map((c) => ({ id: c, name: categoryName(c) })),
  });
}
