/**
 * Validates catalogue fixture files against the CatalogFile JSON Schema plus semantic rules.
 * Usage: pnpm fixtures:validate [path ...]   (defaults to the Northfield fixture)
 * Exits 1 on any invalid file.
 */
import {
  CatalogValidationError,
  NORTHFIELD_FIXTURE_PATH,
  loadCatalogFile,
} from "@lucidum/catalog-core";

const paths = process.argv.slice(2).filter((a) => a !== "--");
let failed = false;
for (const path of paths.length > 0 ? paths : [NORTHFIELD_FIXTURE_PATH]) {
  try {
    const file = await loadCatalogFile(path);
    if (!file.store.fictional || !/fictional/i.test(file._notice)) {
      throw new CatalogValidationError(path, [
        { path: "/_notice", message: "demo fixtures must be marked fictional" },
      ]);
    }
    console.log(`OK ${path} (${file.items.length} items)`);
  } catch (err) {
    failed = true;
    console.error(err instanceof Error ? err.message : err);
  }
}
process.exit(failed ? 1 : 0);
