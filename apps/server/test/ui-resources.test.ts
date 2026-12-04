import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadCatalog } from "@agent-ready/catalog-core";
import { UI_RESOURCE_URIS } from "@agent-ready/contracts";
import { MCP_APP_MIME_TYPE } from "@agent-ready/ui";
import { describe, expect, it } from "vitest";
import { imageOrigins } from "../src/index.ts";
import { connect } from "./helpers.ts";

// A stand-in dist/ so these tests don't depend on the UI build (packages/ui tests the real build).
const distDir = mkdtempSync(join(tmpdir(), "ui-dist-"));
writeFileSync(join(distDir, "product-list.html"), "<!doctype html><title>list</title>");
writeFileSync(join(distDir, "product-card.html"), "<!doctype html><title>card</title>");

describe("MCP Apps UI resources", () => {
  it("advertises the resources capability and lists both ui:// resources", async () => {
    const { client } = await connect({ ui: { distDir } });
    expect(client.getServerCapabilities()?.resources).toBeDefined();
    const resources = (await client.listResources()).resources.filter((r) => r.uri.startsWith("ui://"));
    expect(resources.map((r) => r.uri).sort()).toEqual(
      [UI_RESOURCE_URIS.productCard, UI_RESOURCE_URIS.productList].sort(),
    );
    for (const r of resources) expect(r.mimeType).toBe(MCP_APP_MIME_TYPE);
  });

  it("every tool _meta.ui.resourceUri points at a listed resource", async () => {
    const { client } = await connect({ ui: { distDir } });
    const listed = new Set((await client.listResources()).resources.map((r) => r.uri));
    const { tools } = await client.listTools();
    const pointed = tools.map((t) => (t._meta as { ui?: { resourceUri?: string } })?.ui?.resourceUri).filter(Boolean);
    expect(pointed).toHaveLength(2);
    for (const uri of pointed) expect(listed.has(uri as string)).toBe(true);
  });

  it("reads a resource as HTML with the catalogue's image origins as CSP resourceDomains", async () => {
    const { client } = await connect({ ui: { distDir } });
    const { contents } = await client.readResource({ uri: UI_RESOURCE_URIS.productList });
    expect(contents).toHaveLength(1);
    expect(contents[0]).toMatchObject({
      uri: UI_RESOURCE_URIS.productList,
      mimeType: MCP_APP_MIME_TYPE,
      text: "<!doctype html><title>list</title>",
      _meta: { ui: { csp: { resourceDomains: ["https://dry-water-8759.fly.dev"] } } },
    });
  });

  it("honours explicit imageDomains", async () => {
    const { client } = await connect({ ui: { distDir, imageDomains: ["https://cdn.example"] } });
    const { contents } = await client.readResource({ uri: UI_RESOURCE_URIS.productCard });
    expect(contents[0]?._meta).toMatchObject({ ui: { csp: { resourceDomains: ["https://cdn.example"] } } });
  });

  it("returns a clear MCP error for an unknown URI and for an unbuilt dist/", async () => {
    const { client } = await connect({ ui: { distDir } });
    await expect(client.readResource({ uri: "ui://catalog/nope" })).rejects.toThrow(/Unknown resource/);
    const unbuilt = await connect({ ui: { distDir: join(distDir, "missing") } });
    await expect(unbuilt.client.readResource({ uri: UI_RESOURCE_URIS.productList })).rejects.toThrow(
      /not built on this server/,
    );
  });

  it("ui: false leaves out the ui:// resources (the guides stay)", async () => {
    const { client } = await connect({ ui: false });
    const { resources } = await client.listResources();
    expect(resources.length).toBeGreaterThan(0);
    expect(resources.some((r) => r.uri.startsWith("ui://"))).toBe(false);
    await expect(client.readResource({ uri: UI_RESOURCE_URIS.productList })).rejects.toThrow(/Unknown resource/);
  });

  it("imageOrigins collects distinct http(s) origins and ignores the rest", () => {
    const catalog = loadCatalog();
    expect(imageOrigins(catalog)).toEqual(["https://dry-water-8759.fly.dev"]);
    const mixed = structuredClone(catalog);
    const [a, b, c] = mixed.items;
    if (!a || !b || !c) throw new Error("fixture too small");
    a.image_url = "https://cdn.example/x.jpg";
    b.image_url = "javascript:alert(1)";
    c.image_url = "/relative.jpg";
    expect(imageOrigins(mixed)).toEqual(["https://cdn.example", "https://dry-water-8759.fly.dev"]);
  });
});
