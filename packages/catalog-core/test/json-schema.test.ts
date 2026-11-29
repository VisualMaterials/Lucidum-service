import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { CATALOG_SCHEMA_PATH, renderCatalogJsonSchema } from "../src";

describe("exported JSON Schema", () => {
  it("is in sync with schema.ts (run `pnpm schema:generate` if this fails)", async () => {
    expect((await readFile(CATALOG_SCHEMA_PATH, "utf8")) === renderCatalogJsonSchema()).toBe(true);
  });
});
