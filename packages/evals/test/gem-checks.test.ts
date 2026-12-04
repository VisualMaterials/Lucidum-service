// Every gem check with passing and failing examples (spec 07 done criterion 1).
import { loadCatalog } from "@agent-ready/catalog-core";
import { describe, expect, it } from "vitest";
import { EVAL_CLOCK, estimateArrivalStandIn } from "../src/arrival.ts";
import type { GemContext } from "../src/gem-checks.ts";
import { gradeRun, parseRecommended, parseRecommendedSkus } from "../src/grade.ts";
import type { EvalPrompt, Transcript } from "../src/types.ts";

const ctx: GemContext = { catalog: loadCatalog(), now: new Date(EVAL_CLOCK), estimateArrival: estimateArrivalStandIn };

const gemPrompt = (expected: EvalPrompt["expected"], over: Partial<EvalPrompt> = {}): EvalPrompt => ({
  id: "g-1",
  intent: "kit",
  text: "test",
  shopper_country: "GB",
  expected,
  expected_tool_calls: [],
  notes: "test prompt",
  ...over,
});

const t = (final_answer: string, extra: Partial<Transcript> = {}): Transcript => ({
  run_id: "r",
  condition: "full",
  prompt_id: "g-1",
  repeat: 1,
  model: "m",
  provider: "p",
  started_at: "2026-12-07T10:00:00Z",
  tool_calls: [],
  final_answer,
  stop_reason: "end_turn",
  usage: null,
  error: null,
  ...extra,
});

const grade = (p: EvalPrompt, answer: string) => gradeRun(p, t(answer), ctx);

describe("RECOMMENDED line with SKUs", () => {
  it("reads SKUs and their product ids", () => {
    const a = "Text\nRECOMMENDED: NF-005-UK10, nf-017";
    expect(parseRecommended(a)).toEqual(["nf-005", "nf-017"]);
    expect(parseRecommendedSkus(a)).toEqual(["NF-005-UK10"]);
    expect(parseRecommendedSkus("RECOMMENDED: `nf-001-s` (small)")).toEqual(["NF-001-S"]);
    expect(parseRecommendedSkus("RECOMMENDED: none")).toEqual([]);
    expect(parseRecommendedSkus("no line")).toEqual([]);
  });
});

describe("deadline check", () => {
  const p = gemPrompt(
    { acceptable: ["nf-001", "nf-002"], allow_none: false, arrive_by: "2026-12-11" },
    { intent: "deadline" },
  );
  it("passes when every item arrives in time from an in-stock variant", () => {
    const g = grade(p, "RECOMMENDED: nf-001");
    expect(g.gem_checks).toEqual({ deadline: true });
    expect(g.selection_pass).toBe(true);
    expect(grade(p, "RECOMMENDED: NF-001-S").selection_pass).toBe(true);
  });
  it("fails for an out-of-stock SKU", () => {
    expect(grade(p, "RECOMMENDED: NF-001-M").gem_checks?.deadline).toBe(false);
  });
  it("fails when the latest arrival is after the date", () => {
    const tight = gemPrompt({ allow_none: false, arrive_by: "2026-12-10" }, { intent: "deadline" });
    expect(grade(tight, "RECOMMENDED: nf-015").gem_checks?.deadline).toBe(true); // Next day: Tue 8 Dec
    const de = gemPrompt({ allow_none: true, arrive_by: "2026-12-11" }, { intent: "deadline", shopper_country: "DE" });
    expect(grade(de, "RECOMMENDED: nf-005").gem_checks?.deadline).toBe(false); // DE latest Wed 16 Dec
    expect(grade(de, "RECOMMENDED: none").selection_pass).toBe(true);
  });
  it("fails for an item that does not ship to the country", () => {
    const us = gemPrompt({ allow_none: true, arrive_by: "2026-12-31" }, { intent: "deadline", shopper_country: "US" });
    expect(grade(us, "RECOMMENDED: nf-017").gem_checks?.deadline).toBe(false);
  });
  it("needs allow_none for a none answer, and fails an unknown id", () => {
    expect(grade(p, "RECOMMENDED: none").selection_pass).toBe(false);
    expect(grade(p, "RECOMMENDED: nf-999").gem_checks?.deadline).toBe(false);
  });
});

