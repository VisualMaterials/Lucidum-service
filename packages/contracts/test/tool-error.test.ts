import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { loadErrorSchema, parseToolError, type ToolError, toolErrorContent } from "../src/index";

const notFound: ToolError = {
  error: { code: "NOT_FOUND", message: "No product with id nf-999.", details: { id: "nf-999" } },
};

describe("tool errors travel as JSON text", () => {
  it("round-trips through toolErrorContent and parseToolError", () => {
    const content = toolErrorContent(notFound);
    expect(content).toHaveLength(1);
    expect(parseToolError({ isError: true, content })).toEqual(notFound);
  });

  it("produces text that validates against error.schema.json", () => {
    const [block] = toolErrorContent(notFound);
    expect(ajv().compile(loadErrorSchema())(JSON.parse(block.text))).toBe(true);
  });

  it("drops non-object details", () => {
    const content = [
      { type: "text", text: JSON.stringify({ error: { code: "INTERNAL", message: "x", details: [1] } }) },
    ];
    expect(parseToolError({ isError: true, content })).toEqual({ error: { code: "INTERNAL", message: "x" } });
  });

  it.each([
    ["not an error", { isError: false, content: toolErrorContent(notFound) }],
    ["no content", { isError: true }],
    ["non-text block", { isError: true, content: [{ type: "image", data: "", mimeType: "image/png" }] }],
    ["plain text", { isError: true, content: [{ type: "text", text: "NOT_FOUND: nope" }] }],
    ["JSON null", { isError: true, content: [{ type: "text", text: "null" }] }],
    ["unknown code", { isError: true, content: [{ type: "text", text: '{"error":{"code":"NOPE","message":"x"}}' }] }],
    ["missing message", { isError: true, content: [{ type: "text", text: '{"error":{"code":"INTERNAL"}}' }] }],
  ])("returns undefined for %s", (_label, result) => {
    expect(parseToolError(result as { isError?: boolean; content?: unknown[] })).toBeUndefined();
  });
});

function ajv() {
  return new Ajv2020({ strict: true, allErrors: true });
}

describe("browser entry", () => {
  it("imports no Node built-ins, so the UI bundle can use it", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../src/browser.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/from\s+["']node:/);
    expect(src).not.toMatch(/^import\s(?!type\b)/m);
  });
});
