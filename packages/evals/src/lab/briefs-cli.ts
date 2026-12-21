// pnpm lab:briefs [--write] [--explain <brief id>]
//
//   (no flags)          Recompute every brief's `satisfying` from the three lab catalogues and fail if any
//                       stored list has drifted, or a brief is malformed.
//   --write             Rewrite evals/lab/briefs.jsonl with the recomputed lists (after a catalogue change).
//                       Read the diff: a changed list can make a brief's `notes` wrong.
//   --explain <id>      For one brief, list every product and the constraints it fails.
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  BRIEFS_PATH,
  checkBriefs,
  computeSatisfying,
  LAB_CLOCK,
  LAB_STORES,
  loadBriefs,
  loadLabCatalogs,
  unmetConstraints,
} from "./briefs.ts";

const { values } = parseArgs({ options: { write: { type: "boolean" }, explain: { type: "string" } } });
const catalogs = loadLabCatalogs();
const briefs = loadBriefs();

if (values.explain) {
  const b = briefs.find((x) => x.id === values.explain);
  if (!b) throw new Error(`no brief ${values.explain}`);
  console.log(`${b.id} (${b.shopper_country}, clock ${LAB_CLOCK}): ${b.text}`);
  for (const store of LAB_STORES)
    for (const item of catalogs[store].items) {
      const unmet = unmetConstraints(b, item, catalogs[store]);
      console.log(
        `${unmet.length ? "  ✗" : "  ✓"} ${store}:${item.id} ${item.title}${unmet.length ? ` (${unmet.join("; ")})` : ""}`,
      );
    }
  process.exit(0);
}

if (values.write) {
  const lines = briefs.map((b) => JSON.stringify({ ...b, satisfying: computeSatisfying(b, catalogs) }));
  writeFileSync(BRIEFS_PATH, `${lines.join("\n")}\n`);
  console.log(`wrote ${briefs.length} briefs`);
}

const problems = checkBriefs(values.write ? loadBriefs() : briefs, catalogs);
for (const p of problems) console.log(`✗ ${p.id}: ${p.problem}`);
if (problems.length) process.exit(1);
console.log(`✓ ${briefs.length} briefs match the catalogues`);
