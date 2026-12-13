// Build-time data for the site chrome (header, mega menu, announcement strip, footer).
// Server components only: everything here is read from the catalogue, nothing is typed in.
import type { Dispatch } from "@agent-ready/contracts";
import {
  CATEGORY_ORDER,
  catalog,
  type EditorialPhoto,
  editorialPhoto,
  getItem,
  inCategory,
  items,
  productPath,
} from "./catalog";
import { categoryName, MARKETS } from "./format";

export interface MenuCategory {
  id: string;
  name: string;
  count: number;
  items: { id: string; title: string; path: string }[];
  /** The category's editorial image (E01–E05), linking to the product it shows or else the category. */
  card?: { title: string; path: string; photo: EditorialPhoto };
}

/** Which editorial image stands for each category (image-prompts.md, E01–E05). */
const CATEGORY_IMAGE: Record<string, string> = {
  jackets: "E01",
  footwear: "E02",
  bags: "E03",
  camping: "E04",
  accessories: "E05",
};

function categoryCard(c: string) {
  const photo = editorialPhoto(CATEGORY_IMAGE[c] ?? "");
  if (!photo) return undefined;
  const shown = photo.product ? getItem(photo.product) : undefined;
  return shown
    ? { title: shown.title, path: productPath(shown), photo }
    : { title: `All ${categoryName(c).toLowerCase()}`, path: `/c/${c}`, photo };
}

export function menuCategories(): MenuCategory[] {
  return CATEGORY_ORDER.filter((c) => inCategory(c).length > 0).map((c) => {
    const list = inCategory(c);
    return {
      id: c,
      name: categoryName(c),
      count: list.length,
      items: list.map((i) => ({ id: i.id, title: i.title, path: productPath(i) })),
      card: categoryCard(c),
    };
  });
}

/** Delivery facts per market, for the announcement strip. */
export interface MarketDelivery {
  country: string;
  /** Every product offers a 1-day service to this country. */
  nextDay: boolean;
  /** The widest standard window across the range, in working days. */
  min: number;
  max: number;
}
export interface DeliveryFacts {
  dispatch?: Dispatch;
  markets: MarketDelivery[];
  /** The returns policy, when every product states the same one. */
  returns?: string;
}

export function deliveryFacts(): DeliveryFacts {
  const markets = MARKETS.map(({ country }) => {
    const options = items.flatMap((i) => i.shipping.filter((s) => s.country === country));
    const nextDay =
      items.length > 0 &&
      items.every((i) => i.shipping.some((s) => s.country === country && s.min_days === 1 && s.max_days === 1));
    const standard = options.filter((s) => s.max_days > 1);
    return {
      country,
      nextDay,
      min: standard.length ? Math.min(...standard.map((s) => s.min_days)) : 0,
      max: standard.length ? Math.max(...standard.map((s) => s.max_days)) : 0,
    };
  }).filter((m) => m.max > 0 || m.nextDay);
  const policies = new Set(items.map((i) => i.returns_policy).filter(Boolean));
  return {
    dispatch: catalog.store.dispatch,
    markets,
    returns: policies.size === 1 ? [...policies][0] : undefined,
  };
}
