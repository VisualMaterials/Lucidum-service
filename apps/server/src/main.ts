// Local dev server: `pnpm dev`. Configured from environment variables (see config.ts).
import { configFromEnv } from "./config.ts";
import { serverConfig } from "./demo-auth.ts";
import { createServer, HEALTH_PATH } from "./server.ts";

const env = configFromEnv();
const { port, host, basketSecretSet } = env;
if (!basketSecretSet) {
  process.stderr.write("BASKET_SECRET is not set: using a random secret, so baskets stop working on restart.\n");
}
const { url, close } = await createServer(await serverConfig(env)).listen(port, host);
process.stderr.write(`MCP server on ${url}\nHealth check on ${url.replace(/\/mcp$/, HEALTH_PATH)}\n`);
if (env.demoAuth) process.stderr.write(`Demo sign-in on, issuer ${env.demoAuth.publicUrl}\n`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void close().then(() => process.exit(0)));
}
