import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  AVAILABILITY,
  DEFAULT_SEED,
  NORTHFIELD_FIXTURE_PATH,
  generateNorthfieldCatalog,
  loadCatalog,
  serializeCatalog,
  validateCatalogFile,
} from "../src";

describe("Northfield fixture generator (fictional data)", () => {
  it("is byte-identical for the same seed", () => {
    const a = serializeCatalog(generateNorthfieldCatalog(42));
    const b = serializeCatalog(generateNorthfieldCatalog(42));
    expect(a).toBe(b);
  });

  it("differs for a different seed", () => {
    expect(serializeCatalog(generateNorthfieldCatalog(1))).not.toBe(
      serializeCatalog(generateNorthfieldCatalog(2)),
    );
  });

  it("matches the committed fixture (run `pnpm fixtures:generate` if this fails)", async () => {
    const committed = await readFile(NORTHFIELD_FIXTURE_PATH, "utf8");
    expect(committed === serializeCatalog(generateNorthfieldCatalog(DEFAULT_SEED))).toBe(true);
  });

  it.each([1, 7, DEFAULT_SEED, 99999])("meets the spec shape for seed %i", (seed) => {
    const file = generateNorthfieldCatalog(seed);
    expect(validateCatalogFile(file)).toEqual([]);
    expect(file.store.fictional).toBe(true);
    expect(file._notice).toMatch(/fictional/i);
    expect(file.items.length).toBeGreaterThanOrEqual(150);
    expect(file.items.length).toBeLessThanOrEqual(300);

    const categories = new Set(file.items.map((i) => i.category));
    expect(categories.size).toBeGreaterThanOrEqual(4);
    expect(categories.size).toBeLessThanOrEqual(6);

    const variants = file.items.flatMap((i) => i.variants);
    expect(new Set(variants.map((v) => v.price.currency))).toEqual(new Set(["GBP", "USD"]));
    expect(new Set(variants.map((v) => v.availability))).toEqual(new Set(AVAILABILITY));
    expect(file.items.some((i) => i.variants.length > 1)).toBe(true);
    expect(file.items.every((i) => i.shipping.length > 0)).toBe(true);
    expect(file.items.every((i) => new URL(i.url).hostname.endsWith(".example"))).toBe(true);
  });

  it("loads through loadCatalog()", async () => {
    const items = await loadCatalog(NORTHFIELD_FIXTURE_PATH);
    expect(items.length).toBeGreaterThan(0);
  });
});
