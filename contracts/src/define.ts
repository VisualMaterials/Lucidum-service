import type { Static, TObject } from "@sinclair/typebox";

/** MCP tool annotations (hints for clients; see MCP spec `ToolAnnotations`). */
export interface ToolAnnotations {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

/**
 * A connector tool contract. `inputSchema` / `outputSchema` are JSON Schema objects
 * (TypeBox), passed as-is to MCP `tools/list`. `examples` are valid inputs, reused by
 * contract tests and by spec 03 evals as seed cases.
 */
export interface ToolContract<I extends TObject = TObject, O extends TObject = TObject> {
  /** Stable wire name. snake_case, matches /^[a-z][a-z0-9_]{0,63}$/. Never rename once shipped. */
  name: string;
  title: string;
  /** Written for model tool selection: what it does, when to use it, when not to. */
  description: string;
  inputSchema: I;
  outputSchema: O;
  annotations: ToolAnnotations;
  examples: Static<I>[];
}

export const defineTool = <I extends TObject, O extends TObject>(c: ToolContract<I, O>) => c;

export type ToolInput<C> = C extends ToolContract<infer I, TObject> ? Static<I> : never;
export type ToolOutput<C> = C extends ToolContract<TObject, infer O> ? Static<O> : never;

export const READ_ONLY: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
