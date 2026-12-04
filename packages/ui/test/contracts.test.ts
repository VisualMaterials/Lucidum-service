// The mock structuredContent must match the frozen output schemas exactly, and
// the exported resources must match the URIs the tool definitions point at.
import { loadCatalog } from "@agent-ready/catalog-core";
import {
  loadErrorSchema,
  loadPlannedToolDefinitions,
  loadToolDefinitions,
  parseToolError,
  UI_RESOURCE_URIS,
} from "@agent-ready/contracts";
import { RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import {
  BASKET_RESOURCE_URI,
  listUiResources,
  MCP_APP_MIME_TYPE,
  PLANNED_UI_RESOURCES,
  readUiResourceHtml,
  UI_RESOURCES,
  uiResourceMeta,
} from "../src/index";
import {
  createMockServer,
  mockCheckAvailability,
  mockGetProduct,
  mockSearch,
  toToolResult,
} from "../src/mock/northfield";

const catalog = loadCatalog();
const tools = Object.fromEntries(loadToolDefinitions().map((t) => [t.name, t]));
const planned = Object.fromEntries(loadPlannedToolDefinitions().map((t) => [t.name as string, t]));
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

describe("phase 2 mocks match the agreed output schemas (spec 01)", () => {
  const server = createMockServer(catalog, () => new Date("2026-12-07T10:00:00Z"));
  const check = (name: string, out: object) => {
    const tool = planned[name] ?? tools[name];
    if (!tool) throw new Error(name);
    const validate = ajv.compile(tool.outputSchema);
    expect("error" in out, JSON.stringify(out)).toBe(false);
    expect(validate(out), `${name}: ${JSON.stringify(validate.errors)}`).toBe(true);
  };
  it("get_shipping_options with arrival dates and cut-off", () => {
    check("get_shipping_options", server.call("get_shipping_options", { sku: "NF-005-UK9", ship_to_country: "GB" }));
  });
  it("recommend_size: found, needs a measurement, one size", () => {
    check("recommend_size", server.call("recommend_size", { product_id: "nf-005", usual_uk_size: "9" }));
    check("recommend_size", server.call("recommend_size", { product_id: "nf-009", usual_uk_size: "10" }));
    check("recommend_size", server.call("recommend_size", { product_id: "nf-010" }));
  });
  it("basket tools and start_checkout", () => {
    const created = server.call("create_basket", { ship_to_country: "GB", arrive_by: "2026-12-08" }) as {
      basket: { basket_id: string };
    };
    check("create_basket", created);
    const added = server.call("add_to_basket", { basket_id: created.basket.basket_id, sku: "NF-010-STD" }) as {
      basket: { basket_id: string };
    };
    check("add_to_basket", added);
    const more = server.call("add_to_basket", {
      basket_id: added.basket.basket_id,
      sku: "NF-020-STD",
      quantity: 2,
    }) as {
      basket: { basket_id: string };
    };
    check("add_to_basket", more); // with warnings
    check(
      "update_basket_line",
      server.call("update_basket_line", { basket_id: more.basket.basket_id, sku: "NF-010-STD", quantity: 2 }),
    );
    check("get_basket", server.call("get_basket", { basket_id: more.basket.basket_id }));
    check("start_checkout", server.call("start_checkout", { basket_id: more.basket.basket_id }));
  });
  it("an expired basket is a BASKET_EXPIRED tool error", () => {
    const expired = server.baskets.create({ ship_to_country: "GB" }, { expired: true });
    expect(
      parseToolError(toToolResult(server.call("get_basket", { basket_id: expired.basket.basket_id })))?.error.code,
    ).toBe("BASKET_EXPIRED");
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

describe("basket view resource (pending contract change)", () => {
  it("is built and readable but not listed", async () => {
    const { buildUi, DIST_DIR } = await import("../src/build");
    await buildUi();
    expect(readUiResourceHtml(BASKET_RESOURCE_URI, DIST_DIR)).toContain("<title>Basket</title>");
    expect(listUiResources().map((r) => r.uri)).not.toContain(BASKET_RESOURCE_URI);
    expect(PLANNED_UI_RESOURCES.map((r) => r.uri)).toEqual([BASKET_RESOURCE_URI]);
  }, 60_000);
  it("no basket tool contract points at it yet: when one does, move it into UI_RESOURCES", () => {
    for (const name of ["get_basket", "create_basket", "add_to_basket", "update_basket_line"]) {
      expect(planned[name]?._meta?.ui?.resourceUri).toBeUndefined();
    }
  });
});
