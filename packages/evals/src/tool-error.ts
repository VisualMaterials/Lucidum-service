// Reads a ToolError from a tool result, whichever of the two shapes it uses:
//
//   1. A text content block whose text is JSON.stringify(ToolError). This is the
//      proposed shape, with no structuredContent on errors, because MCP clients
//      validate structuredContent against the tool's outputSchema even on errors.
//   2. structuredContent shaped like contracts/error.schema.json. This is the
//      frozen contract and what the spec 02 server on main returns today.
//
// TODO: switch to parseToolError from @agent-ready/contracts once spec 02 adds
// it, and drop shape 2 if the contract change is made.
import type { ToolError } from "@agent-ready/contracts";

const isToolError = (v: unknown): v is ToolError =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as ToolError).error?.code === "string" &&
  typeof (v as ToolError).error?.message === "string";

export function parseToolError(result: {
  isError?: boolean;
  content?: unknown[];
  structuredContent?: unknown;
}): ToolError | undefined {
  if (!result.isError) return undefined;
  for (const block of result.content ?? []) {
    const text = (block as { type?: string; text?: unknown }).text;
    if ((block as { type?: string }).type !== "text" || typeof text !== "string") continue;
    try {
      const parsed: unknown = JSON.parse(text);
      if (isToolError(parsed)) return parsed;
    } catch {
      // Not JSON (e.g. "NOT_FOUND: ..."); try the next block or structuredContent.
    }
  }
  return isToolError(result.structuredContent) ? result.structuredContent : undefined;
}
