import type { ToolError } from "@agent-ready/contracts";

/** The parts of a CallToolResult the error parser looks at. */
export interface ToolResultLike {
  isError?: boolean | undefined;
  content?: unknown[] | undefined;
  /** Only read as a transitional fallback; see parseToolError. */
  structuredContent?: unknown;
}

export function isToolError(value: unknown): value is ToolError {
  if (typeof value !== "object" || value === null || !("error" in value)) return false;
  const error = (value as { error: unknown }).error;
  return (
    typeof error === "object" &&
    error !== null &&
    typeof (error as { code?: unknown }).code === "string" &&
    typeof (error as { message?: unknown }).message === "string"
  );
}

/**
 * Read the ToolError from an `isError: true` result. Per the approved contract
 * change, errors carry no structuredContent: the error is one text content
 * block whose text is JSON.stringify(ToolError).
 *
 * Transitional: servers built before that change put the ToolError in
 * structuredContent, so that is accepted as a fallback. Returns undefined when
 * nothing parses; callers then show a generic message.
 *
 * TODO: switch to `parseToolError` from @agent-ready/contracts once it lands
 * (same signature for `{ isError, content }`), and drop the fallback.
 */
export function parseToolError(result: ToolResultLike): ToolError | undefined {
  if (!result.isError) return undefined;
  for (const block of result.content ?? []) {
    if (typeof block !== "object" || block === null) continue;
    const { type, text } = block as { type?: unknown; text?: unknown };
    if (type !== "text" || typeof text !== "string") continue;
    try {
      const parsed: unknown = JSON.parse(text);
      if (isToolError(parsed)) return parsed;
    } catch {
      // Not JSON (e.g. a plain "CODE: message" line); keep looking.
    }
  }
  return isToolError(result.structuredContent) ? result.structuredContent : undefined;
}
