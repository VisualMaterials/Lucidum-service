import { fileURLToPath } from "node:url";

/** Repository-relative fixture path promised to specs 02–04. */
export const NORTHFIELD_FIXTURE_RELATIVE = "fixtures/northfield/catalog.json";

/** Absolute path to the Northfield demo catalogue (fictional store). */
export const NORTHFIELD_FIXTURE_PATH = fileURLToPath(
  new URL(`../../../${NORTHFIELD_FIXTURE_RELATIVE}`, import.meta.url),
);

/** Absolute path to the exported JSON Schema file. */
export const CATALOG_SCHEMA_PATH = fileURLToPath(
  new URL("../schema/catalog.schema.json", import.meta.url),
);
