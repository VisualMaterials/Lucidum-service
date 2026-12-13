import { loadCatalog } from "@agent-ready/catalog-core";
import { describe, expect, it } from "vitest";
import { degradeCatalog } from "../../evals/src/degrade.ts";
import {
  CAPABILITIES,
  CAPABILITY_IDS,
  capability,
  defaultSwitches,
  PRESETS,
  preset,
  resolve,
  servesName,
  servesResource,
} from "../src/index.ts";

const must = <T>(v: T | undefined): T => {
  if (v === undefined) throw new Error("missing");
  return v;
};

const full = loadCatalog();
const degraded = degradeCatalog(full);

describe("registry", () => {
  it("has unique ids, and every dependency names a real capability", () => {
    expect(new Set(CAPABILITY_IDS).size).toBe(CAPABILITY_IDS.length);
    for (const c of CAPABILITIES) for (const d of c.dependsOn) expect(CAPABILITY_IDS).toContain(d);
  });

  it("keeps catalogue search as the always-on floor", () => {
    expect(capability("catalogue").status).toBe("floor");
    expect(capability("catalogue").provides.tools).toEqual(["search_products", "get_product"]);
  });

  it("gives no tool to two capabilities", () => {
    const tools = CAPABILITIES.flatMap((c) => c.provides.tools ?? []);
    expect(new Set(tools).size).toBe(tools.length);
  });

  it("marks planned rungs 6 and 7 as not switchable", () => {
    expect(capability("proactive").status).toBe("planned");
    expect(capability("operator").status).toBe("planned");
  });
});

describe("resolve", () => {
  it("turns every built capability on by default, as the deployed server serves today", () => {
    const eff = resolve({}, full);
    expect(eff.on).toEqual(CAPABILITIES.filter((c) => c.status !== "planned").map((c) => c.id));
    expect(eff.degraded).toBe(false);
    expect(eff.off.proactive).toEqual({ kind: "planned" });
  });

  it("cannot switch the floor off", () => {
    expect(resolve({ catalogue: false }).on).toContain("catalogue");
  });

  it("switches dependants off with their dependency", () => {
    const eff = resolve({ "stock-and-shipping": false }, full);
    expect(eff.on).not.toContain("basket-handoff");
    expect(eff.off["basket-handoff"]).toEqual({ kind: "needs", capability: "stock-and-shipping" });
    expect(eff.tools).not.toContain("add_to_basket");
  });

  it("says why a capability can't be on when the data is missing", () => {
    const eff = resolve({}, degraded);
    expect(eff.off["size-advice"]).toEqual({ kind: "missing-data", reason: "no size charts in the store" });
    expect(eff.off["stock-and-shipping"]?.kind).toBe("missing-data");
  });

  it("serves the degraded catalogue when data quality is off", () => {
    expect(resolve({ "data-quality": false }).degraded).toBe(true);
  });

  it("flattens what the on capabilities provide", () => {
    const eff = resolve({ "basket-handoff": false, "in-chat-views": false });
    expect(eff.tools).toContain("recommend_size");
    expect(eff.tools).not.toContain("create_basket");
    expect(servesResource(eff, "ui://catalog/product-list")).toBe(false);
    expect(servesResource(eff, "skill://northfield-fitting/SKILL.md")).toBe(true);
    expect(servesResource(eff, "northfield://guides/size-charts/x")).toBe(true);
    expect(servesName(eff.prompts, "plan_trip_kit")).toBe(true);
    expect(eff.storeSurfaces).toContain("find-my-size");
    expect(eff.storeSurfaces).not.toContain("bag-handoff");
  });

  it("hides guides and skills when they are off", () => {
    const eff = resolve({ guides: false, skill: false, "guided-prompts": false });
    expect(servesResource(eff, "northfield://policies/returns")).toBe(false);
    expect(servesResource(eff, "skill://northfield-fitting/SKILL.md")).toBe(false);
    expect(servesName(eff.prompts, "plan_trip_kit")).toBe(false);
    expect(servesName(eff.skills, "northfield-fitting")).toBe(false);
  });
});

describe("presets", () => {
  it("are the five built ladder rungs, each a superset of the one below", () => {
    expect(PRESETS.map((p) => p.id)).toEqual(["l1", "l2", "l3", "l4", "l5"]);
    for (let i = 1; i < PRESETS.length; i++) {
      const lower = resolve(must(PRESETS[i - 1]).switches, full).on;
      const higher = resolve(must(PRESETS[i]).switches, full).on;
      for (const id of lower) expect(higher).toContain(id);
    }
  });

  it("L1 is read-only catalogue, L5 is everything built", () => {
    expect(resolve(must(preset("l1")).switches, full).tools).toEqual([
      "search_products",
      "get_product",
      "check_availability",
      "get_shipping_options",
    ]);
    expect(resolve(must(preset("l5")).switches, full).on).toEqual(resolve(defaultSwitches(), full).on);
  });
});
