// Serves the console UI (apps/console/public) on the private admin port (DC3). Static files only,
// from a fixed list, with a strict CSP: no inline script or style, no third-party anything.
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const CONSOLE_DIR = join(dirname(fileURLToPath(import.meta.url)), "../../console/public");

const FILES: Record<string, { file: string; type: string }> = {
  "/console/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/console/console.css": { file: "console.css", type: "text/css; charset=utf-8" },
  "/console/console.js": { file: "console.js", type: "text/javascript; charset=utf-8" },
};

export const CONSOLE_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; " +
  "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** Returns a handler for the admin server's `ui` option: true when it answered the request. */
export function consoleUi(dir: string = CONSOLE_DIR) {
  const cache = new Map<string, Buffer>();
  return (req: IncomingMessage, res: ServerResponse): boolean => {
    const path = new URL(req.url ?? "/", "http://admin.local").pathname;
    if (path === "/" || path === "/console") {
      res.writeHead(302, { location: "/console/" });
      res.end();
      return true;
    }
    const entry = FILES[path];
    if (!entry || (req.method !== "GET" && req.method !== "HEAD")) return false;
    let body = cache.get(entry.file);
    if (!body) {
      body = readFileSync(join(dir, entry.file));
      cache.set(entry.file, body);
    }
    res.writeHead(200, {
      "content-type": entry.type,
      "cache-control": "no-cache",
      "content-security-policy": CONSOLE_CSP,
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    });
    res.end(req.method === "HEAD" ? undefined : body);
    return true;
  };
}
