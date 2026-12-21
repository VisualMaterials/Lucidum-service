// `pnpm site:check [id ...]`: check site packs under sites/ (all of them, lab packs included, when no id is given).
import { existsSync } from "node:fs";
import { join } from "node:path";
import { checkSitePack, loadSitePacks, SITES_DIR } from "./site.ts";

const ids = process.argv.slice(2);
const dirs = ids.length
  ? ids.map((id) => join(SITES_DIR, id))
  : loadSitePacks(SITES_DIR, { lab: "include" }).map((p) => p.dir);
let failed = false;
for (const dir of dirs) {
  if (!existsSync(join(dir, "site.json"))) {
    process.stderr.write(`✗ ${dir}: no site.json\n`);
    failed = true;
    continue;
  }
  const r = checkSitePack(dir);
  const ok = r.errors.length === 0;
  failed ||= !ok;
  process.stdout.write(`${ok ? "✓" : "✗"} ${r.site}\n`);
  for (const e of r.errors) process.stdout.write(`  error: ${e}\n`);
  for (const w of r.warnings) process.stdout.write(`  warning: ${w}\n`);
}
process.exit(failed ? 1 : 0);
