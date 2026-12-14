// Demo console DC2: multi-site routing, live switches, presets, isolation, admin API, state file.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttp, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadSitePacks, type SitePack } from "@agent-ready/capabilities";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAdminHandler } from "../src/admin.ts";
import { fileState, memoryState } from "../src/console-state.ts";
import { createServer, silentLogger } from "../src/index.ts";
import { createSiteRouter, type SiteRouter } from "../src/sites.ts";

const must = <T>(v: T | undefined): T => {
  if (v === undefined) throw new Error("missing");
  return v;
};

const SECRET = "test-basket-secret-0123456789abcdef0123456789";
const northfield = must(loadSitePacks().find((p) => p.json.id === "northfield"));
// A second site: the same catalogue under another id, to test isolation.
const other: SitePack = { ...northfield, json: { ...northfield.json, id: "other-store", name: "Other" } };
const shared = { logger: silentLogger, rateLimit: false as const };

const listen = (handler: (req: never, res: never) => Promise<void> | void) =>
  new Promise<{ base: string; server: Server }>((done) => {
    const server = createHttp((req, res) => void handler(req as never, res as never));
    server.listen(0, "127.0.0.1", () =>
      done({ base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server }),
    );
  });

let rpcId = 0;
async function rpc(url: string, method: string, params: Record<string, unknown> = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  });
  return { status: res.status, body: (await res.json()) as { result?: Record<string, unknown>; error?: unknown } };
}
const toolNames = async (url: string) =>
  (must((await rpc(url, "tools/list")).body.result).tools as { name: string }[]).map((t) => t.name);
const call = async (url: string, name: string, args: Record<string, unknown>) =>
  (await rpc(url, "tools/call", { name, arguments: args })).body.result as {
    isError?: boolean;
    content: { text: string }[];
    structuredContent?: Record<string, unknown>;
  };

let router: SiteRouter;
let base: string;
let plain: string;
let servers: Server[] = [];

beforeAll(async () => {
  const root = createServer({ ...shared, basket: { secret: SECRET } });
  router = createSiteRouter({ packs: [northfield, other], state: memoryState(), root, shared, basketSecret: SECRET });
  const a = await listen(router.handleHttp);
  const b = await listen(createServer({ ...shared, basket: { secret: SECRET } }).handleHttp);
  base = a.base;
  plain = b.base;
  servers = [a.server, b.server];
});
afterAll(() => {
  for (const s of servers) s.close();
});

describe("root URL", () => {
  it("serves exactly what the server served before the router", async () => {
    for (const method of ["tools/list", "prompts/list", "resources/list", "resources/templates/list"]) {
      expect((await rpc(`${base}/mcp`, method)).body.result).toEqual((await rpc(`${plain}/mcp`, method)).body.result);
    }
  });

  it("leaves the admin API off the public port", async () => {
    const res = await fetch(`${base}/admin/api/sites`);
    expect(res.status).toBe(404);
  });
});

describe("live switches", () => {
  it("drop basket tools on the next request, and refuse a call with a plain message", async () => {
    const url = `${base}/s/northfield/mcp`;
    expect(await toolNames(url)).toContain("create_basket");
    router.state.set("northfield", { "basket-handoff": false });
    const names = await toolNames(url);
    expect(names).not.toContain("create_basket");
    expect(names).toContain("search_products");
    const r = await call(url, "create_basket", {});
    expect(r.isError).toBe(true);
    expect(JSON.parse(must(r.content[0]).text).error).toMatchObject({ code: "NOT_FOUND" });
    expect(must(r.content[0]).text).toMatch(/Basket and checkout handoff is switched off/);
    router.state.reset("northfield");
    expect(await toolNames(url)).toContain("create_basket");
  });

  it("switch dependants off with their dependency", async () => {
    router.state.set("northfield", { "stock-and-shipping": false });
    const names = await toolNames(`${base}/s/northfield/mcp`);
    expect(names).not.toContain("check_availability");
    expect(names).not.toContain("add_to_basket");
    router.state.reset("northfield");
  });

  it("hide prompts, guides and views when they are off", async () => {
    router.state.set("northfield", { "guided-prompts": false, guides: false, "in-chat-views": false });
    const url = `${base}/s/northfield/mcp`;
    expect((await rpc(url, "prompts/list")).body.result?.prompts).toEqual([]);
    const resources = (await rpc(url, "resources/list")).body.result?.resources as { uri: string }[];
    expect(resources.map((r) => r.uri).every((u) => u.startsWith("skill://"))).toBe(true);
    expect((await rpc(url, "resources/templates/list")).body.result?.resourceTemplates).toEqual([]);
    expect((await rpc(url, "prompts/get", { name: "plan_trip_kit" })).body.error).toBeDefined();
    router.state.reset("northfield");
  });

  it("serve the degraded catalogue when data quality is off", async () => {
    router.state.set("northfield", { "data-quality": false });
    const r = await call(`${base}/s/northfield/mcp`, "get_product", { id: "nf-001" });
    expect((must(r.structuredContent).product as { title: string }).title).toBe("Northfield jackets");
    router.state.reset("northfield");
    const r2 = await call(`${base}/s/northfield/mcp`, "get_product", { id: "nf-001" });
    expect((must(r2.structuredContent).product as { title: string }).title).toBe("Fellside Waterproof Jacket");
  });

  it("report sign-in as unavailable under /s/ (root URL only for now)", () => {
    expect(must(router.site("northfield")).effective.off["sign-in"]).toMatchObject({ kind: "unavailable" });
  });
});

