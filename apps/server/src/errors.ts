import type { ToolError, ToolErrorCode } from "@agent-ready/contracts";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

/**
 * A failure a tool reports to the caller. Thrown inside tool handlers and turned
 * into an `isError: true` result whose structuredContent matches
 * contracts/error.schema.json. The message is shown to shoppers, so it must be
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
  return {
    isError: true,
    content: [{ type: "text", text: `${code}: ${message}` }],
    structuredContent: body as unknown as Record<string, unknown>,
  };
}

/** Message used for anything unexpected. Deliberately says nothing about the cause. */
export const INTERNAL_MESSAGE = "Something went wrong on the catalogue server. Please try again.";
