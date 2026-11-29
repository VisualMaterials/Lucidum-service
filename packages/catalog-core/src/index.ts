import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Catalog } from "@agent-ready/contracts";

export type { Catalog, CatalogItem, Money, ShippingOption, Variant } from "@agent-ready/contracts";

/** Path to the fictional Northfield store's native-format catalogue. */
export const NORTHFIELD_FIXTURE_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../fixtures/northfield/catalog.json",
);

/**
 * Load a catalogue in the native format (contracts/catalog.schema.json).
 * Feed adapters for ACP-style and Shopify-style exports are added in spec 02.
 * This loader does not validate; callers that accept untrusted files should.
 */
export function loadCatalog(path: string = NORTHFIELD_FIXTURE_PATH): Catalog {
  return JSON.parse(readFileSync(path, "utf8")) as Catalog;
}
