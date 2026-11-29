// Server-facing exports. The MCP server (spec 02) registers these resources;
// see README for the wiring. Build first: `pnpm --filter @agent-ready/ui build`.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type ToolName, UI_RESOURCE_URIS } from "@agent-ready/contracts";

/** Where `pnpm --filter @agent-ready/ui build` writes the resources. */
export const DIST_DIR = join(dirname(fileURLToPath(import.meta.url)), "../dist");

/** Same value as RESOURCE_MIME_TYPE in @modelcontextprotocol/ext-apps (a test checks they match). */
export const MCP_APP_MIME_TYPE = "text/html;profile=mcp-app";

export interface UiResource {
  uri: (typeof UI_RESOURCE_URIS)[keyof typeof UI_RESOURCE_URIS];
  name: string;
  title: string;
  description: string;
  /** Tool whose `_meta.ui.resourceUri` points here. */
  tool: ToolName;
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

export function readUiResourceHtml(uri: string, distDir: string = DIST_DIR): string {
  const resource = UI_RESOURCES.find((r) => r.uri === uri);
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
