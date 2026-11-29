import { StringEnum } from "@lucidum/catalog-core";
import { Type, type Static } from "@sinclair/typebox";

export const TOOL_ERROR_CODES = [
  "NOT_FOUND",
  "INVALID_ARGUMENT",
  "UNSUPPORTED_COUNTRY",
  "NOT_IMPLEMENTED",
  "INTERNAL",
] as const;

/** Error payload returned in an MCP tool result with `isError: true`. */
export const ToolErrorPayload = Type.Object(
  {
    code: StringEnum(TOOL_ERROR_CODES),
    message: Type.String(),
  },
  { title: "ToolError", additionalProperties: false },
);
export type ToolErrorPayload = Static<typeof ToolErrorPayload>;

export class ToolError extends Error {
  constructor(
    readonly code: ToolErrorPayload["code"],
    message: string,
  ) {
    super(message);
    this.name = "ToolError";
  }
  toPayload(): ToolErrorPayload {
    return { code: this.code, message: this.message };
  }
}

export class NotImplementedError extends ToolError {
  constructor(readonly tool: string) {
    super(
      "NOT_IMPLEMENTED",
      `Tool "${tool}" is a contract stub; implementation belongs to spec 02.`,
    );
    this.name = "NotImplementedError";
  }
}
