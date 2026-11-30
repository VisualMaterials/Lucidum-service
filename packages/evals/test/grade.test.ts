import { describe, expect, it } from "vitest";
import { callSatisfies, gradeRun, parseRecommended } from "../src/grade.ts";
import type { EvalPrompt, Transcript } from "../src/types.ts";

const prompt: EvalPrompt = {
  id: "t-1",
  intent: "availability",
  text: "Is the medium in stock?",
  shopper_country: "GB",
  expected: { acceptable: ["nf-001"], allow_none: true },
  expected_tool_calls: [{ tool: "check_availability", args: { sku: { pattern: "^NF-001-" }, ship_to_country: "GB" } }],
  answer_patterns: ["out of stock"],
  notes: "test prompt",
};

const transcript = (final_answer: string, extra: Partial<Transcript> = {}): Transcript => ({
  run_id: "r",
  condition: "full",
  prompt_id: "t-1",
  repeat: 1,
  model: "m",
  provider: "p",
  started_at: "2026-11-29T00:00:00Z",
  tool_calls: [
    {
      name: "check_availability",
      input: { sku: "NF-001-M", quantity: 1, ship_to_country: "GB" },
      output: {},
      is_error: false,
    },
    { name: "get_product", input: { id: "x" }, output: {}, is_error: true },
  ],
  final_answer,
  stop_reason: "end_turn",
  usage: null,
  error: null,
  ...extra,
});

describe("parseRecommended", () => {
  it.each([
    ["Text\nRECOMMENDED: nf-001", ["nf-001"]],
    ["RECOMMENDED: nf-001, NF-002", ["nf-001", "nf-002"]],
    ["**RECOMMENDED:** `nf-003`", ["nf-003"]],
    ["RECOMMENDED: none", []],
    ["RECOMMENDED: nf-001.", ["nf-001"]],
    ["RECOMMENDED: nf-001 (women's cut)", ["nf-001"]],
    ["RECOMMENDED: nf-001 and nf-002", ["nf-001", "nf-002"]],
    ["RECOMMENDED: [nf-010]", ["nf-010"]],
    ["RECOMMENDED: none (nothing ships to the US)", []],
    ["RECOMMENDED: None.", []],
    ["RECOMMENDED:** nf-004 **", ["nf-004"]],
    ["RECOMMENDED: nf-001\nchanged my mind\nRECOMMENDED: nf-002", ["nf-002"]],
  ])("%j -> %j", (answer, expected) => {
    expect(parseRecommended(answer)).toEqual(expected);
  });
  it("returns null without a RECOMMENDED line, or with one naming no id and not none", () => {
    expect(parseRecommended("I suggest the Fellside.")).toBeNull();
    expect(parseRecommended("RECOMMENDED: the Fellside jacket")).toBeNull();
    expect(parseRecommended("RECOMMENDED:")).toBeNull();
  });
  it("does not treat 'nonetheless' as none", () => {
    expect(parseRecommended("RECOMMENDED: nonetheless nf-001")).toEqual(["nf-001"]);
  });
});

describe("callSatisfies", () => {
  const call = {
    name: "search_products",
    input: { query: "x", filters: { ship_to_country: "US" } },
    output: {},
    is_error: false,
  };
  it("matches any-of tool names and dotted args", () => {
    expect(
      callSatisfies(call, { tool: ["get_product", "search_products"], args: { "filters.ship_to_country": "US" } }),
    ).toBe(true);
    expect(callSatisfies(call, { tool: "search_products", args: { "filters.ship_to_country": "GB" } })).toBe(false);
    expect(callSatisfies(call, { tool: "get_product" })).toBe(false);
  });
  it("accepts an alternative call", () => {
    const product = { name: "get_product", input: { id: "nf-004" }, output: {}, is_error: false };
    const expected = {
      tool: "get_shipping_options" as const,
      args: { ship_to_country: "GB" },
      or: [{ tool: "get_product" as const, args: { id: "nf-004" } }],
    };
    expect(callSatisfies(product, expected)).toBe(true);
    expect(callSatisfies({ ...product, input: { id: "nf-005" } }, expected)).toBe(false);
  });
});

describe("gradeRun", () => {
  it("passes a correct, tool-using, pattern-matching answer and counts tool errors", () => {
    const g = gradeRun(prompt, transcript("It is out of stock.\nRECOMMENDED: nf-001"));
    expect(g).toEqual({
      recommended: ["nf-001"],
      selection_pass: true,
      tool_calls: 2,
      tool_call_errors: 1,
      tool_call_errors_by_code: { UNPARSED: 1 },
      expected_tools_pass: true,
      answer_patterns_pass: true,
      run_error: false,
      api_error: false,
    });
  });
  it("fails a recommendation outside the acceptable set, even alongside a correct one", () => {
    expect(gradeRun(prompt, transcript("RECOMMENDED: nf-001, nf-002")).selection_pass).toBe(false);
  });
  it("passes none only when allowed", () => {
    expect(gradeRun(prompt, transcript("RECOMMENDED: none")).selection_pass).toBe(true);
    const strict = { ...prompt, expected: { acceptable: ["nf-001"], allow_none: false } };
    expect(gradeRun(strict, transcript("RECOMMENDED: none")).selection_pass).toBe(false);
  });
  it("passes correct answers with trailing punctuation or notes", () => {
    expect(gradeRun(prompt, transcript("It is out of stock.\nRECOMMENDED: nf-001.")).selection_pass).toBe(true);
    expect(gradeRun(prompt, transcript("out of stock\nRECOMMENDED: none (sold out in M)")).selection_pass).toBe(true);
  });
  it("fails a missing RECOMMENDED line and a run error", () => {
    expect(gradeRun(prompt, transcript("out of stock")).selection_pass).toBe(false);
    const g = gradeRun(prompt, transcript("RECOMMENDED: nf-001", { error: "APIError: 500" }));
    expect(g.selection_pass).toBe(false);
    expect(g.run_error).toBe(true);
    expect(g.answer_patterns_pass).toBe(false);
  });
  it("fails expected tools when the call has the wrong arguments", () => {
    const t = transcript("RECOMMENDED: nf-001", {
      tool_calls: [
        { name: "check_availability", input: { sku: "NF-002-M", ship_to_country: "GB" }, output: {}, is_error: false },
      ],
    });
    expect(gradeRun(prompt, t).expected_tools_pass).toBe(false);
  });
});
