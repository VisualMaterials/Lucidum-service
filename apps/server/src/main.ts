// Local dev server: `pnpm dev`. Configured from environment variables (see config.ts).
import { configFromEnv } from "./config.ts";
import { createServer, HEALTH_PATH } from "./server.ts";

const { port, host, server } = configFromEnv();
const { url, close } = await createServer(server).listen(port, host);
process.stderr.write(`MCP server on ${url}\nHealth check on ${url.replace(/\/mcp$/, HEALTH_PATH)}\n`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void close().then(() => process.exit(0)));
}
