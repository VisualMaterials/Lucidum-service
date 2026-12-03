// Writes data.json for the prototype from the real catalogue (CLAUDE.md: no invented product data),
// and copies the approved product photos next to the page. Run: node build-data.ts
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadCatalog } from "../../packages/catalog-core/src/index.ts";

const root = join(import.meta.dirname, "..", "..");
const meta = JSON.parse(readFileSync(join(root, "apps/storefront/src/data/photo-meta.json"), "utf8"));
const catalog = loadCatalog();
const LOW = 3;
const ORDER = ["jackets", "footwear", "bags", "camping", "accessories"];
const NAMES: Record<string, string> = {
  jackets: "Jackets",
  footwear: "Footwear",
  bags: "Packs",
  camping: "Camping",
  accessories: "Accessories",
};

const stock = (n: number) => (n === 0 ? "out" : n <= LOW ? "low" : "in");
const itemStock = (vs: { stock: number }[]) => {
  if (vs.every((v) => v.stock === 0)) return "out";
  return vs.some((v) => v.stock > LOW) ? "in" : "low";
};
const priceFrom = (item: (typeof catalog.items)[number], currency: string) => {
  const ps = item.variants.flatMap((v) => v.prices.filter((p) => p.currency === currency).map((p) => Number(p.amount)));
  return ps.length ? `${Math.min(...ps).toFixed(2)} ${currency}` : null;
};

mkdirSync(join(import.meta.dirname, "photos"), { recursive: true });
const photographed = catalog.items
  .filter((i) => meta.photos[i.id]?.some((p: { kind: string }) => p.kind === "hero"))
  .map((i) => {
    const hero = meta.photos[i.id].find((p: { kind: string }) => p.kind === "hero");
    for (const w of [640, 1080]) {
      copyFileSync(
        join(root, `apps/storefront/public/photos/${i.id}/hero-${w}.webp`),
        join(import.meta.dirname, `photos/${i.id}-${w}.webp`),
      );
    }
    return {
      id: i.id,
      title: i.title,
      category: NAMES[i.category] ?? i.category,
      path: new URL(i.url).pathname,
      prices: Object.fromEntries(["GBP", "EUR", "USD"].map((c) => [c, priceFrom(i, c)])),
      stock: itemStock(i.variants),
      sizes: i.variants.map((v) => ({ label: Object.values(v.options)[0] ?? v.title, stock: stock(v.stock) })),
      alt: hero.alt,
      attributes: i.attributes,
    };
  });

const data = {
  generated: "from packages/catalog-core (the Northfield fixture)",
  categories: ORDER.map((c) => ({
    id: c,
    name: NAMES[c],
    count: catalog.items.filter((i) => i.category === c).length,
  })),
  total: catalog.items.length,
  photographed,
};
writeFileSync(join(import.meta.dirname, "data.json"), `${JSON.stringify(data, null, 2)}\n`);
console.log(`data.json: ${data.total} items, ${photographed.length} photographed`);
