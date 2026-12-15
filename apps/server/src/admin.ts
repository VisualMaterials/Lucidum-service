// Admin API for the demo console (DC2). Served on its own port, bound to a private address
// (127.0.0.1 locally, the Fly private network in production), never on the public port.
// It changes switch state only: it can't edit catalogues, deploy or run anything.
//
//   GET  /admin/api/registry                  capabilities, levels and presets, for the console UI
//   GET  /admin/api/sites                     every site with its effective switches
//   GET  /admin/api/sites/<id>                one site
//   GET  /admin/api/sites/<id>/showcase/<capability>/<n>   a showcase shot named in site.json
//   PUT  /admin/api/sites/<id>/switches       body {"switches": {...}} -> applied, with a summary
//   POST /admin/api/sites/<id>/preview        body {"switches": {...}} -> summary, nothing applied
//   POST /admin/api/sites/<id>/reset          drop the overrides
//   POST /admin/api/sites/<id>/preset/<l1-l5> apply a ladder preset
//   GET  /admin/api/sites/<id>/inspect[?preset=l3]  what the assistant sees (tools, prompts, resources)
//   POST /admin/api/sites/<id>/try            body {"tool": "...", "arguments": {...}} -> the tool result
//   GET  /admin/api/changes?site=<id>         the change log
import { existsSync, readFileSync } from "node:fs";
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve as resolvePath } from "node:path";
import {
  CAPABILITIES,
  type Effective,
  preset as findPreset,
  isCapabilityId,
  LEVEL_NAMES,
  PRESETS,
  type SitePack,
  type Switches,
} from "@agent-ready/capabilities";
import type { SiteRouter, SiteView } from "./sites.ts";

const MAX_BODY = 16_384;
const API = "/admin/api";

export interface AdminOptions {
  router: SiteRouter;
  /** Origins allowed to call the API from a browser, besides the admin server's own. */
  allowedOrigins?: string[];
  /** Public base URL of the site servers, for the MCP URLs shown in the console. Default: the root's relative paths. */
  publicUrl?: string;
  /** Base URL of the storefront for "Open on the store" links (STORE_URL). Default: publicUrl, else none. */
  storeUrl?: string;
  /** Recorded on each change-log line: "private" (the admin port) or "signed-in" (the public port, DC6). */
  via?: "private" | "signed-in";
  /** True on the public port behind the sign-in (DC6): the console then offers "Sign out". */
  signedIn?: boolean;
  /** Serves the console UI (DC3) for paths outside /admin/api. */
  ui?: (req: IncomingMessage, res: ServerResponse) => boolean;
}

export interface Summary {
  gained: { capabilities: string[]; tools: string[]; prompts: string[]; resources: string[]; storeSurfaces: string[] };
  lost: { capabilities: string[]; tools: string[]; prompts: string[]; resources: string[]; storeSurfaces: string[] };
  /** Live connector URLs may serve a cached tool list until the host refetches (DC0 notes). */
  refreshNote?: string;
}

const diff = (a: readonly string[], b: readonly string[]) => b.filter((x) => !a.includes(x));

export function summarise(before: Effective, after: Effective): Summary {
  const side = (from: Effective, to: Effective) => ({
    capabilities: diff(from.on, to.on),
    tools: diff(from.tools, to.tools),
    prompts: diff(from.prompts, to.prompts),
    resources: diff(from.resources, to.resources),
    storeSurfaces: diff(from.storeSurfaces, to.storeSurfaces),
  });
  const gained = side(before, after);
  const lost = side(after, before);
  const assistantChanged =
    [gained, lost].some((s) => s.tools.length + s.prompts.length + s.resources.length > 0) ||
    before.degraded !== after.degraded;
  return {
    gained,
    lost,
    ...(assistantChanged
      ? {
          refreshNote:
            "Claude keeps its own copy of a connector's tool list. On the live URL the change shows after a refused call or a refresh of the connector; the preset URLs never need one.",
        }
      : {}),
  };
}

const SHOWCASE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

