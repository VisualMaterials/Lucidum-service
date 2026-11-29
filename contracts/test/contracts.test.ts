import { loadCatalog, NORTHFIELD_FIXTURE_PATH } from "@lucidum/catalog-core";
import { Ajv } from "ajv";
import addFormatsModule from "ajv-formats";
import { describe, expect, it } from "vitest";
import {
  NotImplementedError,
  ToolError,
  ToolErrorPayload,
  getProduct,
  stubHandlers,
  toolContracts,
  toolNames,
} from "../src";

const addFormats =
  (addFormatsModule as unknown as { default?: typeof addFormatsModule }).default ??
  addFormatsModule;
const ajv = addFormats(new Ajv({ allErrors: true, strict: true }));
const contracts = Object.values(toolContracts);

describe("tool contracts", () => {
  it("have unique, MCP-safe snake_case names that match their registry key", () => {
    expect(new Set(toolNames).size).toBe(toolNames.length);
    for (const [key, c] of Object.entries(toolContracts)) {
      expect(c.name).toBe(key);
      expect(c.name).toMatch(/^[a-z][a-z0-9_]{0,63}$/);
    }
  });

  it.each(contracts)("$name: schemas are strict-valid JSON Schema objects", (c) => {
    expect(c.inputSchema.type).toBe("object");
    expect(c.outputSchema.type).toBe("object");
    expect(c.inputSchema.additionalProperties).toBe(false);
    expect(() => ajv.compile(c.inputSchema)).not.toThrow();
    expect(() => ajv.compile(c.outputSchema)).not.toThrow();
  });

  it.each(contracts)("$name: has a selection-quality description and annotations", (c) => {
    expect(c.title.length).toBeGreaterThan(0);
    expect(c.description.length).toBeGreaterThanOrEqual(80);
    expect(c.description.length).toBeLessThanOrEqual(600);
    expect(c.annotations.readOnlyHint).toBe(true);
  });

  it.each(contracts)("$name: every example validates against inputSchema", (c) => {
    expect(c.examples.length).toBeGreaterThan(0);
    const validate = ajv.compile(c.inputSchema);
    for (const ex of c.examples) expect(validate(ex), JSON.stringify(validate.errors)).toBe(true);
  });

  it.each(contracts)("$name: rejects unknown input properties", (c) => {
    expect(ajv.compile(c.inputSchema)({ ...c.examples[0], not_a_field: 1 })).toBe(false);
  });

  it("example ids and SKUs exist in the Northfield fixture (fictional)", async () => {
    const items = await loadCatalog(NORTHFIELD_FIXTURE_PATH);
    const ids = new Set(items.map((i) => i.id));
    const skus = new Set(items.flatMap((i) => i.variants.map((v) => v.sku)));
    for (const c of contracts) {
      for (const ex of c.examples as Record<string, unknown>[]) {
        if (typeof ex.id === "string") expect(ids, `${c.name} id`).toContain(ex.id);
        for (const sku of (ex.skus as string[] | undefined) ?? []) expect(skus).toContain(sku);
      }
    }
  });

  it("get_product outputSchema accepts a real fixture item", async () => {
    const [item] = await loadCatalog(NORTHFIELD_FIXTURE_PATH);
    expect(ajv.compile(getProduct.outputSchema)({ item })).toBe(true);
  });

  it("ToolError payloads match ToolErrorPayload", () => {
    const payload = new ToolError("NOT_FOUND", "no such product").toPayload();
    expect(ajv.compile(ToolErrorPayload)(payload)).toBe(true);
  });
});

describe("stub handlers", () => {
  it("cover every tool", () => {
    expect(Object.keys(stubHandlers).sort()).toEqual([...toolNames].sort());
  });

  it.each(toolNames)("%s rejects with NotImplementedError", async (name) => {
    const handler = stubHandlers[name] as (input: unknown, ctx: object) => Promise<unknown>;
    const err = await handler(toolContracts[name].examples[0], {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NotImplementedError);
    expect((err as NotImplementedError).toPayload()).toEqual({
      code: "NOT_IMPLEMENTED",
      message: expect.stringContaining(name),
    });
  });
});
