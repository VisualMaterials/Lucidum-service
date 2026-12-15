// Public, read-only showcase of the demo console (DC7, specs/demo-console/04-access-and-showcase.md).
//
// Anyone can open /showcase/. It shows the example sites at the fixed ladder levels (presets), never
// the live switch state, and has no route that writes anything. It is built from read-only functions
// only and does not call or wrap the admin handler, so no admin route can leak through it.
//
//   GET  /showcase/                                  the page (the console UI in showcase mode)
//   GET  /showcase/console.js, /showcase/console.css the console's own files
//   GET  /api/showcase/registry                      capabilities, levels, presets
//   GET  /api/showcase/sites                         sites on the allowlist, at their presets
//   GET  /api/showcase/sites/<id>/showcase/<cap>/<n> a showcase shot named in site.json
//   GET  /api/showcase/sites/<id>/inspect?preset=l3  what Claude sees at that preset (preset required)
//   POST /api/showcase/sites/<id>/preview            {"preset": "l3", "switches": {...}} -> effective + summary; stores nothing
//   POST /api/showcase/sites/<id>/try                {"preset", "tool", "arguments"}: read-only tools only, rate limited
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { preset as findPreset, isCapabilityId, PRESETS, type SitePack, type Switches } from "@agent-ready/capabilities";
import { registryJson, showcaseImage, showcaseJson, summarise } from "./admin.ts";
import { CONSOLE_CSP, CONSOLE_DIR } from "./console-ui.ts";
import { DEFAULT_RATE_LIMIT, TokenBucketLimiter } from "./rate-limit.ts";
import type { SiteRouter } from "./sites.ts";

const API = "/api/showcase";
const MAX_BODY = 8192;
/** The level a visitor sees first. */
export const SHOWCASE_START = "l5";
/** Tools a visitor may run: catalogue reads only. Basket and account tools create state or need a shopper. */
export const SHOWCASE_TOOLS = [
  "search_products",
  "get_product",
  "check_availability",
  "get_shipping_options",
  "recommend_size",
] as const;

export interface ShowcaseOptions {
  router: SiteRouter;
  /** Site ids shown, in order (SHOWCASE_SITES). Others are 404 here. */
  sites: string[];
  /** Public origin, for the preset connector URLs. */
  publicUrl: string;
  /** Each site's public store page, by id, when it has one. */
  storeUrls?: Record<string, string>;
  /** "Get in touch" link (SHOWCASE_CONTACT): mailto: or https: only. Hidden when absent. */
  contact?: string;
  /** Let search engines index the page (SHOWCASE_INDEX=on). Default: noindex. */
  index?: boolean;
  /** Rate-limit key for "Try a call" (the client IP). */
  clientKey: (req: IncomingMessage) => string;
  /** "Try a call" limit. Default 10 a minute per client. */
  tryLimit?: { capacity: number; refillPerSecond: number };
  dir?: string;
}

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (!(req.headers["content-type"] ?? "").startsWith("application/json"))
    throw new HttpError(415, "Send application/json.");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new HttpError(413, "Request body too large.");
    chunks.push(c as Buffer);
  }
  try {
    const v = size ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error();
    return v as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "The body is not valid JSON.");
  }
}

function presetFrom(v: unknown): string {
  if (typeof v !== "string" || !findPreset(v))
    throw new HttpError(400, `Send "preset": one of ${PRESETS.map((p) => p.id).join(", ")}.`);
  return v;
}

function switchesFrom(v: unknown): Switches {
  if (v === undefined) return {};
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new HttpError(400, 'Send "switches": {...}.');
  const out: Switches = {};
  for (const [k, on] of Object.entries(v)) {
    if (!isCapabilityId(k)) throw new HttpError(400, `Unknown capability "${k}".`);
    if (typeof on !== "boolean") throw new HttpError(400, `Switch "${k}" must be true or false.`);
    out[k] = on;
  }
  return out;
}

export const safeContact = (c: string | undefined) =>
  c && /^(mailto:[^\s"<>]+|https:\/\/[^\s"<>]+)$/.test(c) ? c : undefined;