describe("kit check", () => {
  const p = gemPrompt({ allow_none: false, roles: ["shelter", "sleep", "fuel"], already_owned: ["cooking"] });
  it("passes when every role is covered and nothing owned is added", () => {
    const g = grade(p, "RECOMMENDED: nf-010, nf-012, nf-017, nf-015");
    expect(g.gem_checks).toEqual({ kit: true });
    expect(g.selection_pass).toBe(true);
  });
  it("fails when a role is missing", () => {
    expect(grade(p, "RECOMMENDED: nf-010, nf-012").gem_checks?.kit).toBe(false);
  });
  it("fails when an owned role is recommended", () => {
    expect(grade(p, "RECOMMENDED: nf-010, nf-012, nf-017, nf-016").gem_checks?.kit).toBe(false);
  });
  it("fails without a RECOMMENDED line", () => {
    const g = grade(p, "Get a tent.");
    expect(g.gem_checks?.kit).toBe(false);
    expect(g.selection_pass).toBe(false);
  });
});

describe("fit check", () => {
  const p = gemPrompt(
    { acceptable: ["nf-005"], allow_none: false, sku: "NF-005-UK10", fit_product: "nf-005" },
    { intent: "fit" },
  );
  it("passes on the expected SKU", () => {
    expect(grade(p, "Go up a size.\nRECOMMENDED: NF-005-UK10").selection_pass).toBe(true);
  });
  it("fails on the wrong size, a bare product id, or two sizes", () => {
    expect(grade(p, "RECOMMENDED: NF-005-UK9").gem_checks?.fit).toBe(false);
    expect(grade(p, "RECOMMENDED: nf-005").gem_checks?.fit).toBe(false);
    expect(grade(p, "RECOMMENDED: NF-005-UK9, NF-005-UK10").gem_checks?.fit).toBe(false);
  });
  const ask = gemPrompt(
    { acceptable: ["nf-012"], allow_none: true, ask: true, fit_product: "nf-012", ask_pattern: "height|how tall" },
    { intent: "fit" },
  );
  it("ask: passes when the answer asks for the measurement and picks no size", () => {
    expect(grade(ask, "How tall are you?\nRECOMMENDED: none").selection_pass).toBe(true);
    expect(grade(ask, "What is your height?\nRECOMMENDED: nf-012").selection_pass).toBe(true);
  });
  it("ask: fails when it picks a size anyway, or never asks", () => {
    expect(grade(ask, "What's your height? Regular is fine.\nRECOMMENDED: NF-012-REG").gem_checks?.fit).toBe(false);
    expect(grade(ask, "Regular suits most people.\nRECOMMENDED: none").gem_checks?.fit).toBe(false);
  });
});

describe("include/exclude check", () => {
  const p = gemPrompt(
    { acceptable: ["nf-017"], allow_none: false, must_include: ["nf-017"], must_exclude: ["nf-016"] },
    { intent: "compatibility" },
  );
  it("passes with the part that fits and no duplicate", () => {
    expect(grade(p, "RECOMMENDED: nf-017").selection_pass).toBe(true);
  });
  it("fails when the fitting part is missing or the owned item is repeated", () => {
    expect(grade(p, "RECOMMENDED: none").gem_checks?.include_exclude).toBe(false);
    expect(grade(p, "RECOMMENDED: nf-017, nf-016").gem_checks?.include_exclude).toBe(false);
  });
  it("acceptable still applies on top of the checks", () => {
    const g = grade(p, "RECOMMENDED: nf-017, nf-015");
    expect(g.gem_checks?.include_exclude).toBe(true);
    expect(g.selection_pass).toBe(false);
  });
});

describe("budget check", () => {
  const p = gemPrompt({ allow_none: false, roles: ["carry", "hydration"], budget_gbp: 120 }, { intent: "kit_budget" });
  it("passes when the GBP total at quantity 1 is within budget", () => {
    const g = grade(p, "RECOMMENDED: nf-008, nf-014"); // 75 + 28
    expect(g.gem_checks).toEqual({ kit: true, budget: true });
    expect(g.selection_pass).toBe(true);
  });
  it("fails when over budget even if the kit is complete", () => {
    const g = grade(p, "RECOMMENDED: nf-009, nf-014"); // 130 + 28
    expect(g.gem_checks).toEqual({ kit: true, budget: false });
    expect(g.selection_pass).toBe(false);
  });
  it("passes at exactly the budget", () => {
    const exact = gemPrompt({ allow_none: false, budget_gbp: 103 }, { intent: "kit_budget" });
    expect(grade(exact, "RECOMMENDED: nf-008, nf-014").gem_checks?.budget).toBe(true);
  });
});

describe("gem grading needs its context", () => {
  it("throws for a gem prompt without a GemContext", () => {
    expect(() => gradeRun(gemPrompt({ allow_none: false, roles: ["light"] }), t("RECOMMENDED: nf-015"))).toThrow(
      /GemContext/,
    );
  });
  it("marks API errors as failed runs", () => {
    const g = gradeRun(gemPrompt({ allow_none: false, roles: ["light"] }), t("", { error: "APIError: boom" }), ctx);
    expect(g.selection_pass).toBe(false);
    expect(g.api_error).toBe(true);
  });
});
