import { parseToolError as contractsParseToolError } from "@agent-ready/contracts";
import { describe, expect, it } from "vitest";
import { parseToolError } from "../src/lib/tool-error";

const text = (t: string) => ({ type: "text", text: t });
const json = (v: unknown) => text(JSON.stringify(v));

// Inputs covering success, every branch of the parser, and hostile shapes.
const CASES: { name: string; result: { isError?: boolean; content?: unknown[] } }[] = [
  { name: "not an error", result: { content: [json({ error: { code: "NOT_FOUND", message: "x" } })] } },
  {
    name: "valid error",
    result: { isError: true, content: [json({ error: { code: "NOT_FOUND", message: "No nf-999." } })] },
  },
  {
    name: "with details",
    result: {
      isError: true,
      content: [json({ error: { code: "INVALID_INPUT", message: "Bad", details: { f: "q" } } })],
    },
  },
  {
    name: "array details dropped",
    result: { isError: true, content: [json({ error: { code: "INTERNAL", message: "x", details: [1] } })] },
  },
  { name: "unknown code", result: { isError: true, content: [json({ error: { code: "TEAPOT", message: "x" } })] } },
  { name: "missing message", result: { isError: true, content: [json({ error: { code: "NOT_FOUND" } })] } },
  { name: "not JSON", result: { isError: true, content: [text("NOT_FOUND: nope")] } },
  { name: "JSON null", result: { isError: true, content: [text("null")] } },
  { name: "non-text first block", result: { isError: true, content: [{ type: "image" }] } },
  { name: "no content", result: { isError: true } },
];

describe("local parseToolError", () => {
  for (const c of CASES) {
    it(`agrees with @agent-ready/contracts: ${c.name}`, () => {
      expect(parseToolError(c.result)).toEqual(contractsParseToolError(c.result));
    });
  }
  it("reads a valid error", () => {
    expect(parseToolError(CASES[1]?.result ?? {})).toEqual({ error: { code: "NOT_FOUND", message: "No nf-999." } });
  });
});
