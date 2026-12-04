// Shared setup for the storefront's browser tests: the built site, served by the real MCP server.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, sep } from "node:path";
import { createServer, silentLogger } from "@agent-ready/server";
import type { Page } from "playwright";

export const STOREFRONT = join(import.meta.dirname, "..");
export const OUT = join(STOREFRONT, "out");
export const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

export function requireBuild(dir = OUT) {
  if (!existsSync(join(dir, "index.html"))) {
    throw new Error(`No storefront build at ${dir}. Run: pnpm --filter @agent-ready/storefront build`);
  }
}

/** Serve a built site exactly as production does (same headers, same CSP), without rate limits. */
export async function serveSite(root = OUT) {
  const app = createServer({
    rateLimit: false,
    ui: false,
    site: { root, rateLimit: false },
    logger: silentLogger,
  });
  const { url, close } = await app.listen(0);
  return { base: url.replace(/\/mcp$/, ""), close, callTool: app.callTool };
}

/** Every URL path the site serves: clean URLs for pages, file paths for everything else. */
export function routes(root = OUT): { path: string; page: boolean }[] {
  const out: { path: string; page: boolean }[] = [];
  const walk = (dir: string) => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      if (d.name.startsWith(".")) continue;
      const p = join(dir, d.name);
      if (d.isDirectory()) walk(p);
      else {
        const rel = relative(root, p).split(sep).join("/");
        if (rel.endsWith(".html")) {
          if (rel === "404.html" || rel.startsWith("_not-found")) continue;
          out.push({ path: rel === "index.html" ? "/" : `/${rel.replace(/(\/index)?\.html$/, "")}`, page: true });
        } else out.push({ path: `/${rel}`, page: false });
      }
    }
  };
  walk(root);
  return out;
}

/** Records CSP violations (from inside the page) and requests to any other origin. */
export async function watch(page: Page, base: string) {
  const origin = new URL(base).origin;
  const foreign: string[] = [];
  page.on("request", (r) => {
    const u = r.url();
    if (u.startsWith("data:") || u.startsWith("blob:")) return;
    if (new URL(u).origin !== origin) foreign.push(u);
  });
  await page.addInitScript(() => {
    const w = window as unknown as { __csp: string[] };
    w.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      w.__csp.push(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`);
    });
  });
  return {
    foreign,
    violations: () => page.evaluate(() => (window as unknown as { __csp: string[] }).__csp),
  };
}
