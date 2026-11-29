// The evals talk to the catalogue server only through this interface, so the
// stub below can be replaced by spec 02's real server without touching the
// runner, grader or tests.
import type { Catalog, ToolDefinition } from "@agent-ready/contracts";
import { createStubServer } from "./stub-server.ts";

export interface ToolCallResult {
  /** Text content blocks. On success, the JSON of structuredContent; on error, JSON.stringify(ToolError). */
  content: Array<{ type: "text"; text: string }>;
  /**
   * The tool's outputSchema shape on success. On error the frozen contract puts
   * the ToolError here too; a proposed change drops it. Read errors with
   * parseToolError (tool-error.ts), which accepts either shape.
   */
  structuredContent?: unknown;
  isError: boolean;
}

export interface CatalogServer {
  listTools(): ToolDefinition[];
  callTool(name: string, args: unknown): Promise<ToolCallResult>;
}

export type CatalogServerFactory = (catalog: Catalog) => CatalogServer;

// SWAP POINT: when spec 02's createServer(config) lands, point this at an
// adapter over it. Until then the evals run against the stub in stub-server.ts.
export const createEvalServer: CatalogServerFactory = createStubServer;
/** Recorded in reports so a stub-served run can never pass for a real-server run. Update with the swap. */
export const EVAL_SERVER_LABEL = "stub (packages/evals/src/stub-server.ts)";
