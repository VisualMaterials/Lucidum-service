import { type ToolError, type ToolErrorCode, toolErrorContent } from "@agent-ready/contracts/browser";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

/**
 * A failure a tool reports to the caller. Thrown inside tool handlers and turned
 * into an `isError: true` result with no structuredContent and one text block
 * holding the ToolError as JSON (contracts/README.md, error.schema.json). The message is shown to shoppers, so it must be
 * plain language and never contain a stack trace or internal detail.
 */
export class ToolFailure extends Error {
  readonly code: ToolErrorCode;
  readonly details: Record<string, unknown> | undefined;

  constructor(code: ToolErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "ToolFailure";
    this.code = code;
    this.details = details;
  }
}

export function errorResult(code: ToolErrorCode, message: string, details?: Record<string, unknown>): CallToolResult {
  const body: ToolError = { error: details ? { code, message, details } : { code, message } };
  // No structuredContent: clients check it against the tool's outputSchema even on errors.
  return { isError: true, content: toolErrorContent(body) };
}

/** Message used for anything unexpected. Deliberately says nothing about the cause. */
export const INTERNAL_MESSAGE = "Something went wrong on the catalogue server. Please try again.";
