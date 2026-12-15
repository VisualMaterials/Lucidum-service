// DC7: the public, read-only showcase (specs/demo-console/04-access-and-showcase.md).
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer as createHttp, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadSitePacks, type SitePack } from "@agent-ready/capabilities";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fileState } from "../src/console-state.ts";
import { createServer, silentLogger } from "../src/index.ts";
import { createShowcase, SHOWCASE_TOOLS, safeContact } from "../src/showcase.ts";
import { createSiteRouter, type SiteRouter } from "../src/sites.ts";

const SECRET = "test-basket-secret-0123456789abcdef0123456789";
const shared = { logger: silentLogger, rateLimit: false as const };
const packs = loadSitePacks();
const northfield = packs.find((p) => p.json.id === "northfield") as SitePack;
const hidden: SitePack = { ...northfield, json: { ...northfield.json, id: "hidden-store", name: "Hidden" } };

// Every admin API write and read that the showcase must not offer.
const ADMIN_ONLY: [string, string][] = [
  ["PUT", "/api/showcase/sites/northfield/switches"],
  ["POST", "/api/showcase/sites/northfield/reset"],
  ["POST", "/api/showcase/sites/northfield/preset/l2"],
  ["GET", "/api/showcase/changes"],
  ["GET", "/api/showcase/sites/northfield"],
  ["DELETE", "/api/showcase/sites/northfield"],
];

let base = "";
let router: SiteRouter;
let statePath = "";
let server: Server;

