// Agent shopper lab (specs/agent-lab/01-rival-stores-and-briefs.md): the briefs' ground truth must match the
// catalogues, and the rival stores must carry the data the briefs and the trip runner rely on.
import type { CatalogItem } from "@agent-ready/contracts";
import { describe, expect, it } from "vitest";
import {
  attributeHolds,
  type Brief,
  checkBriefs,
  computeSatisfying,
  type LAB_STORES,
  loadBriefs,
  loadLabCatalogs,
  storesSatisfying,
  unmetConstraints,
} from "../src/lab/briefs.ts";

const catalogs = loadLabCatalogs();
const briefs = loadBriefs();
const must = <T>(v: T | undefined): T => {
  if (v === undefined) throw new Error("missing");
  return v;
};
const item = (store: (typeof LAB_STORES)[number], id: string): CatalogItem =>
  must(catalogs[store].items.find((i) => i.id === id));

describe("lab briefs", () => {
  it("every stored satisfying list matches the catalogues (run pnpm lab:briefs --write after a catalogue change)", () => {
    expect(checkBriefs(briefs, catalogs)).toEqual([]);
  });

  it("has about 20 briefs with the spec's mix", () => {
    expect(briefs.length).toBeGreaterThanOrEqual(18);
    expect(briefs.length).toBeLessThanOrEqual(25);
    const rivalOnly = briefs.filter((b) => b.satisfying.length && !storesSatisfying(b).has("sorrel-and-fig"));
    expect(rivalOnly.length).toBeGreaterThanOrEqual(3);
    expect(briefs.filter((b) => b.satisfying.length === 0).length).toBeGreaterThanOrEqual(2);
    // Both rivals win some on their own, so wins have explainable causes either way.
    expect(rivalOnly.some((b) => storesSatisfying(b).has("thimble-and-pine"))).toBe(true);
    expect(rivalOnly.some((b) => storesSatisfying(b).has("morrow-and-quill"))).toBe(true);
  });

  it("catches drift", () => {
    const b = must(briefs.find((x) => x.id === "lab-03"));
    const drifted: Brief = { ...b, satisfying: [...b.satisfying, "sorrel-and-fig:sf-001"] };
    expect(checkBriefs([drifted], catalogs)[0]?.problem).toMatch(/drifted.*sorrel-and-fig:sf-001/);
    expect(checkBriefs([b, b], catalogs).map((p) => p.problem)).toContain("duplicate id");
  });

  it("applies each constraint from the fixtures", () => {
    const base = { shopper_country: "GB", constraints: {} };
    // Price uses in-stock variants only; tp-015 is out of stock.
    expect(unmetConstraints(base, item("thimble-and-pine", "tp-015"), catalogs["thimble-and-pine"])).toEqual([
      "out of stock",
    ]);
    // Arrival uses the store's own dispatch and the fixed clock: Thimble's 5-day Standard lands Mon 14 Dec.
    const byFri = { shopper_country: "GB", constraints: { arrive_by: "2026-12-11" } };
    expect(unmetConstraints(byFri, item("thimble-and-pine", "tp-001"), catalogs["thimble-and-pine"])).toEqual([
      "arrives by 2026-12-14, after 2026-12-11",
    ]);
    expect(unmetConstraints(byFri, item("sorrel-and-fig", "sf-001"), catalogs["sorrel-and-fig"])).toEqual([]);
    // Country: Thimble & Pine doesn't ship to the US.
    const us = { shopper_country: "US", constraints: {} };
    expect(unmetConstraints(us, item("thimble-and-pine", "tp-011"), catalogs["thimble-and-pine"])).toEqual([
      "doesn't ship to US",
    ]);
    // Tags.
    const refill = { shopper_country: "GB", constraints: { tags_any: ["diffuser"], tags_none: ["refill"] } };
    expect(computeSatisfying(refill, catalogs)).not.toContain("sorrel-and-fig:sf-012");
  });

  it("matches attributes case-insensitively, and a missing attribute never holds", () => {
    const sf002 = item("sorrel-and-fig", "sf-002");
    expect(attributeHolds(sf002, { key: "scent_family", equals: "UNSCENTED" })).toBe(true);
    expect(attributeHolds(sf002, { key: "fragrance_free", equals: "yes" })).toBe(false);
    expect(attributeHolds(sf002, { key: "vegan", starts_with: "yes" })).toBe(true);
    expect(attributeHolds(item("sorrel-and-fig", "sf-003"), { key: "vegan", starts_with: "yes" })).toBe(false);
    expect(
      attributeHolds(sf002, {
        any: [
          { key: "skin_type", includes: "dry" },
          { key: "skin_type", equals: "all" },
        ],
      }),
    ).toBe(true);
    expect(attributeHolds(item("thimble-and-pine", "tp-011"), { key: "burn_time_hours", present: true })).toBe(true);
  });
});

describe("rival stores", () => {
  it("state the five lab attributes on every item, in GBP, with dispatch rules", () => {
    for (const store of ["thimble-and-pine", "morrow-and-quill"] as const) {
      const c = catalogs[store];
      expect(c.store.name).toMatch(/fictional/);
      expect(c.store.dispatch).toBeDefined();
      for (const i of c.items) {
        for (const k of ["skin_type", "vegan", "fragrance_free", "gift_wrap", "size"])
          expect(i.attributes[k], `${i.id} ${k}`).toBeTruthy();
        expect(i.variants[0]?.prices.some((p) => p.currency === "GBP")).toBe(true);
        expect(i.shipping.length).toBeGreaterThan(0);
      }
    }
  });

  it("have the characters the spec describes", () => {
    const tp = catalogs["thimble-and-pine"].items;
    const mq = catalogs["morrow-and-quill"].items;
    expect(tp.every((i) => !i.shipping.some((s) => s.service === "Next day" || s.country === "US"))).toBe(true);
    expect(tp.every((i) => !i.attributes.gift_wrap?.startsWith("free"))).toBe(true);
    expect(mq.every((i) => /^(free|included)/.test(i.attributes.gift_wrap ?? ""))).toBe(true);
    expect(mq.every((i) => i.shipping.some((s) => s.country === "US"))).toBe(true);
  });
});
