// Local dev server: `pnpm dev`. Configured from environment variables (see config.ts).
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadSitePacks, SITES_DIR } from "@agent-ready/capabilities";
import { createAdminHandler, listenAdmin } from "./admin.ts";
import { ephemeralBasketSecret } from "./basket-token.ts";
import { configFromEnv } from "./config.ts";
import { clientKeyFrom, createConsoleAccess } from "./console-access.ts";
import { fileState, memoryState } from "./console-state.ts";
import { consoleUi } from "./console-ui.ts";
import { serverConfig } from "./demo-auth.ts";
import { createServer, HEALTH_PATH } from "./server.ts";
import { createShowcase } from "./showcase.ts";
import { createSiteRouter } from "./sites.ts";

const env = configFromEnv();
const { port, host, basketSecretSet } = env;
if (!basketSecretSet) {
  process.stderr.write("BASKET_SECRET is not set: using a random secret, so baskets stop working on restart.\n");
}
// One base secret for the root and every site (sites derive their own from it), even when random.
const basketSecret = env.server.basket?.secret ?? ephemeralBasketSecret();
env.server.basket = { ...env.server.basket, secret: basketSecret };
const config = await serverConfig(env);
const root = createServer(config);

// Demo console (specs/demo-console, DC2): sites under /s/<id>/ and the admin API on a private port.
// SITES_DIR=off keeps the server exactly as before.
const sitesDir = process.env.SITES_DIR ?? SITES_DIR;
const packs = sitesDir !== "off" && existsSync(sitesDir) ? loadSitePacks(sitesDir) : [];
let handler = root.handleHttp;
if (packs.length) {
  const statePath = process.env.CONSOLE_STATE_PATH;
  const state = statePath ? fileState(statePath) : memoryState();
  if (statePath && !state.writable) {
    process.stderr.write(`CONSOLE_STATE_PATH ${statePath} is not writable: switches stay at the site defaults.\n`);
  }
  const { catalog: _c, auth: _a, accounts: _ac, authServer: _as, site: _s, basket: _b, ...shared } = config;
  // Site storefronts (static exports built with basePath /s/<id>): the boutique's, when it has been built.
  const boutique = process.env.BOUTIQUE_DIST ?? fileURLToPath(new URL("../../boutique/out", import.meta.url));
  const storefronts = existsSync(join(boutique, "index.html")) ? { "sorrel-and-fig": boutique } : {};
  const router = createSiteRouter({ packs, state, root, shared, basketSecret, storefronts });
  handler = router.handleHttp;
  process.stderr.write(`Sites: ${packs.map((p) => `/s/${p.json.id}/`).join(", ")}\n`);

  // DC6: the console on the public port, behind a password (specs/demo-console/04-access-and-showcase.md).
  // Fails closed: with a secret missing, the console stays off the public port and the server still starts.
  const { CONSOLE_PASSWORD_HASH: passwordHash, CONSOLE_SESSION_KEY: sessionKey } = process.env;
  const consoleOrigin = process.env.CONSOLE_ORIGIN ?? process.env.PUBLIC_URL;
  if (process.env.CONSOLE_PUBLIC === "on" && !(passwordHash && sessionKey && consoleOrigin)) {
    process.stderr.write(
      "CONSOLE_PUBLIC=on but CONSOLE_PASSWORD_HASH, CONSOLE_SESSION_KEY or CONSOLE_ORIGIN is missing: console stays private.\n",
    );
  } else if (process.env.CONSOLE_PUBLIC === "on" && passwordHash && sessionKey && consoleOrigin) {
    const publicOrigin = new URL(consoleOrigin).origin;
    const gate = createConsoleAccess({
      admin: createAdminHandler({
        router,
        ui: consoleUi(),
        via: "signed-in",
        signedIn: true,
        allowedOrigins: [publicOrigin],
        publicUrl: publicOrigin,
        ...(process.env.STORE_URL ? { storeUrl: process.env.STORE_URL } : {}),
      }),
      passwordHash,
      sessionKey,
      publicOrigin,
      clientKey: clientKeyFrom(config),
      log: (e) => process.stderr.write(`${JSON.stringify({ ts: new Date().toISOString(), ...e })}\n`),
    });
    const sites = handler;
    handler = async (req, res) => {
      if (!(await gate(req, res))) await sites(req, res);
    };
    process.stderr.write(`Console on ${publicOrigin}/console/ (signed in)\n`);
  }

  // DC7: the public, read-only showcase at /showcase/ for the sites in SHOWCASE_SITES.
  const showcaseSites = (process.env.SHOWCASE_SITES ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  if (showcaseSites.length && consoleOrigin) {
    const origin = new URL(consoleOrigin).origin;
    const showcase = createShowcase({
      router,
      sites: showcaseSites,
      publicUrl: origin,
      storeUrls: {
        northfield: `${origin}/`,
        ...Object.fromEntries(Object.keys(storefronts).map((id) => [id, `${origin}/s/${id}/`])),
      },
      ...(process.env.SHOWCASE_CONTACT ? { contact: process.env.SHOWCASE_CONTACT } : {}),
      index: process.env.SHOWCASE_INDEX === "on",
      clientKey: clientKeyFrom(config),
    });
    const next = handler;
    handler = async (req, res) => {
      if (!(await showcase(req, res))) await next(req, res);
    };
    process.stderr.write(`Showcase on ${origin}/showcase/ (${showcaseSites.join(", ")})\n`);
  }

  const adminPort = process.env.ADMIN_PORT ?? "8081";
  if (adminPort !== "off") {
    const admin = createAdminHandler({
      router,
      ui: consoleUi(),
      via: "private",
      ...(process.env.PUBLIC_URL ? { publicUrl: process.env.PUBLIC_URL } : {}),
      ...(process.env.STORE_URL ? { storeUrl: process.env.STORE_URL } : {}),
    });
    const { origin } = await listenAdmin(admin, Number(adminPort), process.env.ADMIN_HOST ?? "127.0.0.1");
    process.stderr.write(`Console on ${origin}/console/ (private: never expose this port)\n`);
  }
}

const { createServer: createHttp } = await import("node:http");
const http = createHttp((req, res) => void handler(req, res));
await new Promise<void>((done) => http.listen(port, host, done));
const shown = host.includes(":") ? `[${host}]` : host;
const url = `http://${shown}:${port}/mcp`;
process.stderr.write(`MCP server on ${url}\nHealth check on ${url.replace(/\/mcp$/, HEALTH_PATH)}\n`);
if (env.demoAuth) process.stderr.write(`Demo sign-in on, issuer ${env.demoAuth.publicUrl}\n`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    http.closeAllConnections();
    http.close(() => process.exit(0));
  });
}
