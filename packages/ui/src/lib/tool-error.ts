// Browser-safe mirror of parseToolError from @agent-ready/contracts.
// The contracts package can't be bundled into the UI: its entry module
// resolves CONTRACTS_DIR with node:path/node:url at load time. Only types are
// imported here; test/tool-error.test.ts checks this agrees with the
// contracts implementation, so drift fails CI.
// TODO: import from contracts directly once it has a browser-safe entry point.
import type { ToolError, ToolErrorCode } from "@agent-ready/contracts";

const TOOL_ERROR_CODES: readonly ToolErrorCode[] = [
  "INVALID_INPUT",
  "NOT_FOUND",
  "UNSUPPORTED_COUNTRY",
  "RATE_LIMITED",
  "UNAUTHORIZED",
  "INTERNAL",
];

/** The ToolError in an `isError: true` result's first text block (JSON), or undefined. */
export function parseToolError(result: {
  isError?: boolean | undefined;
  content?: unknown[] | undefined;
}): ToolError | undefined {
  if (!result.isError) return undefined;
  const block = result.content?.[0] as { type?: unknown; text?: unknown } | undefined;
  if (block?.type !== "text" || typeof block.text !== "string") return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(block.text);
  } catch {
    return undefined;
  }
  const error = (parsed as { error?: { code?: unknown; message?: unknown; details?: unknown } } | null)?.error;
  if (!error || typeof error.message !== "string") return undefined;
  if (!TOOL_ERROR_CODES.includes(error.code as ToolErrorCode)) return undefined;
  const details =
    error.details && typeof error.details === "object" && !Array.isArray(error.details)
      ? (error.details as Record<string, unknown>)
      : undefined;
  return { error: { code: error.code as ToolErrorCode, message: error.message, ...(details ? { details } : {}) } };
}
