/** Writes packages/catalog-core/schema/catalog.schema.json from the TypeBox definitions. */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { CATALOG_SCHEMA_PATH, renderCatalogJsonSchema } from "@lucidum/catalog-core";

await mkdir(dirname(CATALOG_SCHEMA_PATH), { recursive: true });
await writeFile(CATALOG_SCHEMA_PATH, renderCatalogJsonSchema());
console.log(`Wrote ${CATALOG_SCHEMA_PATH}`);
