/**
 * Serves the storefront's static export (apps/storefront/out) from the same origin as /mcp (spec 06).
 *
 * Security model:
 * - Only files present at startup are served: every request is a Map lookup of a known URL path,
 *   so path traversal is impossible by construction. Unknown file types are never served.
 * - Every HTML page gets a Content-Security-Policy whose script-src lists the SHA-256 hashes of that
 *   page's inline scripts (Next.js's bootstrap), computed here from the built files. Never 'unsafe-inline'.
 * - The page markup carries no inline styles (the build is checked for them), so style-src is 'self' only.
 * - GET and HEAD only. No cookies, no sessions, no query handling: the query string never reaches this code.
 * - Text files are sent brotli- or gzip-compressed when the browser accepts it, compressed once and kept. They
 *   are the static build, with no secret and nothing from the request in them, so compression leaks nothing.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

/** Headers on every response, pages and API alike. */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "strict-transport-security": "max-age=63072000; includeSubDomains",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": [
    "accelerometer=()",
    "autoplay=()",
    "camera=()",
    "clipboard-read=()",
    "clipboard-write=(self)", // the "Copy address" buttons
    "display-capture=()",
    "encrypted-media=()",
    "fullscreen=()",
    "geolocation=()",
    "gyroscope=()",
    "magnetometer=()",
    "microphone=()",
    "midi=()",
    "payment=()",
    "picture-in-picture=()",
    "publickey-credentials-get=()",
    "screen-wake-lock=()",
    "serial=()",
    "usb=()",
    "xr-spatial-tracking=()",
  ].join(", "),
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "x-frame-options": "DENY",
  // Overridden per page below; anything that isn't a page gets nothing.
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
};

export function pageCsp(scriptHashes: readonly string[]): string {
  const scripts = ["'self'", ...scriptHashes.map((h) => `'sha256-${h}'`)].join(" ");
  return [
    "default-src 'self'",
    `script-src ${scripts}`,
    "style-src 'self'",
    "img-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

export interface SiteEntry {
  body: Buffer;
  type: string;
  cacheControl: string;
  /** Pages only: the page's own Content-Security-Policy. */
  csp?: string;
  /** Compressed copies, made on first request (text types only). */
  br?: Buffer;
  gzip?: Buffer;
}

/** Fonts and images are compressed formats already; everything else served here is text. */
const compressible = (type: string) => !/^(image\/(webp|png|x-icon)|font\/)/.test(type);

/**
 * The body to send for this Accept-Encoding: brotli, then gzip, else as stored. Small files go as they are.
 * Exported for the server and its tests.
 */
export function encodeFor(
  entry: SiteEntry,
  acceptEncoding: string | undefined,
): { body: Buffer; encoding?: "br" | "gzip" } {
  if (!compressible(entry.type) || entry.body.length < 1024 || !acceptEncoding) return { body: entry.body };
  const accepts = (name: string) =>
    acceptEncoding.split(",").some((part) => {
      const [token, ...params] = part.trim().split(";");
      return token?.trim().toLowerCase() === name && !params.some((q) => /^\s*q=0(\.0*)?\s*$/.test(q));
    });
  if (accepts("br")) {
    entry.br ??= brotliCompressSync(entry.body, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: entry.body.length },
    });
    return { body: entry.br, encoding: "br" };
  }
  if (accepts("gzip")) {
    entry.gzip ??= gzipSync(entry.body, { level: 9 });
    return { body: entry.gzip, encoding: "gzip" };
  }
  return { body: entry.body };
}

export interface StaticSite {
  /** Look up a URL path (no query string). Returns the entry and its canonical path, or undefined. */
  lookup(path: string): { path: string; entry: SiteEntry } | undefined;
  /** The site's 404 page, served with status 404 for unknown paths. */
  notFound: SiteEntry | undefined;
  /** Number of URL paths served. */
  size: number;
}

const INLINE_SCRIPT = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;

export function inlineScriptHashes(html: string): string[] {
  const hashes = new Set<string>();
  for (const m of html.matchAll(INLINE_SCRIPT)) {
    const body = m[1] ?? "";
    if (body.length) hashes.add(createHash("sha256").update(body, "utf8").digest("base64"));
  }
  return [...hashes].sort();
}

function cacheFor(urlPath: string, type: string): string {
  if (urlPath.startsWith("/_next/static/")) return "public, max-age=31536000, immutable"; // content-hashed names
  if (type.startsWith("text/html")) return "no-cache";
  if (urlPath.startsWith("/photos/")) return "public, max-age=604800";
  return "public, max-age=3600";
}

function walk(dir: string, out: string[] = []): string[] {
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (d.name.startsWith(".")) continue;
    const p = join(dir, d.name);
    if (d.isDirectory()) walk(p, out);
    else if (d.isFile()) out.push(p);
  }
  return out;
}

export function loadSite(root: string): StaticSite {
  const entries = new Map<string, SiteEntry>();
  let notFound: SiteEntry | undefined;
  for (const file of walk(root)) {
    const type = TYPES[extname(file).toLowerCase()];
    if (!type) continue;
    const rel = relative(root, file).split(sep).join("/");
    const body = readFileSync(file);
    const urlPath = `/${rel}`;
    const entry: SiteEntry = { body, type, cacheControl: cacheFor(urlPath, type) };
    if (type.startsWith("text/html")) {
      const html = body.toString("utf8");
      if (/\sstyle="/.test(html)) throw new Error(`${rel} has an inline style attribute; the CSP allows none`);
      entry.csp = pageCsp(inlineScriptHashes(html));
      if (rel === "404.html") notFound = entry;
      // clean URLs: /index.html → /, /products/nf-001.html → /products/nf-001
      const clean = rel === "index.html" ? "/" : `/${rel.replace(/(\/index)?\.html$/, "")}`;
      entries.set(clean, entry);
    }
    entries.set(urlPath, entry);
  }
  return {
    size: entries.size,
    notFound,
    lookup(path) {
      let decoded: string;
      try {
        decoded = decodeURIComponent(path);
      } catch {
        return undefined;
      }
      if (decoded.includes("\0")) return undefined;
      const key = decoded.length > 1 && decoded.endsWith("/") ? decoded.slice(0, -1) : decoded;
      const entry = entries.get(key);
      return entry ? { path: key, entry } : undefined;
    },
  };
}
