// The evals talk to the catalogue server only through this interface. Runs and
// tests use spec 02's real server through the adapter in real-server.ts.
import type { Catalog, ToolDefinition } from "@agent-ready/contracts";
import { createRealServer } from "./real-server.ts";

export interface ToolCallResult {
  /** Text content blocks. On success, the JSON of structuredContent; on error, JSON.stringify(ToolError). */
  content: Array<{ type: "text"; text: string }>;
  /**
   * The tool's outputSchema shape on success. Absent on errors: read those
   * with parseToolError from @agent-ready/contracts.
   */
  structuredContent?: unknown;
  isError: boolean;
}

export interface CatalogServer {
  listTools(): ToolDefinition[];
  callTool(name: string, args: unknown): Promise<ToolCallResult>;
}

export type CatalogServerFactory = (catalog: Catalog) => CatalogServer;

/** The server model runs use: spec 02's createServer, in process. */
export const createEvalServer: CatalogServerFactory = createRealServer;
/** Recorded in reports, so it is always clear which server answered the tool calls. */
export const EVAL_SERVER_LABEL = "real (@agent-ready/server createServer, in process)";
