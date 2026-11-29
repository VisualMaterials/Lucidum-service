import { loadCatalog } from "@agent-ready/catalog-core";
import { loadCatalogSchema } from "@agent-ready/contracts";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { degradeCatalog } from "../src/degrade.ts";
import { createEvalServer } from "../src/server.ts";
import { parseToolError } from "../src/tool-error.ts";

const full = loadCatalog();
const degraded = degradeCatalog(full);

describe("degraded catalogue", () => {
  it("still validates against the frozen catalogue schema", () => {
    const validate = new Ajv2020({ strict: true, allErrors: true }).compile(loadCatalogSchema());
    expect(validate(degraded), JSON.stringify(validate.errors)).toBe(true);
  });

  it("keeps the same products, SKUs, prices and stock", () => {
    expect(degraded.items.map((i) => i.id)).toEqual(full.items.map((i) => i.id));
    expect(degraded.items.map((i) => i.variants)).toEqual(full.items.map((i) => i.variants));
  });

  it("removes attributes, tags and shipping, and makes titles vague", () => {
    for (const item of degraded.items) {
      expect(item.attributes).toEqual({});
      expect(item.tags).toEqual([]);
      expect(item.shipping).toEqual([]);
      expect(item.title).toBe(`${item.brand} ${item.category}`);
    }
  });

  it("does not mutate the full catalogue", () => {
    expect(loadCatalog()).toEqual(full);
  });

  it("makes shipping calls return UNSUPPORTED_COUNTRY", async () => {
    const r = await createEvalServer(degraded).callTool("get_shipping_options", {
      sku: "NF-004-M",
      ship_to_country: "GB",
    });
    expect(r.isError).toBe(true);
    expect(parseToolError(r)?.error.code).toBe("UNSUPPORTED_COUNTRY");
  });
});
