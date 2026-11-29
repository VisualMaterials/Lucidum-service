import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Catalog } from "@agent-ready/contracts";
import { parseAcpFeed } from "./acp.ts";
import { parseShopifyExport } from "./shopify.ts";
import type { StoreSidecar } from "./store-sidecar.ts";

export type { Catalog, CatalogItem, Money, ShippingOption, Variant } from "@agent-ready/contracts";
export { type AcpRow, parseAcpFeed } from "./acp.ts";
export { parseCsv, parseShopifyExport } from "./shopify.ts";
export type { StoreSidecar } from "./store-sidecar.ts";

/** Path to the fictional Northfield store's native-format catalogue. */
export const NORTHFIELD_FIXTURE_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../fixtures/northfield/catalog.json",
);

/**
 * Load a catalogue in the native format (contracts/catalog.schema.json).
 * This loader does not validate; callers that accept untrusted files should.
 */
export function loadCatalog(path: string = NORTHFIELD_FIXTURE_PATH): Catalog {
  return JSON.parse(readFileSync(path, "utf8")) as Catalog;
}

/** Small ACP-style and Shopify-style sample files for the same three products, plus their store sidecar. */
export const SAMPLE_FEEDS = {
  acp: join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures/samples/acp-feed.jsonl"),
  shopify: join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures/samples/shopify-products.csv"),
  store: join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures/samples/store.json"),
} as const;

const readStore = (path: string): StoreSidecar => JSON.parse(readFileSync(path, "utf8")) as StoreSidecar;

/** Load an ACP-style JSON Lines product feed plus its store sidecar. Not validated; see loadCatalog. */
export function loadAcpFeed(feedPath: string, storePath: string): Catalog {
  return parseAcpFeed(readFileSync(feedPath, "utf8"), readStore(storePath));
}

/** Load a Shopify-style product CSV export plus its store sidecar. Not validated; see loadCatalog. */
export function loadShopifyExport(csvPath: string, storePath: string): Catalog {
  return parseShopifyExport(readFileSync(csvPath, "utf8"), readStore(storePath));
}
