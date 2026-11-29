import type { Catalog, CatalogItem, Money, Variant } from "@agent-ready/contracts";
import {
  asCurrency,
  catalogFrom,
  type StoreSidecar,
  shippingFor,
  sortPrices,
  toAmount,
  variantTitle,
} from "./store-sidecar.ts";

/**
 * ACP-style product feed adapter (JSON Lines, one row per variant).
 *
 * Field names follow OpenAI's product feed spec for Agentic Commerce
 * (https://developers.openai.com/commerce/specs/feed, read 29 Nov 2026). This
 * adapter is "ACP-style": it reads the subset below and has not been validated
 * against an official schema. Fields prefixed `x_` are this project's own
 * extensions for things the spec has no field for; they are not part of ACP.
 *
 * | Feed field                         | CatalogItem / Variant field   | Notes                                                    |
 * | ---------------------------------- | ----------------------------- | -------------------------------------------------------- |
 * | group_id (alias item_group_id)     | item.id                       | Rows sharing it are one product                          |
 * | item_id                            | variant.sku                   |                                                          |
 * | title                              | item.title                    | From the group's first row                               |
 * | description                        | item.description              | Plain text                                               |
 * | brand                              | item.brand                    |                                                          |
 * | product_category                   | item.category                 | Last ">" segment, lower-cased                            |
 * | url                                | item.url                      |                                                          |
 * | image_url                          | item.image_url                |                                                          |
 * | (none)                             | item.image_alt                | Feed has no alt text; title is used                      |
 * | material                           | attributes.material           |                                                          |
 * | gender                             | attributes.gender             | male→mens, female→womens, unisex→unisex                  |
 * | weight + item_weight_unit          | attributes.weight_g           | g or kg, converted to grams; first row                   |
 * | variant_dict                       | variant.options               | Keys lower-cased; title = values joined (" / ")          |
 * | price ("79.99 USD")                | variant.prices[0..]           | Spec allows one price per row                            |
 * | x_additional_prices (["… EUR"])    | variant.prices[1..]           | Extension: the spec has no per-currency prices           |
 * | x_inventory_quantity               | variant.stock                 | Extension: the spec page lists `availability` only       |
 * | availability                       | (check only)                  | out_of_stock with stock > 0 is rejected as inconsistent  |
 * | x_tags                             | item.tags                     | Extension                                                |
 * | x_attributes                       | item.attributes (merged)      | Extension for store-specific attributes                  |
 * | is_eligible_search (enable_search) | (filter)                      | `false` rows are skipped                                 |
 * | shipping, return_policy            | (ignored)                     | No delivery days / not text: taken from store sidecar    |
 */
export interface AcpRow {
  item_id: string;
  group_id?: string;
  item_group_id?: string;
  title: string;
  description: string;
  brand: string;
  product_category?: string;
  url: string;
  image_url: string;
  material?: string;
  gender?: "male" | "female" | "unisex";
  weight?: number | string;
  item_weight_unit?: "g" | "kg" | "oz" | "lb";
  variant_dict?: Record<string, string>;
  price: string;
  availability: "in_stock" | "out_of_stock" | "pre_order" | "backorder" | "unknown";
  is_eligible_search?: boolean;
  enable_search?: boolean;
  x_additional_prices?: string[];
  x_inventory_quantity: number;
  x_tags?: string[];
  x_attributes?: Record<string, string>;
}

const GENDER = { male: "mens", female: "womens", unisex: "unisex" } as const;

function parseMoney(raw: string, context: string): Money {
  const m = /^\s*(\S+)\s+([A-Z]{3})\s*$/.exec(raw);
  if (!m?.[1] || !m[2]) throw new Error(`${context}: price must look like "79.99 USD", got "${raw}"`);
  return { amount: toAmount(m[1], context), currency: asCurrency(m[2], context) };
}

function grams(row: AcpRow): string | undefined {
  if (row.weight === undefined || row.weight === "") return undefined;
  const w = Number(row.weight);
  const unit = row.item_weight_unit ?? "g";
  if (unit === "g") return String(Math.round(w));
  if (unit === "kg") return String(Math.round(w * 1000));
  throw new Error(`ACP row ${row.item_id}: weight unit "${unit}" not supported (use g or kg)`);
}

export function parseAcpFeed(jsonl: string, store: StoreSidecar): Catalog {
  const rows = jsonl
    .split(/\r?\n/)
    .map((line, i) => ({ line: line.trim(), n: i + 1 }))
    .filter(({ line }) => line !== "")
    .map(({ line, n }) => {
      try {
        return JSON.parse(line) as AcpRow;
      } catch {
        throw new Error(`ACP feed line ${n} is not valid JSON`);
      }
    })
    .filter((r) => (r.is_eligible_search ?? r.enable_search) !== false);

  const groups = new Map<string, AcpRow[]>();
  for (const row of rows) {
    const id = row.group_id ?? row.item_group_id ?? row.item_id;
    groups.set(id, [...(groups.get(id) ?? []), row]);
  }

  const items: CatalogItem[] = [];
  for (const [id, group] of groups) {
    const first = group[0];
    if (!first) continue;
    const attributes: Record<string, string> = { ...first.x_attributes };
    if (first.material) attributes.material = first.material;
    if (first.gender) attributes.gender = GENDER[first.gender];
    const weight = grams(first);
    if (weight) attributes.weight_g = weight;

    const variants: Variant[] = group.map((row) => {
      const ctx = `ACP row ${row.item_id}`;
      if (!Number.isInteger(row.x_inventory_quantity) || row.x_inventory_quantity < 0) {
        throw new Error(`${ctx}: x_inventory_quantity must be a whole number >= 0`);
      }
      if (row.availability === "out_of_stock" && row.x_inventory_quantity > 0) {
        throw new Error(`${ctx}: availability is out_of_stock but x_inventory_quantity is ${row.x_inventory_quantity}`);
      }
      const options = Object.fromEntries(Object.entries(row.variant_dict ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
      const prices = [row.price, ...(row.x_additional_prices ?? [])].map((p) => parseMoney(p, ctx));
      return {
        sku: row.item_id,
        title: variantTitle(options),
        options,
        prices: sortPrices(store, prices),
        stock: row.x_inventory_quantity,
      };
    });

    items.push({
      id,
      title: first.title,
      brand: first.brand,
      category: (first.product_category?.split(">").at(-1) ?? "").trim().toLowerCase(),
      description: first.description,
      tags: [...(first.x_tags ?? [])],
      attributes,
      url: first.url,
      image_url: first.image_url,
      image_alt: first.title,
      variants,
      shipping: shippingFor(store, id),
      returns_policy: store.returns_policy,
    });
  }
  return catalogFrom(store, items);
}