describe("preset URLs", () => {
  it("serve a fixed tool set whatever the live switches say", async () => {
    router.state.set("northfield", { "stock-and-shipping": false });
    expect(await toolNames(`${base}/s/northfield/p/l1/mcp`)).toEqual([
      "search_products",
      "get_product",
      "check_availability",
      "get_shipping_options",
    ]);
    const l5 = await toolNames(`${base}/s/northfield/p/l5/mcp`);
    expect(l5).toContain("start_checkout");
    expect(l5).toContain("recommend_size");
    router.state.reset("northfield");
  });

  it("404 for an unknown site or preset", async () => {
    expect((await fetch(`${base}/s/nowhere/mcp`, { method: "POST" })).status).toBe(404);
    expect((await fetch(`${base}/s/northfield/p/l9/mcp`, { method: "POST" })).status).toBe(404);
  });
});

describe("isolation", () => {
  it("refuses one site's basket handle on another site", async () => {
    const made = await call(`${base}/s/northfield/mcp`, "create_basket", { ship_to_country: "GB" });
    const handle = (made.structuredContent as { basket: { basket_id: string } }).basket.basket_id;
    expect((await call(`${base}/s/northfield/mcp`, "get_basket", { basket_id: handle })).isError).toBeFalsy();
    expect((await call(`${base}/mcp`, "get_basket", { basket_id: handle })).isError).toBeFalsy();
    const there = await call(`${base}/s/other-store/mcp`, "get_basket", { basket_id: handle });
    expect(there.isError).toBe(true);
  });
});

describe("capabilities.json", () => {
  it("lists what is on for the storefront", async () => {
    router.state.set("northfield", { "size-advice": false });
    const body = (await (await fetch(`${base}/s/northfield/capabilities.json`)).json()) as {
      on: string[];
      storeSurfaces: string[];
    };
    expect(body.on).not.toContain("size-advice");
    expect(body.storeSurfaces).not.toContain("find-my-size");
    expect(body.storeSurfaces).toContain("bag-handoff");
    router.state.reset("northfield");
  });
});

