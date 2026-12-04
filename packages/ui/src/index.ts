// Server-facing exports. Plain data and strings only, with no MCP SDK import, so
// a server on @modelcontextprotocol/sdk 1.x can register the resources by hand
// (see README). The ext-apps SDK is only bundled into the HTML at build time. Build first: `pnpm --filter @agent-ready/ui build`.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type PlannedToolName, type ToolName, UI_RESOURCE_URIS } from "@agent-ready/contracts";

/** Where `pnpm --filter @agent-ready/ui build` writes the resources. */
export const DIST_DIR = join(dirname(fileURLToPath(import.meta.url)), "../dist");

/** RESOURCE_MIME_TYPE from @modelcontextprotocol/ext-apps 2.1.0 (a test checks they match). */
export const MCP_APP_MIME_TYPE = "text/html;profile=mcp-app";

/**
 * The basket view's URI (spec 06). Not in the frozen UI_RESOURCE_URIS yet, and
 * no basket tool's contract points at it yet: that needs the contract change
 * described in this package's README ("Basket view: pending contract change").
 */
export const BASKET_RESOURCE_URI = "ui://catalog/basket";

export interface UiResource {
  uri: (typeof UI_RESOURCE_URIS)[keyof typeof UI_RESOURCE_URIS] | typeof BASKET_RESOURCE_URI;
  name: string;
  title: string;
  description: string;
  /** Tool whose `_meta.ui.resourceUri` points here. */
  tool: ToolName | PlannedToolName;
  file: string;
}

export const UI_RESOURCES: readonly UiResource[] = [
  {
    uri: UI_RESOURCE_URIS.productList,
    name: "product-list",
    title: "Product results",
    description: "Vertical list of up to 20 search results with image, price, stock and a link to the store.",
    tool: "search_products",
    file: "product-list.html",
  },
  {
    uri: UI_RESOURCE_URIS.productCard,
    name: "product-card",
    title: "Product details",
    description: "One product: variants, prices, stock, shipping for a country, returns and a link to the store.",
    tool: "get_product",
    file: "product-card.html",
  },
];

/**
 * Built and readable, but not listed: the tool contracts don't point at them
 * yet. Move an entry into UI_RESOURCES once its tools carry `_meta.ui.resourceUri`.
 */
export const PLANNED_UI_RESOURCES: readonly UiResource[] = [
  {
    uri: BASKET_RESOURCE_URI,
    name: "basket",
    title: "Basket",
    description:
      "A basket grouped by kit role: editable quantities, warnings, delivery date, total against an optional budget with cheaper swaps, and the demo checkout link.",
    tool: "get_basket",
    file: "basket.html",
  },
];

export interface UiResourceOptions {
  /** Origins product images load from, e.g. the store's CDN. Becomes CSP resourceDomains. */
  imageDomains?: string[];
}

/** `_meta.ui` for the resource: the UI fetches nothing itself, so only image origins are declared. */
export function uiResourceMeta(opts: UiResourceOptions = {}): {
  ui: { csp: { resourceDomains: string[] }; prefersBorder: boolean };
} {
  return { ui: { csp: { resourceDomains: opts.imageDomains ?? [] }, prefersBorder: false } };
}

/** Entries for a `resources/list` result. */
export function listUiResources(opts: UiResourceOptions = {}) {
  return UI_RESOURCES.map((r) => ({
    uri: r.uri,
    name: r.name,
    title: r.title,
    description: r.description,
    mimeType: MCP_APP_MIME_TYPE,
    _meta: uiResourceMeta(opts),
  }));
}

export function readUiResourceHtml(uri: string, distDir: string = DIST_DIR): string {
  const resource = [...UI_RESOURCES, ...PLANNED_UI_RESOURCES].find((r) => r.uri === uri);
  if (!resource) throw new Error(`Unknown UI resource ${uri}`);
  try {
    return readFileSync(join(distDir, resource.file), "utf8");
  } catch {
    throw new Error(`UI resource ${uri} is not built. Run: pnpm --filter @agent-ready/ui build`);
  }
}

/** A `resources/read` result for one of the UI resources. */
export function readUiResource(uri: string, opts: UiResourceOptions = {}, distDir: string = DIST_DIR) {
  return {
    contents: [
      { uri, mimeType: MCP_APP_MIME_TYPE, text: readUiResourceHtml(uri, distDir), _meta: uiResourceMeta(opts) },
    ],
  };
}
