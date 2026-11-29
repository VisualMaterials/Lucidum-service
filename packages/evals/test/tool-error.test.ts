import { describe, expect, it } from "vitest";
import { parseToolError } from "../src/tool-error.ts";

const err = { error: { code: "NOT_FOUND", message: "No product with id nf-999." } };

describe("parseToolError", () => {
  it("reads a JSON text block with no structuredContent (proposed shape)", () => {
    expect(parseToolError({ isError: true, content: [{ type: "text", text: JSON.stringify(err) }] })).toEqual(err);
  });
  it("falls back to structuredContent (frozen contract, spec 02 server on main)", () => {
    expect(
      parseToolError({
        isError: true,
        content: [{ type: "text", text: "NOT_FOUND: No product." }],
        structuredContent: err,
      }),
    ).toEqual(err);
  });
  it("returns undefined for successes and unparseable errors", () => {
    expect(parseToolError({ isError: false, content: [{ type: "text", text: JSON.stringify(err) }] })).toBeUndefined();
    expect(parseToolError({ isError: true, content: [{ type: "text", text: "oops" }] })).toBeUndefined();
  });
});