describe("admin API", () => {
  let admin: string;
  let adminRouter: SiteRouter;
  beforeAll(async () => {
    const dir = mkdtempSync(join(tmpdir(), "console-"));
    adminRouter = createSiteRouter({
      packs: [northfield],
      state: fileState(join(dir, "state.json")),
      root: createServer(shared),
      shared,
      basketSecret: SECRET,
    });
    const a = await listen(createAdminHandler({ router: adminRouter }));
    admin = a.base;
    servers.push(a.server);
  });
  const send = (path: string, method: string, body?: unknown, headers: Record<string, string> = {}) =>
    fetch(`${admin}/admin/api${path}`, {
      method,
      headers: { "content-type": "application/json", ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  it("lists the registry and sites", async () => {
    const reg = (await (await send("/registry", "GET")).json()) as { capabilities: { id: string }[] };
    expect(reg.capabilities.map((c) => c.id)).toContain("basket-handoff");
    const sites = (await (await send("/sites", "GET")).json()) as { writable: boolean; sites: { id: string }[] };
    expect(sites.writable).toBe(true);
    expect(sites.sites.map((s) => s.id)).toEqual(["northfield"]);
  });

  it("serves showcase shots named in site.json, and nothing else", async () => {
    const site = (await (await send("/sites/northfield", "GET")).json()) as {
      showcase: Record<string, { image?: string; where: string }[]>;
      urls: { store: string };
    };
    expect(site.urls.store).toBe("");
    const first = site.showcase.catalogue?.[0];
    expect(first?.image).toBe("/admin/api/sites/northfield/showcase/catalogue/0");
    const img = await fetch(`${admin}${first?.image}`);
    expect(img.status).toBe(200);
    expect(img.headers.get("content-type")).toBe("image/png");
    for (const bad of ["catalogue/9", "nope/0", "catalogue/..%2F..%2Fsite.json"]) {
      expect((await send(`/sites/northfield/showcase/${bad}`, "GET")).status).toBe(404);
    }
  });

  it("applies switches and says what Claude gains and loses", async () => {
    const res = await send("/sites/northfield/switches", "PUT", { switches: { "basket-handoff": false } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { summary: { lost: { tools: string[] }; refreshNote?: string } };
    expect(body.summary.lost.tools).toContain("start_checkout");
    expect(body.summary.refreshNote).toMatch(/preset URLs/);
    const back = (await (await send("/sites/northfield/reset", "POST", {})).json()) as {
      summary: { gained: { tools: string[] } };
    };
    expect(back.summary.gained.tools).toContain("start_checkout");
  });

  it("previews without applying, and applies a preset", async () => {
    const p = (await (
      await send("/sites/northfield/preview", "POST", { switches: { "size-advice": false } })
    ).json()) as {
      summary: { lost: { tools: string[] } };
    };
    expect(p.summary.lost.tools).toEqual(["recommend_size"]);
    expect(must(adminRouter.site("northfield")).effective.tools).toContain("recommend_size");
    await send("/sites/northfield/preset/l2", "POST", {});
    expect(must(adminRouter.site("northfield")).effective.tools).not.toContain("recommend_size");
    const log = (await (await send("/changes?site=northfield", "GET")).json()) as { changes: { action: string }[] };
    expect(log.changes[0]?.action).toBe("preset");
    await send("/sites/northfield/reset", "POST", {});
  });

  it("rejects bad input, foreign origins and non-JSON writes", async () => {
    expect((await send("/sites/northfield/switches", "PUT", { switches: { teleport: true } })).status).toBe(400);
    expect((await send("/sites/northfield/switches", "PUT", { switches: { skill: "yes" } })).status).toBe(400);
    expect((await send("/sites/nowhere", "GET")).status).toBe(404);
    expect((await send("/sites", "GET", undefined, { origin: "https://evil.example" })).status).toBe(403);
    const form = await fetch(`${admin}/admin/api/sites/northfield/reset`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "a=b",
    });
    expect(form.status).toBe(415);
  });
});

describe("state file", () => {
  it("survives a restart", () => {
    const path = join(mkdtempSync(join(tmpdir(), "state-")), "state.json");
    fileState(path).set("northfield", { skill: false });
    expect(fileState(path).get("northfield")).toEqual({ skill: false });
  });

  it("keeps the previous state when a write fails mid-way", () => {
    const path = join(mkdtempSync(join(tmpdir(), "state-")), "state.json");
    const s = fileState(path);
    s.set("northfield", { skill: false });
    // The temp file can't be written (it is now a folder), so the rename never happens.
    rmSync(`${path}.tmp`, { force: true });
    mkdirSync(`${path}.tmp`);
    expect(() => s.set("northfield", { skill: true })).toThrow();
    expect(JSON.parse(readFileSync(path, "utf8")).sites.northfield).toEqual({ skill: false });
    expect(s.get("northfield")).toEqual({ skill: false });
  });

  it("is read-only when its folder can't be written", () => {
    const dir = mkdtempSync(join(tmpdir(), "state-"));
    writeFileSync(join(dir, "blocker"), "a file, not a folder");
    const s = fileState(join(dir, "blocker", "state.json"));
    expect(s.writable).toBe(false);
    expect(() => s.set("northfield", { skill: true })).toThrow();
    expect(s.get("northfield")).toEqual({});
  });
});
