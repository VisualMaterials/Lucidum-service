import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { CatalogFile, CatalogItem } from "./schema";
import { CatalogValidationError, validateCatalogFile } from "./validate";

/**
 * Where a catalogue comes from. Spec 01 supports local JSON files in the `CatalogFile`
 * shape; spec 02 adds feed loaders (ACP, Shopify, etc.) by extending this union.
 */
export type CatalogSource = string | URL;

/** Read, parse and validate a catalogue file. Throws `CatalogValidationError` if invalid. */
export async function loadCatalogFile(source: CatalogSource): Promise<CatalogFile> {
  const path = source instanceof URL ? fileURLToPath(source) : source;
  const raw = await readFile(path, "utf8");
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    throw new CatalogValidationError(path, [
      { path: "/", message: `invalid JSON: ${String(err)}` },
    ]);
  }
  const issues = validateCatalogFile(data);
  if (issues.length > 0) throw new CatalogValidationError(path, issues);
  return data as CatalogFile;
}

/** Load and validate a catalogue, returning its items. */
export async function loadCatalog(source: CatalogSource): Promise<CatalogItem[]> {
  return (await loadCatalogFile(source)).items;
}
