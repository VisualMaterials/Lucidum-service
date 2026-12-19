// The storefront's static export, served from the MCP server's origin (spec 06, security gate).
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { get } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { createServer, inlineScriptHashes, type LogEntry, loadSite, SECURITY_HEADERS } from "../src/index.ts";

const BOOT = "self.__next_f=self.__next_f||[];self.__next_f.push([0])";
const sha = (s: string) => createHash("sha256").update(s).digest("base64");

/** A tiny stand-in for apps/storefront/out. */
function fixtureSite() {
  const root = mkdtempSync(join(tmpdir(), "site-"));
  const page = (title: string) =>
    `<!doctype html><html><head><title>${title}</title><script src="/_next/static/chunks/app.js" async></script></head><body><h1>${title}</h1><script>${BOOT}</script></body></html>`;
  writeFileSync(join(root, "index.html"), page("Home"));
  writeFileSync(join(root, "404.html"), page("Off the map"));
  mkdirSync(join(root, "products"));
  writeFileSync(join(root, "products", "nf-001.html"), page("Fellside"));
  mkdirSync(join(root, "_next", "static", "chunks"), { recursive: true });
  writeFileSync(join(root, "_next", "static", "chunks", "app.js"), "console.log(1)");
  writeFileSync(join(root, "_next", "static", "chunks", "big.js"), "console.log('northfield');\n".repeat(400));
  mkdirSync(join(root, "photos", "nf-001"), { recursive: true });
  writeFileSync(join(root, "photos", "nf-001", "hero-640.webp"), Buffer.from([0x52, 0x49, 0x46, 0x46]));
  writeFileSync(join(root, "secret.env"), "API_KEY=nope"); // an unknown type: never served
  return root;
}

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (closers.length) await closers.pop()?.();
});

async function start(root = fixtureSite(), rateLimit?: { capacity: number; refillPerSecond: number }) {
  const logs: LogEntry[] = [];
  const { url, close } = await createServer({
    rateLimit: false,
    site: { root, ...(rateLimit ? { rateLimit } : {}) },
    logger: (e) => logs.push(e),
  }).listen(0);
  closers.push(close);
  return { base: url.replace(/\/mcp$/, ""), logs };
}

