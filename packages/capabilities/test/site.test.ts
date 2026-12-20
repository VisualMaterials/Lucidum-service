import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NORTHFIELD_FIXTURE_PATH } from "@agent-ready/catalog-core";
import { describe, expect, it } from "vitest";
import { checkSitePack, loadSitePacks, readSiteJson, SitePackError } from "../src/index.ts";

const must = <T>(v: T | undefined): T => {
  if (v === undefined) throw new Error("missing");
  return v;
};

const tmpSite = (json: unknown, files: Record<string, string> = {}) => {
  const dir = mkdtempSync(join(tmpdir(), "site-"));
  writeFileSync(join(dir, "site.json"), JSON.stringify(json));
  for (const [f, body] of Object.entries(files)) {
    mkdirSync(join(dir, f, ".."), { recursive: true });
    writeFileSync(join(dir, f), body);
  }
  return dir;
};

const base = {
  id: "test-site",
  name: "Test Store",
  fictional: true,
  vertical: "Testing",
  catalog: { format: "native", path: NORTHFIELD_FIXTURE_PATH },
  prompts: [],
  skills: [],
  defaults: { "sign-in": false },
};

describe("site packs", () => {
  it("loads the Northfield pack from the existing fixture, unchanged", () => {
    const packs = loadSitePacks();
    expect(packs.map((p) => p.json.id)).toContain("northfield");
    const nf = must(packs.find((p) => p.json.id === "northfield"));
    expect(nf.catalog.items).toHaveLength(20);
    expect(nf.accounts).toBeDefined();
    expect(nf.defaults).toEqual({});
  });

  it("passes site:check for Northfield", () => {
    const nf = must(loadSitePacks().find((p) => p.json.id === "northfield"));
    expect(checkSitePack(nf.dir).errors).toEqual([]);
  });

  it("leaves lab packs (agent shopper lab rivals) out unless asked, so nothing serves or lists them", () => {
    const listed = loadSitePacks().map((p) => p.json.id);
    expect(listed).toEqual(["northfield", "sorrel-and-fig"]);
    const lab = loadSitePacks(undefined, { lab: "only" });
    expect(lab.map((p) => p.json.id)).toEqual(["morrow-and-quill", "thimble-and-pine"]);
    for (const p of lab) {
      expect(p.json.lab).toBe(true);
      expect(checkSitePack(p.dir).errors).toEqual([]);
      expect(p.catalog.items.length).toBeGreaterThanOrEqual(20);
      expect(p.catalog.items.length).toBeLessThanOrEqual(25);
    }
    expect(loadSitePacks(undefined, { lab: "include" })).toHaveLength(4);
  });

  it("rejects a site that isn't marked fictional, with every problem listed", () => {
    const dir = tmpSite({ ...base, fictional: false, id: "Bad Id" });
    try {
      readSiteJson(dir);
      expect.fail("should throw");
    } catch (e) {
      expect(e).toBeInstanceOf(SitePackError);
      expect((e as SitePackError).problems.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("rejects unknown capability ids in defaults and scenes", () => {
    const dir = tmpSite({
      ...base,
      defaults: { teleport: true },
      scenes: [{ id: "s", name: "S", preset: "l1", beats: [{ prompt: "hi", shows: "nope" }] }],
    });
    expect(() => readSiteJson(dir)).toThrow(/teleport.*nope/);
  });

  it("reports a default capability whose data is missing", () => {
    const store = {
      name: "Tiny Store (fictional)",
      base_url: "https://example.test",
      markets: [{ country: "GB", currency: "GBP" }],
    };
    const catalog = { schema_version: "1.0", store, items: [] };
    const dir = tmpSite(
      { ...base, catalog: { format: "native", path: "catalog.json" } },
      { "catalog.json": JSON.stringify(catalog) },
    );
    const r = checkSitePack(dir);
    expect(r.errors.join(" ")).toMatch(/no items|catalogue/);
  });

  it("needs an accounts file when sign-in is on", () => {
    const dir = tmpSite({ ...base, defaults: {} });
    expect(checkSitePack(dir).errors.join(" ")).toMatch(/accounts/);
  });
});
