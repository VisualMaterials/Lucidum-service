// Adapter from spec 02's real server (@agent-ready/server) to the evals'
// CatalogServer interface. Tool calls go through the server's own callTool:
// the same input validation, ranking, errors and size limits as MCP traffic.
import type { Catalog } from "@agent-ready/contracts";
import { loadCatalogToolDefinitions } from "@agent-ready/contracts";
import { createServer, silentLogger } from "@agent-ready/server";
import type { CatalogServer, ToolCallResult } from "./server.ts";

export function createRealServer(catalog: Catalog): CatalogServer {
  const app = createServer({
    catalog,
    // Evals make many calls in a burst; the limiter would turn them into RATE_LIMITED errors.
    rateLimit: false,
    // Eval transcripts already record every call; server logs would only add noise.
    logger: silentLogger,
    // The evals use tools only. Resources would need a built UI.
    ui: false,
  });
  // The four catalogue tools, verbatim as the server lists them. The server also has basket tools
  // (spec 04); the phase 1 prompts don't need them, and offering them would change cost and behaviour
  // against the recorded baselines. Spec 07's gem evals decide when to offer them.
  const definitions = loadCatalogToolDefinitions();
  return {
    listTools: () => definitions,
    callTool: async (name, args): Promise<ToolCallResult> => {
      const r = await app.callTool(name, args);
      const content = r.content.filter((c): c is { type: "text"; text: string } => c.type === "text");
      return r.structuredContent === undefined
        ? { content, isError: r.isError === true }
        : { content, structuredContent: r.structuredContent, isError: r.isError === true };
    },
  };
}
