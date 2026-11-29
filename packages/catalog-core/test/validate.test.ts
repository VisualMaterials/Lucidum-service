import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  CatalogValidationError,
  generateNorthfieldCatalog,
  loadCatalog,
  validateCatalogFile,
  validateCatalogItem,
  type CatalogFile,
} from "../src";

const fresh = (): CatalogFile => generateNorthfieldCatalog(3);
const first = (f: CatalogFile) => f.items[0]!;

async function writeTemp(data: unknown): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "lucidum-fixture-"));
  const path = join(dir, "catalog.json");
  await writeFile(path, typeof data === "string" ? data : JSON.stringify(data));
  return path;
}

describe("catalogue validation", () => {
  it("accepts a valid item", () => {
    expect(validateCatalogItem(first(fresh()))).toEqual([]);
  });

  const breakages: [string, (f: CatalogFile) => void, RegExp][] = [
    ["missing title", (f) => delete (first(f) as Partial<{ title: string }>).title, /title/],
    [
      "bad availability",
      (f) => ((first(f).variants[0]!.availability as string) = "maybe"),
      /allowed values/,
    ],
    ["float price", (f) => (first(f).variants[0]!.price.amount = 19.99), /integer/],
    [
      "unknown currency",
      (f) => ((first(f).variants[0]!.price.currency as string) = "EUR"),
      /allowed values/,
    ],
    ["extra field", (f) => Object.assign(first(f), { colour: "red" }), /additional/],
    ["bad updated_at", (f) => (first(f).updated_at = "yesterday"), /date-time/],
    ["no variants", (f) => (first(f).variants = []), /fewer than 1/],
    ["duplicate id", (f) => (f.items[1]!.id = first(f).id), /duplicate id/],
    [
      "duplicate sku",
      (f) => (f.items[1]!.variants[0]!.sku = first(f).variants[0]!.sku),
      /duplicate sku/,
    ],
    [
      "stock mismatch",
      (f) =>
        Object.assign(first(f).variants[0]!, { availability: "out_of_stock", inventory_qty: 5 }),
      /out_of_stock/,
    ],
  ];

  it.each(breakages)("rejects %s", (_name, mutate, pattern) => {
    const file = fresh();
    mutate(file);
    const issues = validateCatalogFile(file);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.map((i) => `${i.path} ${i.message}`).join("\n")).toMatch(pattern);
  });

  it("loadCatalog throws CatalogValidationError on a broken file", async () => {
    const file = fresh();
    first(file).variants[0]!.price.amount = -1;
    await expect(loadCatalog(await writeTemp(file))).rejects.toBeInstanceOf(CatalogValidationError);
    await expect(loadCatalog(await writeTemp("{ not json"))).rejects.toThrow(/invalid JSON/);
  });

  it("`pnpm fixtures:validate` exits non-zero on a broken fixture", async () => {
    const file = fresh();
    delete (first(file) as Partial<{ title: string }>).title;
    const path = await writeTemp(file);
    const run = () =>
      execFileSync("pnpm", ["-s", "fixtures:validate", path], { stdio: "pipe", encoding: "utf8" });
    expect(run).toThrow();
    try {
      run();
    } catch (err) {
      const e = err as { status: number; stderr: string };
      expect(e.status).toBe(1);
      expect(e.stderr).toMatch(/title/);
    }
  });

  it("`pnpm fixtures:validate` rejects fixtures not marked fictional", async () => {
    const file = fresh();
    file.store.fictional = false;
    const path = await writeTemp(file);
    expect(() =>
      execFileSync("pnpm", ["-s", "fixtures:validate", path], { stdio: "pipe" }),
    ).toThrow();
  });
});