/** A showcase shot named in site.json, by capability id and index: the URL never carries a path. */
export function showcaseImage(
  pack: SitePack,
  capability: string,
  index: string,
): { type: string; body: Buffer } | undefined {
  if (!/^\d{1,3}$/.test(index)) return undefined;
  const item = pack.json.showcase?.[capability]?.[Number(index)];
  const type = item?.image ? SHOWCASE_TYPES[item.image.split(".").pop()?.toLowerCase() ?? ""] : undefined;
  if (!item?.image || !type) return undefined;
  try {
    return { type, body: readFileSync(resolvePath(pack.dir, item.image)) };
  } catch {
    return undefined;
  }
}

/** Showcase entries with image paths swapped for API URLs, so the console never sees file paths. */
export const showcaseJson = (v: { pack: SitePack }, api: string = API) =>
  Object.fromEntries(
    Object.entries(v.pack.json.showcase ?? {}).map(([cap, items]) => [
      cap,
      items.map(({ image, focus: _focus, ...item }, i) => ({
        ...item,
        ...(image && existsSync(resolvePath(v.pack.dir, image))
          ? { image: `${api}/sites/${v.pack.json.id}/showcase/${cap}/${i}` }
          : {}),
      })),
    ]),
  );

const siteJson = (v: SiteView, publicUrl: string, storeUrl: string) => {
  const id = v.pack.json.id;
  const base = `${publicUrl}/s/${id}`;
  return {
    id,
    name: v.pack.json.name,
    vertical: v.pack.json.vertical,
    summary: v.pack.json.summary ?? "",
    storeName: v.pack.catalog.store.name,
    items: v.pack.catalog.items.length,
    sample: {
      productId: v.pack.catalog.items[0]?.id ?? "",
      sku: v.pack.catalog.items[0]?.variants[0]?.sku ?? "",
    },
    isRoot: v.pack.json.id === "northfield",
    markets: v.pack.catalog.store.markets.map((m) => m.country),
    theme: v.pack.json.theme ?? {},
    scenes: v.pack.json.scenes ?? [],
    showcase: showcaseJson(v),
    urls: {
      // Other sites' stores come with DC4 under /s/<id>/.
      store: storeUrl && v.pack.json.id === "northfield" ? storeUrl : "",
      mcp: `${base}/mcp`,
      presets: Object.fromEntries(PRESETS.map((p) => [p.id, `${base}/p/${p.id}/mcp`])),
      capabilities: `${base}/capabilities.json`,
    },
    overrides: v.overrides,
    switches: v.switches,
    effective: v.effective,
  };
};

export const registryJson = () => ({
  levels: LEVEL_NAMES,
  presets: PRESETS.map(({ id, name, level, switches }) => ({ id, name, level, switches })),
  capabilities: CAPABILITIES.map(({ requiresData: _fns, ...c }) => c),
});

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new HttpError(413, "Request body too large.");
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "The body is not valid JSON.");
  }
}

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function parseSwitches(body: unknown): Switches {
  const raw = (body as { switches?: unknown })?.switches;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new HttpError(400, 'Send {"switches": {...}}.');
  const out: Switches = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!isCapabilityId(k)) throw new HttpError(400, `Unknown capability "${k}".`);
    if (typeof v !== "boolean") throw new HttpError(400, `Switch "${k}" must be true or false.`);
    out[k] = v;
  }
  return out;
}

