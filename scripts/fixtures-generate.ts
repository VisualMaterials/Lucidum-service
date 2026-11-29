/**
 * Writes the FICTIONAL Northfield Outdoor Supply demo catalogue.
 * Usage: pnpm fixtures:generate [--seed <int>] [--out <path>]
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import {
  DEFAULT_SEED,
  NORTHFIELD_FIXTURE_PATH,
  generateNorthfieldCatalog,
  serializeCatalog,
  validateCatalogFile,
} from "@lucidum/catalog-core";

const { values } = parseArgs({
  options: { seed: { type: "string" }, out: { type: "string" } },
});
const seed = values.seed === undefined ? DEFAULT_SEED : Number(values.seed);
if (!Number.isInteger(seed)) throw new Error(`--seed must be an integer, got "${values.seed}"`);
const out = values.out ?? NORTHFIELD_FIXTURE_PATH;

const catalog = generateNorthfieldCatalog(seed);
const issues = validateCatalogFile(catalog);
if (issues.length > 0) {
  console.error("Generator produced an invalid catalogue:", issues.slice(0, 10));
  process.exit(1);
}
await mkdir(dirname(out), { recursive: true });
await writeFile(out, serializeCatalog(catalog));
const variants = catalog.items.reduce((n, i) => n + i.variants.length, 0);
console.log(`Wrote ${catalog.items.length} items / ${variants} variants (seed ${seed}) to ${out}`);
