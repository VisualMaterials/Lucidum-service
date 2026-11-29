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
 * Shopify-style product CSV export adapter.
 *
 * Column headers follow Shopify's current product CSV template
 * (https://help.shopify.com/en/manual/products/import-export/using-csv, read
 * 29 Nov 2026). The first row of a product carries product fields; further
 * rows with the same `URL handle` carry only variant fields.
 *
 * | CSV column                                  | CatalogItem / Variant field | Notes                                               |
 * | ------------------------------------------- | --------------------------- | --------------------------------------------------- |
 * | URL handle                                  | item.id                     |                                                     |
 * | Title                                       | item.title                  |                                                     |
 * | Description                                 | item.description            | HTML; tags stripped, basic entities decoded         |
 * | Vendor                                      | item.brand                  |                                                     |
 * | Type                                        | item.category               | Lower-cased                                         |
 * | Tags                                        | item.tags                   | Comma-separated                                     |
 * | Status                                      | (filter)                    | Only `active` products are loaded                   |
 * | (none)                                      | item.url                    | store base_url + "/products/" + handle              |
 * | Product image URL                           | item.image_url              |                                                     |
 * | Image alt text                              | item.image_alt              | Falls back to title                                 |
 * | <Name> (product.metafields.<ns>.<key>)      | attributes[key]             | Any namespace                                       |
 * | Weight value (grams)                        | attributes.weight_g         | From the first variant row                          |
 * | SKU                                         | variant.sku                 |                                                     |
 * | Option1/2/3 name + value                    | variant.options             | Names lower-cased; "Title"/"Default Title" = none   |
 * | Price                                       | variant.prices              | In the sidecar's base_currency                      |
 * | Price / <Market>                            | variant.prices              | Via sidecar shopify_market_currencies               |
 * | Inventory quantity                          | variant.stock               | Single-location stores only (Shopify's own rule)    |
 * | (none)                                      | item.shipping               | Not in product CSV: from the store sidecar          |
 * | (none)                                      | item.returns_policy         | From the store sidecar                              |
 */

/** Minimal RFC 4180 CSV parser: quoted fields, doubled quotes, CRLF or LF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c !== ""));
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };

function htmlToText(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, e: string) => ENTITIES[e] ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

const METAFIELD = /^.*\(product\.metafields\.[^.]+\.([^)]+)\)$/;
const MARKET_PRICE = /^Price \/ (.+)$/;

export function parseShopifyExport(csv: string, store: StoreSidecar): Catalog {
  const [header, ...body] = parseCsv(csv);
  if (!header) return catalogFrom(store, []);
  const records = body.map((cells) => Object.fromEntries(header.map((h, i) => [h.trim(), cells[i] ?? ""])));
  const get = (r: Record<string, string>, col: string): string => (r[col] ?? "").trim();

  const groups = new Map<string, Record<string, string>[]>();
  for (const r of records) {
    const handle = get(r, "URL handle");
    if (!handle) throw new Error("Shopify row without URL handle");
    groups.set(handle, [...(groups.get(handle) ?? []), r]);
  }

  const items: CatalogItem[] = [];
  for (const [handle, rows] of groups) {
    const first = rows[0];
    if (!first) continue;
    if (get(first, "Status") !== "" && get(first, "Status").toLowerCase() !== "active") continue;

    const optionNames = [1, 2, 3].map((n) => get(first, `Option${n} name`));
    const attributes: Record<string, string> = {};
    for (const col of header) {
      const key = METAFIELD.exec(col.trim())?.[1];
      const value = get(first, col.trim());
      if (key && value) attributes[key] = value;
    }
    const weight = get(first, "Weight value (grams)");
    if (weight && Number(weight) > 0) attributes.weight_g = String(Math.round(Number(weight)));

    const variants: Variant[] = rows.map((r) => {
      const sku = get(r, "SKU");
      const ctx = `Shopify ${handle} ${sku || "(no SKU)"}`;
      if (!sku) throw new Error(`${ctx}: SKU is required`);
      const options: Record<string, string> = {};
      optionNames.forEach((name, i) => {
        const value = get(r, `Option${i + 1} value`);
        if (name && value && !(name === "Title" && value === "Default Title")) options[name.toLowerCase()] = value;
      });
      const prices: Money[] = [{ amount: toAmount(get(r, "Price"), ctx), currency: store.base_currency }];
      for (const col of header) {
        const market = MARKET_PRICE.exec(col.trim())?.[1];
        const value = get(r, col.trim());
        if (!market || !value) continue;
        const currency = store.shopify_market_currencies?.[market];
        if (!currency) throw new Error(`${ctx}: no currency for market "${market}" in store sidecar`);
        prices.push({ amount: toAmount(value, ctx), currency: asCurrency(currency, ctx) });
      }
      const stock = Number(get(r, "Inventory quantity") || "0");
      if (!Number.isInteger(stock) || stock < 0) throw new Error(`${ctx}: Inventory quantity must be a whole number`);
      return { sku, title: variantTitle(options), options, prices: sortPrices(store, prices), stock };
    });

    const title = get(first, "Title");
    items.push({
      id: handle,
      title,
      brand: get(first, "Vendor"),
      category: get(first, "Type").toLowerCase(),
      description: htmlToText(get(first, "Description")),
      tags: get(first, "Tags")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      attributes,
      url: `${store.base_url.replace(/\/$/, "")}/products/${handle}`,
      image_url: get(first, "Product image URL"),
      image_alt: get(first, "Image alt text") || title,
      variants,
      shipping: shippingFor(store, handle),
      returns_policy: store.returns_policy,
    });
  }
  return catalogFrom(store, items);
}