/** Returns a handler for the public port: resolves true when it answered the request. */
export function createShowcase(o: ShowcaseOptions) {
  const dir = o.dir ?? CONSOLE_DIR;
  const publicUrl = o.publicUrl.replace(/\/$/, "");
  const contact = safeContact(o.contact);
  const limiter = new TokenBucketLimiter({
    ...(o.tryLimit ?? { capacity: 10, refillPerSecond: 10 / 60 }),
    maxClients: DEFAULT_RATE_LIMIT.maxClients,
  });
  const files: Record<string, { file: string; type: string }> = {
    "/showcase/": { file: "showcase.html", type: "text/html; charset=utf-8" },
    "/showcase/console.js": { file: "console.js", type: "text/javascript; charset=utf-8" },
    "/showcase/console.css": { file: "console.css", type: "text/css; charset=utf-8" },
  };
  const cache = new Map<string, Buffer>();
  const robots = o.index ? {} : { "x-robots-tag": "noindex, nofollow" };
  const base = {
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "x-frame-options": "DENY",
    ...robots,
  };

  const send = (res: ServerResponse, status: number, body: unknown): true => {
    res.writeHead(status, { ...base, "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
    return true;
  };

  const shown = (): SitePack[] =>
    o.sites.map((id) => o.router.site(id)?.pack).filter((p): p is SitePack => p !== undefined);
  const packFor = (id: string) => (o.sites.includes(id) ? o.router.site(id)?.pack : undefined);

  // Never includes the live overrides, switches or effective set: only what each preset gives.
  const siteJson = (pack: SitePack) => {
    const id = pack.json.id;
    const levels = Object.fromEntries(
      PRESETS.map((p) => [p.id, { switches: p.switches, effective: o.router.effectiveAt(id, p.id) }]),
    );
    return {
      id,
      name: pack.json.name,
      vertical: pack.json.vertical,
      summary: pack.json.summary ?? "",
      storeName: pack.catalog.store.name,
      items: pack.catalog.items.length,
      sample: {
        productId: pack.catalog.items[0]?.id ?? "",
        sku: pack.catalog.items[0]?.variants[0]?.sku ?? "",
      },
      markets: pack.catalog.store.markets.map((m) => m.country),
      theme: pack.json.theme ?? {},
      scenes: pack.json.scenes ?? [],
      showcase: showcaseJson({ pack }, API),
      levels,
      urls: {
        store: o.storeUrls?.[id] ?? "",
        presets: Object.fromEntries(PRESETS.map((p) => [p.id, `${publicUrl}/s/${id}/p/${p.id}/mcp`])),
      },
    };
  };

  const page = (res: ServerResponse, path: string, head: boolean) => {
    const entry = files[path] as { file: string; type: string };
    let body = cache.get(entry.file);
    if (!body) {
      body = readFileSync(join(dir, entry.file));
      cache.set(entry.file, body);
    }
    res.writeHead(200, {
      ...base,
      "content-type": entry.type,
      "cache-control": "no-cache",
      "content-security-policy": CONSOLE_CSP,
    });
    res.end(head ? undefined : body);
  };

  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const url = new URL(req.url ?? "/", "http://public.local");
    const path = url.pathname;
    const get = req.method === "GET" || req.method === "HEAD";

    if (path === "/showcase") {
      res.writeHead(308, { ...base, location: "/showcase/" });
      res.end();
      return true;
    }
    if (files[path]) {
      if (!get) send(res, 405, { error: "method_not_allowed" });
      else page(res, path, req.method === "HEAD");
      return true;
    }
    if (path.startsWith("/showcase/")) {
      send(res, 404, { error: "not_found" });
      return true;
    }
    if (path !== API && !path.startsWith(`${API}/`)) return false;

    try {
      const parts = path.slice(API.length + 1).split("/");
      if (req.method === "GET" && path === `${API}/registry`) return send(res, 200, registryJson());
      if (req.method === "GET" && path === `${API}/sites`) {
        send(res, 200, {
          showcase: true,
          start: SHOWCASE_START,
          tryTools: SHOWCASE_TOOLS,
          ...(contact ? { contact } : {}),
          sites: shown().map(siteJson),
        });
        return true;
      }
      if (parts[0] === "sites" && parts[1]) {
        const pack = packFor(parts[1]);
        if (!pack) return send(res, 404, { error: `No site "${parts[1]}".` });
        const action = parts.slice(2).join("/");
        if (req.method === "GET" && parts[2] === "showcase" && parts.length === 5) {
          const img = showcaseImage(pack, parts[3] ?? "", parts[4] ?? "");
          if (!img) return send(res, 404, { error: "No such image." });
          res.writeHead(200, { ...base, "content-type": img.type, "cache-control": "public, max-age=3600" });
          res.end(img.body);
          return true;
        }
        if (req.method === "GET" && action === "inspect") {
          const seen = await o.router.inspect(pack.json.id, presetFrom(url.searchParams.get("preset") ?? undefined));
          return send(res, 200, seen);
        }
        if (req.method === "POST" && action === "preview") {
          const body = await readJson(req);
          const p = presetFrom(body.preset);
          const before = o.router.effectiveAt(pack.json.id, p);
          const after = o.router.effectiveAt(pack.json.id, p, switchesFrom(body.switches));
          return send(res, 200, { effective: after, summary: before && after && summarise(before, after) });
        }
        if (req.method === "POST" && action === "try") {
          const body = await readJson(req);
          const p = presetFrom(body.preset);
          if (typeof body.tool !== "string" || !(SHOWCASE_TOOLS as readonly string[]).includes(body.tool)) {
            throw new HttpError(403, `On the showcase you can run: ${SHOWCASE_TOOLS.join(", ")}.`);
          }
          const take = limiter.take(o.clientKey(req));
          if (!take.allowed) {
            res.setHeader("retry-after", String(take.retryAfterSeconds));
            throw new HttpError(429, "Too many calls. Try again in a minute.");
          }
          const result = await o.router.tryTool(pack.json.id, body.tool, body.arguments ?? {}, p, "showcase");
          return send(res, 200, { result });
        }
      }
      send(res, 404, { error: "not_found" });
    } catch (e) {
      if (e instanceof HttpError) send(res, e.status, { error: e.message });
      else send(res, 500, { error: "Something went wrong." });
    }
    return true;
  };
}
