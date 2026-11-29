import { describe, expect, it } from "vitest";
import { parseToolError } from "../src/lib/tool-error";

const err = { error: { code: "NOT_FOUND", message: "No product with id nf-999." } };
const text = (t: string) => ({ type: "text", text: t });

describe("parseToolError", () => {
  it("reads the ToolError from a JSON text content block", () => {
    expect(parseToolError({ isError: true, content: [text(JSON.stringify(err))] })).toEqual(err);
  });

  it("keeps details and skips non-JSON or non-text blocks", () => {
    const withDetails = { error: { ...err.error, details: { id: "nf-999" } } };
    const result = {
      isError: true,
      content: [{ type: "image" }, text("NOT_FOUND: nope"), text(JSON.stringify(withDetails))],
    };
    expect(parseToolError(result)).toEqual(withDetails);
  });

  it("returns undefined for success results and for unparseable errors", () => {
    expect(parseToolError({ content: [text(JSON.stringify(err))] })).toBeUndefined();
    expect(parseToolError({ isError: true, content: [text("boom")] })).toBeUndefined();
    expect(parseToolError({ isError: true, content: [text('{"error":"not an object"}')] })).toBeUndefined();
    expect(parseToolError({ isError: true })).toBeUndefined();
  });

  it("accepts structuredContent only as a transitional fallback", () => {
    // Shape of servers built before the error contract change.
    expect(parseToolError({ isError: true, content: [text("NOT_FOUND: nope")], structuredContent: err })).toEqual(err);
  });
});
