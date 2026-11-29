// The mock structuredContent must match the frozen output schemas exactly, and
// the exported resources must match the URIs the tool definitions point at.
import { loadCatalog } from "@agent-ready/catalog-core";
import { loadErrorSchema, loadToolDefinitions, parseToolError, UI_RESOURCE_URIS } from "@agent-ready/contracts";
import { RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { listUiResources, MCP_APP_MIME_TYPE, UI_RESOURCES, uiResourceMeta } from "../src/index";
import { mockCheckAvailability, mockGetProduct, mockSearch, toToolResult } from "../src/mock/northfield";

const catalog = loadCatalog();
const tools = Object.fromEntries(loadToolDefinitions().map((t) => [t.name, t]));
const ajv = new Ajv2020({ strict: false });
const validator = (name: string) => {
  const tool = tools[name];
  if (!tool) throw new Error(name);
  return ajv.compile(tool.outputSchema);
};

describe("mock data matches the frozen output schemas", () => {
  it("search_products", () => {
    const validate = validator("search_products");
    for (const currency of ["GBP", "USD", "EUR"] as const) {
      expect(validate(mockSearch(catalog, { currency })), JSON.stringify(validate.errors)).toBe(true);
    }
  });
  it("get_product", () => {
    const validate = validator("get_product");
    for (const item of catalog.items) expect(validate(mockGetProduct(catalog, item.id))).toBe(true);
  });
  it("check_availability", () => {
    const validate = validator("check_availability");
    const out = mockCheckAvailability(catalog, { sku: "NF-001-S", quantity: 1, ship_to_country: "US" });
    expect(validate(out), JSON.stringify(validate.errors)).toBe(true);
  });
});

describe("mock tool errors follow the error contract", () => {
  it("carry the ToolError as JSON text with no structuredContent", () => {
    const validate = ajv.compile(loadErrorSchema());
    const outputs = [
      mockGetProduct(catalog, "nf-999"),
      mockCheckAvailability(catalog, { sku: "NOPE", quantity: 1, ship_to_country: "GB" }),
      mockCheckAvailability(catalog, { sku: "NF-017-STD", quantity: 1, ship_to_country: "US" }),
    ];
    for (const out of outputs) {
      const result = toToolResult(out);
      expect(result.isError).toBe(true);
      expect(result).not.toHaveProperty("structuredContent");
      const parsed = parseToolError(result);
      expect(validate(parsed), JSON.stringify(validate.errors)).toBe(true);
    }
  });
});

describe("exported UI resources", () => {
  it("cover exactly the URIs the tools declare in _meta.ui.resourceUri", () => {
    for (const r of UI_RESOURCES) expect(tools[r.tool]?._meta?.ui?.resourceUri).toBe(r.uri);
    expect(UI_RESOURCES.map((r) => r.uri).sort()).toEqual(Object.values(UI_RESOURCE_URIS).sort());
  });
  it("use the SDK's MCP Apps MIME type", () => {
    expect(MCP_APP_MIME_TYPE).toBe(RESOURCE_MIME_TYPE);
  });
  it("list as resources/list entries with the MCP Apps MIME type", () => {
    const listed = listUiResources({ imageDomains: ["https://cdn.example"] });
    expect(listed.map((r) => r.uri)).toEqual(UI_RESOURCES.map((r) => r.uri));
    for (const r of listed) {
      expect(r.mimeType).toBe(RESOURCE_MIME_TYPE);
      expect(r._meta.ui.csp.resourceDomains).toEqual(["https://cdn.example"]);
    }
  });
  it("declare no connect domains, only image origins", () => {
    expect(uiResourceMeta({ imageDomains: ["https://cdn.example"] })).toEqual({
      ui: { csp: { resourceDomains: ["https://cdn.example"] }, prefersBorder: false },
    });
  });
});
