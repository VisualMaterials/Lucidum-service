// Build-time access to the catalogue the MCP server serves (server components only).
import { loadCatalog } from "@agent-ready/catalog-core";
import type { CatalogItem } from "@agent-ready/contracts";
import photoMeta from "../data/photo-meta.json";

// STOREFRONT_CATALOG is for tests only: the hostile-catalogue test builds the site from injected values.
export const catalog = loadCatalog(process.env.STOREFRONT_CATALOG || undefined);
export const items: CatalogItem[] = catalog.items;
export const CATEGORY_ORDER = ["jackets", "footwear", "bags", "camping", "accessories"] as const;

export const categories = CATEGORY_ORDER.filter((c) => items.some((i) => i.category === c));
export const inCategory = (c: string) => items.filter((i) => i.category === c);
export const getItem = (id: string) => items.find((i) => i.id === id);

export interface Photo {
  kind: "hero" | "angle" | "detail" | "scene";
  alt: string;
  w: number;
  h: number;
  widths: number[];
}
const photos = (photoMeta as { photos: Record<string, Photo[]> }).photos;
export const photosFor = (id: string): Photo[] => photos[id] ?? [];
export const heroPhoto = (id: string) => photosFor(id).find((p) => p.kind === "hero");
export const anglePhoto = (id: string) => photosFor(id).find((p) => p.kind === "angle");
export const scenePhoto = (id: string) => photosFor(id).find((p) => p.kind === "scene");
export const photographed = items.filter((i) => heroPhoto(i.id));

/** The store path for a product: the same path the catalogue's `url` uses. */
export const productPath = (item: CatalogItem) => new URL(item.url).pathname;

/** What a product card needs: the item, its hero and second angle, and its store path. */
export const shopEntry = (item: CatalogItem) => ({
  item,
  photos: { hero: heroPhoto(item.id), angle: anglePhoto(item.id) },
  path: productPath(item),
});