describe("static site", () => {
  it("compresses text for browsers that accept it, never images, and says it varies", async () => {
    const { base } = await start();
    const raw = (path: string, acceptEncoding?: string) =>
      new Promise<{ headers: Record<string, string | string[] | undefined>; body: Buffer }>((ok, fail) => {
        get(base + path, { headers: acceptEncoding ? { "accept-encoding": acceptEncoding } : {} }, (res) => {
          const parts: Buffer[] = [];
          res.on("data", (c: Buffer) => parts.push(c));
          res.on("end", () => ok({ headers: res.headers, body: Buffer.concat(parts) }));
        }).on("error", fail);
      });
    const plain = "console.log('northfield');\n".repeat(400);
    const br = await raw("/_next/static/chunks/big.js", "gzip, deflate, br");
    expect(br.headers["content-encoding"]).toBe("br");
    expect(br.headers.vary).toBe("accept-encoding");
    expect(Number(br.headers["content-length"])).toBe(br.body.length);
    expect(brotliDecompressSync(br.body).toString()).toBe(plain);
    const gz = await raw("/_next/static/chunks/big.js", "gzip");
    expect(gz.headers["content-encoding"]).toBe("gzip");
    expect(gunzipSync(gz.body).toString()).toBe(plain);
    // Refused with q=0, or not offered: sent as stored.
    for (const ae of ["br;q=0, gzip;q=0", undefined]) {
      const none = await raw("/_next/static/chunks/big.js", ae);
      expect(none.headers["content-encoding"]).toBeUndefined();
      expect(none.body.toString()).toBe(plain);
    }
    const img = await raw("/photos/nf-001/hero-640.webp", "br");
    expect(img.headers["content-encoding"]).toBeUndefined();
    expect(img.headers.vary).toBeUndefined();
  });

  it("hashes inline scripts, and only inline scripts", () => {
    const html = `<script src="/a.js"></script><script>${BOOT}</script><script>${BOOT}</script><script></script>`;
    expect(inlineScriptHashes(html)).toEqual([sha(BOOT)]);
  });

  it("serves pages at clean URLs with a hash-based CSP and no 'unsafe-inline'", async () => {
    const { base } = await start();
    for (const path of ["/", "/products/nf-001", "/products/nf-001.html", "/products/nf-001/"]) {
      const res = await fetch(base + path);
      expect(res.status, path).toBe(200);
      expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
      const csp = res.headers.get("content-security-policy") ?? "";
      expect(csp).toContain(`script-src 'self' 'sha256-${sha(BOOT)}'`);
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("default-src 'self'");
      expect(csp).not.toContain("unsafe-inline");
      expect(csp).not.toContain("unsafe-eval");
      expect(res.headers.get("cache-control")).toBe("no-cache");
    }
  });

  it("sends the security headers on every response: pages, assets, 404s, /mcp and /healthz", async () => {
    const { base } = await start();
    const paths = [
      "/",
      "/products/nf-001",
      "/_next/static/chunks/app.js",
      "/photos/nf-001/hero-640.webp",
      "/nope",
      "/healthz",
    ];
    for (const path of paths) {
      const res = await fetch(base + path);
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
        if (k === "content-security-policy") expect(res.headers.get(k), `${path} ${k}`).toBeTruthy();
        else expect(res.headers.get(k), `${path} ${k}`).toBe(v);
      }
    }
    const mcp = await fetch(`${base}/mcp`, { method: "GET" });
    expect(mcp.headers.get("strict-transport-security")).toBe(SECURITY_HEADERS["strict-transport-security"]);
    expect(mcp.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("gives content-hashed assets a long cache lifetime", async () => {
    const { base } = await start();
    const js = await fetch(`${base}/_next/static/chunks/app.js`);
    expect(js.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(js.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    const img = await fetch(`${base}/photos/nf-001/hero-640.webp`);
    expect(img.headers.get("cache-control")).toBe("public, max-age=604800");
  });

  it("serves the 404 page for unknown paths, and never escapes the root", async () => {
    const { base } = await start();
    for (const path of [
      "/nope",
      "/../package.json",
      "/%2e%2e/%2e%2e/etc/passwd",
      "/secret.env",
      "/products/%00",
      "/%E0%A4%A",
    ]) {
      const res = await fetch(base + path);
      expect(res.status, path).toBe(404);
      const body = await res.text();
      expect(body).toContain("Off the map");
      expect(body).not.toContain("API_KEY");
    }
  });

  it("accepts GET and HEAD only", async () => {
    const { base } = await start();
    const head = await fetch(`${base}/`, { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    const post = await fetch(`${base}/`, { method: "POST", body: "x" });
    expect(post.status).toBe(405);
    expect(post.headers.get("allow")).toBe("GET, HEAD");
  });

  it("sets no cookies", async () => {
    const { base } = await start();
    for (const path of ["/", "/products/nf-001", "/nope"])
      expect((await fetch(base + path)).headers.get("set-cookie")).toBeNull();
  });

  it("rate-limits storefront requests per client", async () => {
    const { base } = await start(fixtureSite(), { capacity: 3, refillPerSecond: 0.001 });
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await fetch(`${base}/`)).status);
    expect(codes).toEqual([200, 200, 200, 429]);
  });

  it("logs served paths, never query strings or unknown text", async () => {
    const { base, logs } = await start();
    await fetch(`${base}/products/nf-001?q=alice%40example.com`);
    await fetch(`${base}/search-for-alice-at-example`);
    const paths = logs.filter((l) => l.event === "http_request").map((l) => (l as { path: string }).path);
    expect(paths).toContain("/products/nf-001");
    expect(paths).toContain("other");
    expect(JSON.stringify(logs)).not.toMatch(/alice/);
  });

  it("refuses a build whose pages carry inline styles", () => {
    const root = fixtureSite();
    writeFileSync(join(root, "bad.html"), `<html><body><p style="color:red">x</p></body></html>`);
    expect(() => loadSite(root)).toThrow(/inline style/);
  });
});