beforeAll(async () => {
  statePath = join(mkdtempSync(join(tmpdir(), "showcase-")), "state.json");
  router = createSiteRouter({
    packs: [northfield, hidden],
    state: fileState(statePath),
    root: createServer({ ...shared, basket: { secret: SECRET } }),
    shared,
    basketSecret: SECRET,
  });
  const showcase = createShowcase({
    router,
    sites: ["northfield"],
    publicUrl: "https://example.test",
    storeUrls: { northfield: "https://example.test/" },
    contact: "mailto:hello@example.test",
    clientKey: () => "client",
    tryLimit: { capacity: 3, refillPerSecond: 0.001 },
  });
  server = createHttp((req, res) => {
    void showcase(req, res).then((handled) => {
      if (!handled) {
        res.writeHead(200);
        res.end("site");
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const post = (path: string, body: unknown) =>
  fetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const sites = async () =>
  (await (await fetch(`${base}/api/showcase/sites`)).json()) as {
    showcase: boolean;
    start: string;
    contact?: string;
    sites: Record<string, unknown>[];
  };

describe("showcase page", () => {
  it("serves the page and the console's files with the strict CSP, noindex by default", async () => {
    const res = await fetch(`${base}/showcase/`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toContain("script-src 'self'");
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(await res.text()).toContain('data-mode="showcase"');
    expect((await fetch(`${base}/showcase/console.js`)).headers.get("content-type")).toContain("javascript");
    expect((await fetch(`${base}/showcase/console.css`)).status).toBe(200);
    expect((await fetch(`${base}/showcase/sign-in.html`)).status).toBe(404);
    expect((await fetch(`${base}/showcase`, { redirect: "manual" })).headers.get("location")).toBe("/showcase/");
    expect(await (await fetch(`${base}/`)).text()).toBe("site");
  });

  it("uses no inline script or style", () => {
    const html = readFileSync(new URL("../../console/public/showcase.html", import.meta.url), "utf8");
    expect(html).not.toMatch(/<script>(?!<\/script>)/);
    expect(html).not.toMatch(/style="/);
  });
});

describe("showcase API", () => {
  it("offers none of the admin routes", async () => {
    for (const [method, path] of ADMIN_ONLY) {
      const res = await fetch(`${base}${path}`, {
        method,
        headers: { "content-type": "application/json" },
        ...(method === "GET" ? {} : { body: "{}" }),
      });
      expect(res.status, `${method} ${path}`).toBe(404);
    }
    expect((await fetch(`${base}/admin/api/sites`)).status).toBe(200); // not ours: falls through to the site
    expect(await (await fetch(`${base}/admin/api/sites`)).text()).toBe("site");
  });

  it("lists only the allowlisted sites, with the contact link", async () => {
    const body = await sites();
    expect(body.showcase).toBe(true);
    expect(body.start).toBe("l5");
    expect(body.contact).toBe("mailto:hello@example.test");
    expect(body.sites.map((s) => s.id)).toEqual(["northfield"]);
    expect((await fetch(`${base}/api/showcase/sites/hidden-store/inspect?preset=l1`)).status).toBe(404);
  });

  it("never shows the live switch state, even after it changes", async () => {
    const before = JSON.stringify(await sites());
    router.state.set("northfield", { "basket-handoff": false, "size-advice": false });
    const text = JSON.stringify(await sites());
    expect(text).toBe(before);
    for (const s of (await sites()).sites) {
      expect(s).not.toHaveProperty("overrides");
      expect(s).not.toHaveProperty("switches");
      expect(s).not.toHaveProperty("effective");
    }
    const l5 = (await sites()).sites[0]?.levels as Record<string, { effective: { tools: string[] } }>;
    expect(l5.l5?.effective.tools).toContain("start_checkout");
    router.state.reset("northfield");
  });

  it("shows the preset connector URLs and the store link", async () => {
    const s = (await sites()).sites[0] as { urls: { store: string; presets: Record<string, string>; mcp?: string } };
    expect(s.urls.presets.l3).toBe("https://example.test/s/northfield/p/l3/mcp");
    expect(s.urls.store).toBe("https://example.test/");
    expect(s.urls.mcp).toBeUndefined();
  });

  it("inspects a preset only, matching that preset's tool list", async () => {
    expect((await fetch(`${base}/api/showcase/sites/northfield/inspect`)).status).toBe(400);
    const r = (await (await fetch(`${base}/api/showcase/sites/northfield/inspect?preset=l1`)).json()) as {
      tools: { name: string }[];
    };
    const at = router.effectiveAt("northfield", "l1");
    expect(r.tools.map((t) => t.name).sort()).toEqual([...(at?.tools ?? [])].sort());
    expect(r.tools.map((t) => t.name)).not.toContain("create_basket");
  });

  it("previews switches on top of a level without storing anything", async () => {
    const res = await post("/api/showcase/sites/northfield/preview", {
      preset: "l5",
      switches: { "basket-handoff": false },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { effective: { tools: string[] }; summary: { lost: { tools: string[] } } };
    expect(body.effective.tools).not.toContain("start_checkout");
    expect(body.summary.lost.tools).toContain("start_checkout");
    expect(router.state.changes("northfield").length).toBe(2); // the set and reset above, nothing more
    expect((await post("/api/showcase/sites/northfield/preview", { preset: "l9" })).status).toBe(400);
    expect((await post("/api/showcase/sites/northfield/preview", { preset: "l2", switches: { x: true } })).status).toBe(
      400,
    );
  });

  it("runs read-only tools at a preset, refuses basket and account tools, and limits calls", async () => {
    const ok = await post("/api/showcase/sites/northfield/try", {
      preset: "l1",
      tool: "search_products",
      arguments: { query: "jacket", limit: 2 },
    });
    expect(ok.status).toBe(200);
    const r = (await ok.json()) as { result: { isError?: boolean } };
    expect(r.result.isError).toBeFalsy();
    for (const tool of ["create_basket", "start_checkout", "get_my_orders", "add_to_basket"]) {
      expect(SHOWCASE_TOOLS as readonly string[]).not.toContain(tool);
      expect((await post("/api/showcase/sites/northfield/try", { preset: "l5", tool, arguments: {} })).status).toBe(
        403,
      );
    }
    await post("/api/showcase/sites/northfield/try", { preset: "l1", tool: "get_product", arguments: { id: "x" } });
    await post("/api/showcase/sites/northfield/try", { preset: "l1", tool: "get_product", arguments: { id: "x" } });
    const limited = await post("/api/showcase/sites/northfield/try", {
      preset: "l1",
      tool: "get_product",
      arguments: {},
    });
    expect(limited.status).toBe(429);
  });

  it("refuses non-JSON posts", async () => {
    const res = await fetch(`${base}/api/showcase/sites/northfield/preview`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "preset=l1",
    });
    expect(res.status).toBe(415);
  });

  it("only offers mailto: and https: contact links", () => {
    expect(safeContact("mailto:hello@example.test")).toBe("mailto:hello@example.test");
    expect(safeContact("https://cal.example/taylor")).toBe("https://cal.example/taylor");
    for (const bad of ["javascript:alert(1)", "http://x.test", 'mailto:a@b"><script>', "data:text/html,x"]) {
      expect(safeContact(bad)).toBeUndefined();
    }
  });
});
