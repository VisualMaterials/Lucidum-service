// Per-site prompts, guides and skills from the site pack (specs/sites/sorrel-and-fig.md, section 7).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttp, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadSitePacks } from "@agent-ready/capabilities";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { memoryState } from "../src/console-state.ts";
import { createServer, silentLogger } from "../src/index.ts";
import { loadSiteGuidance } from "../src/site-guidance.ts";
import { createSiteRouter } from "../src/sites.ts";

const SECRET = "test-basket-secret-0123456789abcdef0123456789";
const shared = { logger: silentLogger, rateLimit: false as const };
const packs = loadSitePacks();

let base: string;
let server: Server;
let id = 0;
let storefront = "";
async function rpc(path: string, method: string, params: Record<string, unknown> = {}) {
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
  });
  return (await res.json()) as { result: Record<string, unknown>; error?: { message: string } };
}

beforeAll(async () => {
  const root = createServer({ ...shared, basket: { secret: SECRET } });
  storefront = mkdtempSync(join(tmpdir(), "sf-store-"));
  writeFileSync(join(storefront, "index.html"), "<!DOCTYPE html><title>Sorrel shop</title>");
  const router = createSiteRouter({
    packs,
    state: memoryState(),
    root,
    shared,
    basketSecret: SECRET,
    storefronts: { "sorrel-and-fig": storefront },
  });
  server = createHttp((req, res) => void router.handleHttp(req, res));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  rmSync(storefront, { recursive: true, force: true });
});

describe("site storefronts", () => {
  it("serves a site's own storefront under /s/<id>/, and Northfield's site keeps none", async () => {
    const sf = await fetch(`${base}/s/sorrel-and-fig/`);
    expect(sf.status).toBe(200);
    expect(await sf.text()).toContain("Sorrel shop");
    const nf = await fetch(`${base}/s/northfield/`);
    expect(await nf.text()).not.toContain("Sorrel shop");
  });
});

const SF = "/s/sorrel-and-fig/mcp";

describe("Sorrel & Fig serves its own guidance", () => {
  it("lists its three prompts and none of Northfield's", async () => {
    const names = ((await rpc(SF, "prompts/list")).result.prompts as { name: string }[]).map((p) => p.name);
    expect(names.sort()).toEqual(["build_a_routine", "find_a_gift", "refill_what_i_have"]);
  });

  it("fills a prompt from the shopper's words, with defaults for what's left out", async () => {
    const r = await rpc(SF, "prompts/get", {
      name: "find_a_gift",
      arguments: { recipient: "my mum, loves baths", budget: "£60", ship_to_country: "GB" },
    });
    const text = (r.result.messages as { content: { text: string } }[])[0]?.content.text ?? "";
    expect(text).toContain("a gift for my mum, loves baths. Budget £60, delivery to GB, needs to arrive by: no date.");
    expect(text).not.toMatch(/\{[a-z_]+\}/);
    expect(text).not.toContain("Northfield");
  });

  it("refuses a prompt with a required argument missing", async () => {
    const r = await rpc(SF, "prompts/get", { name: "refill_what_i_have", arguments: { product_id: "sf-009" } });
    expect(r.error?.message).toContain('needs the argument "ship_to_country"');
  });

  it("serves its guides and skill, and no Northfield guides or templates", async () => {
    const uris = ((await rpc(SF, "resources/list")).result.resources as { uri: string }[]).map((r) => r.uri);
    expect(uris).toContain("sorrel-and-fig://guides/gift-guide");
    expect(uris).toContain("skill://sorrel-gifting/SKILL.md");
    expect(uris.some((u) => u.startsWith("northfield://") || u.includes("northfield-fitting"))).toBe(false);
    expect((await rpc(SF, "resources/templates/list")).result.resourceTemplates).toEqual([]);
    const read = await rpc(SF, "resources/read", { uri: "sorrel-and-fig://guides/candle-care" });
    const text = (read.result.contents as { text: string }[])[0]?.text ?? "";
    expect(text.startsWith("# Candle and diffuser care")).toBe(true);
  });

  it("lists the gifting skill over the skills extension", async () => {
    const skills = (await rpc(SF, "skills/list")).result.skills as { frontmatter: { name: string } }[];
    expect(skills.map((s) => s.frontmatter.name)).toEqual(["sorrel-gifting"]);
  });

  it("matches what site.json declares", () => {
    const pack = packs.find((p) => p.json.id === "sorrel-and-fig");
    if (!pack) throw new Error("no sorrel-and-fig pack");
    const g = loadSiteGuidance(pack.dir, pack.json.id);
    expect(g.prompts.map((p) => p.name).sort()).toEqual([...pack.json.prompts].sort());
    expect(g.skills.map((s) => s.frontmatter.name)).toEqual(pack.json.skills);
  });
});

describe("Northfield is unchanged", () => {
  it("still serves its own prompts at /s/northfield/", async () => {
    const names = ((await rpc("/s/northfield/mcp", "prompts/list")).result.prompts as { name: string }[]).map(
      (p) => p.name,
    );
    expect(names).toEqual(["plan_trip_kit", "check_my_fit", "compare_with"]);
  });
});

describe("loadSiteGuidance", () => {
  it("rejects a template that uses an unknown argument", () => {
    const dir = mkdtempSync(join(tmpdir(), "guidance-"));
    writeFileSync(
      join(dir, "prompts.json"),
      JSON.stringify([{ name: "x", title: "X", description: "X", arguments: [], template: ["{nope}"] }]),
    );
    expect(() => loadSiteGuidance(dir, "x-site")).toThrow("{nope}");
  });

  it("serves nothing when the pack has no guidance files", () => {
    const dir = mkdtempSync(join(tmpdir(), "guidance-"));
    mkdirSync(join(dir, "guides"));
    expect(loadSiteGuidance(dir, "x-site")).toEqual({ prompts: [], guides: [], skills: [] });
  });
});
