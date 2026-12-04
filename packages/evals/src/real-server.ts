// Adapter from spec 02's real server (@agent-ready/server) to the evals'
// CatalogServer interface. Tool calls go through the server's own callTool:
// the same input validation, ranking, errors and size limits as MCP traffic.
import type { Catalog } from "@agent-ready/contracts";
import { BASKET_TOOL_NAMES, isAccountTool, loadToolDefinitions } from "@agent-ready/contracts";
import { createServer, fixedClock, silentLogger } from "@agent-ready/server";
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
    // Same switch as the deployed server: CLOCK_FIXED pins the clock for arrival dates (spec 02).
    // The CLI sets it for gem runs.
    ...(process.env.CLOCK_FIXED ? { clock: fixedClock(process.env.CLOCK_FIXED) } : {}),
  });
  // The served tools, verbatim as the server lists them, minus the basket tools (spec 04): no eval
  // prompt uses them yet, and offering them would add cost and change behaviour against the
  // recorded baselines. Drop the filter when a prompt needs a basket. The account tools (spec 05)
  // are not listed without sign-in, and the evals run signed out.
  const definitions = loadToolDefinitions().filter(
    (t) => !BASKET_TOOL_NAMES.includes(t.name) && !isAccountTool(t.name),
  );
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
