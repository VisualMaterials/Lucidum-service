// Build-time data for the Sorrel & Fig storefront: the site pack's catalogue, photos and helpers.
import { join } from "node:path";
import { loadCatalog } from "@agent-ready/catalog-core";
import type { Catalog, CatalogItem } from "@agent-ready/contracts";
import photos from "../data/photos.json";
import { BASE } from "./paths";

export const catalog: Catalog = loadCatalog(join(process.cwd(), "../../sites/sorrel-and-fig/catalog.json"));
export const items: CatalogItem[] = catalog.items;

export const CATEGORIES = [
  { id: "beauty", name: "Beauty", blurb: "Small rituals for skin, lips and long baths.", tint: "peony" },
  { id: "gifts", name: "Gifts", blurb: "Boxed, wrapped and ready to give.", tint: "butter" },
  { id: "home", name: "Home", blurb: "Candles, ceramics and linen for a happier home.", tint: "pistachio" },
] as const;
export type CategoryId = (typeof CATEGORIES)[number]["id"];

export const byId = (id: string) => items.find((i) => i.id === id);
export const inCategory = (c: string) => items.filter((i) => i.category === c);

export const gbp = (item: CatalogItem) => item.variants[0]?.prices.find((p) => p.currency === "GBP")?.amount ?? "0.00";
export const priceLabel = (item: CatalogItem) => `£${Number(gbp(item)).toFixed(gbp(item).endsWith(".00") ? 0 : 2)}`;
export const inStock = (item: CatalogItem) => item.variants.some((v) => v.stock > 0);
export const lowStock = (item: CatalogItem) => item.variants.some((v) => v.stock > 0 && v.stock <= 3);
export const sub = (item: CatalogItem) => item.attributes.subcategory ?? "";

type Manifest = Record<string, { width: number; height: number; widths: number[] }>;
const manifest = photos as Manifest;

export interface Photo {
  src: string;
  srcSet: string;
  width: number;
  height: number;
}

/** A built photo, or undefined while it is still to be made (the card shows a designed placeholder). */
export function photo(name: string): Photo | undefined {
  const m = manifest[name];
  if (!m) return undefined;
  const id = name.replace("-detail", "");
  const kind = name.includes("-detail") ? "detail" : name.startsWith("sf-") ? "hero" : "photo";
  const url = (w: number) => `${BASE}/photos/${id}/${kind}-${w}.webp`;
  const largest = m.widths[m.widths.length - 1] ?? m.width;
  return {
    src: url(largest),
    srcSet: m.widths.map((w) => `${url(w)} ${w}w`).join(", "),
    width: m.width,
    height: m.height,
  };
}

/** Plain data for client components (search, gift finder). */
export const searchIndex = items.map((i) => ({
  id: i.id,
  title: i.title,
  category: i.category,
  sub: sub(i),
  price: Number(gbp(i)),
  tags: i.tags,
  text: [i.title, i.description, ...i.tags, ...Object.values(i.attributes)].join(" ").toLowerCase(),
  inStock: inStock(i),
  usOk: i.shipping.some((s) => s.country === "US"),
  extraDays: (i.shipping.find((s) => s.country === "GB" && s.service === "Next day")?.min_days ?? 1) - 1,
  img: photo(i.id)?.srcSet.split(", ")[0]?.split(" ")[0] ?? null,
}));
export type SearchEntry = (typeof searchIndex)[number];

/** What the bag and checkout pages need to show a line. */
export const bagIndex = Object.fromEntries(
  items.map((i) => [
    i.id,
    {
      title: i.title,
      price: Number(gbp(i)),
      img: photo(i.id)?.srcSet.split(", ")[0]?.split(" ")[0] ?? null,
      tint: CATEGORIES.find((c) => c.id === i.category)?.tint ?? "peony",
      variants: Object.fromEntries(i.variants.map((v) => [v.sku, v.title])),
    },
  ]),
);
export type BagIndex = typeof bagIndex;