export function createAdminHandler(opts: AdminOptions) {
  const { router } = opts;
  const publicUrl = (opts.publicUrl ?? "").replace(/\/$/, "");
  const storeUrl = (opts.storeUrl ?? opts.publicUrl ?? "").replace(/\/$/, "");

  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, {
      "content-type": "application/json",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    });
    res.end(JSON.stringify(body));
  };

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = new URL(req.url ?? "/", "http://admin.local");
    const path = url.pathname;
    try {
      if (!path.startsWith(`${API}/`) && path !== API) {
        if (opts.ui?.(req, res)) return;
        return send(res, 404, { error: "not_found" });
      }
      // Browsers send Origin on cross-site requests: only the console itself may call the API.
      const origin = req.headers.origin;
      const own = `http://${req.headers.host ?? ""}`;
      if (origin && origin !== own && !(opts.allowedOrigins ?? []).includes(origin)) {
        return send(res, 403, { error: "forbidden_origin" });
      }
      const write = req.method === "PUT" || req.method === "POST";
      if (write && !(req.headers["content-type"] ?? "").startsWith("application/json")) {
        return send(res, 415, { error: "Send application/json." });
      }

      const parts = path.slice(API.length + 1).split("/");
      if (req.method === "GET" && parts[0] === "registry" && parts.length === 1) return send(res, 200, registryJson());
      if (req.method === "GET" && parts[0] === "sites" && parts.length === 1) {
        return send(res, 200, {
          writable: router.state.writable,
          ...(opts.signedIn ? { signedIn: true } : {}),
          sites: router.sites().map((v) => siteJson(v, publicUrl, storeUrl)),
        });
      }
      if (req.method === "GET" && parts[0] === "changes" && parts.length === 1) {
        return send(res, 200, { changes: router.state.changes(url.searchParams.get("site") ?? undefined) });
      }
      if (parts[0] === "sites" && parts[1]) {
        const id = parts[1];
        const before = router.site(id);
        if (!before) return send(res, 404, { error: `No site "${id}".` });
        const action = parts.slice(2).join("/");
        if (req.method === "GET" && action === "") return send(res, 200, siteJson(before, publicUrl, storeUrl));
        if (req.method === "GET" && parts[2] === "showcase" && parts.length === 5) {
          const img = showcaseImage(before.pack, parts[3] ?? "", parts[4] ?? "");
          if (!img) return send(res, 404, { error: "No such image." });
          res.writeHead(200, {
            "content-type": img.type,
            "cache-control": "no-cache",
            "x-content-type-options": "nosniff",
          });
          res.end(img.body);
          return;
        }
        if (req.method === "GET" && action === "inspect") {
          const presetId = url.searchParams.get("preset") ?? undefined;
          const seen = await router.inspect(id, presetId);
          return seen ? send(res, 200, seen) : send(res, 404, { error: "No such preset." });
        }
        if (req.method === "POST" && action === "try") {
          const body = (await readBody(req)) as { tool?: unknown; arguments?: unknown };
          if (typeof body.tool !== "string" || body.tool.length > 64)
            throw new HttpError(400, 'Send {"tool": "...", "arguments": {...}}.');
          const result = await router.tryTool(id, body.tool, body.arguments ?? {});
          return send(res, 200, { result });
        }
        if (req.method === "POST" && action === "preview") {
          const after = router.preview(id, parseSwitches(await readBody(req)));
          return send(res, 200, { effective: after, summary: after && summarise(before.effective, after) });
        }
        if (write && (action === "switches" || action === "reset" || action.startsWith("preset/"))) {
          if (!router.state.writable) return send(res, 409, { error: "Switch state is read-only on this server." });
          if (req.method === "PUT" && action === "switches") {
            router.state.set(id, parseSwitches(await readBody(req)), "set", undefined, opts.via);
          } else if (req.method === "POST" && action === "reset") {
            router.state.reset(id, opts.via);
          } else if (req.method === "POST" && action.startsWith("preset/")) {
            const p = findPreset(action.slice("preset/".length));
            if (!p) return send(res, 404, { error: "No such preset." });
            router.state.set(id, p.switches, "preset", p.id, opts.via);
          } else return send(res, 405, { error: "method_not_allowed" });
          const after = router.site(id) as SiteView;
          return send(res, 200, {
            site: siteJson(after, publicUrl, storeUrl),
            summary: summarise(before.effective, after.effective),
          });
        }
      }
      return send(res, 404, { error: "not_found" });
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { error: e.message });
      return send(res, 500, { error: "Something went wrong." });
    }
  };
}

/** Listen on the admin port. Resolves with its origin. */
export function listenAdmin(handler: ReturnType<typeof createAdminHandler>, port: number, host: string) {
  return new Promise<{ origin: string; close: () => Promise<void> }>((resolveListen, reject) => {
    const http = createHttpServer((req, res) => void handler(req, res));
    http.once("error", reject);
    http.listen(port, host, () => {
      const { port: bound } = http.address() as AddressInfo;
      const shown = host.includes(":") ? `[${host}]` : host;
      resolveListen({
        origin: `http://${shown}:${bound}`,
        close: () =>
          new Promise<void>((done, fail) => {
            http.closeAllConnections();
            http.close((e) => (e ? fail(e) : done()));
          }),
      });
    });
  });
}
