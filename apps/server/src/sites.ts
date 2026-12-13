// Multi-site routing for the demo console (DC2, specs/demo-console/02-multi-site-engine.md).
//
//   /s/<id>/mcp, /s/<id>/api/basket, /s/<id>/healthz  -> that site's server, live switches
//   /s/<id>/p/<preset>/mcp                             -> that site's server with a fixed preset
//   /s/<id>/capabilities.json                          -> what is on, for the storefront (DC4)
//   anything else                                      -> the root server, unchanged (Northfield)
//
// Each site gets its own createServer() instances (so its own rate-limit buckets, basket signer and
// catalogue), built lazily: one for live full data, one for live degraded data, one per preset.
// The storefront under /s/<id>/ comes with DC4 (it needs a basePath build; see the DC0 notes).
import { createHmac } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  type CapabilityId,
  type Effective,
  preset as findPreset,
  PRESETS,
  resolve,
  type SitePack,
  type Switches,
} from "@agent-ready/capabilities";
import { degradeCatalog } from "@agent-ready/catalog-core";
import type { ConsoleState } from "./console-state.ts";
import { type AgentReadyServer, createServer, type ServerConfig } from "./server.ts";

export const SITE_PREFIX = "/s/";
const SITE_PATH = /^\/s\/([a-z][a-z0-9-]{1,30}[a-z0-9])(\/.*)?$/;
const PRESET_PATH = /^\/p\/(l[1-7])(\/mcp)$/;

/** Sign-in needs its own authorization server per origin path; for now it lives at the root URL only. */
export const SITE_UNAVAILABLE: Partial<Record<CapabilityId, string>> = {
  "sign-in": "Sign-in is served at the root URL only for now.",
};

export interface SiteRouterOptions {
  packs: SitePack[];
  state: ConsoleState;
  /** The existing root server: serves every path outside /s/. */
  root: AgentReadyServer;
  /** Settings shared by every site server (rate limits, proxy, logger, clock, ui). Catalogue, auth, site and basket are per site. */
  shared?: Omit<ServerConfig, "catalog" | "auth" | "accounts" | "authServer" | "site" | "basket" | "capabilities">;
  /** The root server's basket secret. The site served at the root (Northfield) uses it as is; others derive their own. */
  basketSecret: string;
  /** Id of the pack the root URL serves. Default "northfield". */
  rootSite?: string;
}

export interface SiteView {
  pack: SitePack;
  /** Operator overrides only. */
  overrides: Switches;
  /** Defaults from the pack, then overrides. */
  switches: Switches;
  effective: Effective;
}

export interface SiteRouter {
  handleHttp(req: IncomingMessage, res: ServerResponse): Promise<void>;
  sites(): SiteView[];
  site(id: string): SiteView | undefined;
  /** What a set of switches would give, without applying it. */
  preview(id: string, switches: Switches): Effective | undefined;
  readonly state: ConsoleState;
}

/** Per-site basket secret: a basket handle from one site is refused by another. */
export const siteBasketSecret = (base: string, site: string) =>
  createHmac("sha256", base).update(`site:${site}`).digest("base64url");

export function createSiteRouter(opts: SiteRouterOptions): SiteRouter {
  const rootSite = opts.rootSite ?? "northfield";
  const packs = new Map(opts.packs.map((p) => [p.json.id, p]));
  const servers = new Map<string, AgentReadyServer>();

  const switchesFor = (pack: SitePack): Switches => ({ ...pack.defaults, ...opts.state.get(pack.json.id) });
  const effectiveFor = (pack: SitePack, switches: Switches) => resolve(switches, pack.catalog, SITE_UNAVAILABLE);

  const serverFor = (pack: SitePack, key: string, degraded: boolean, eff: () => Effective) => {
    const k = `${pack.json.id}:${key}:${degraded ? "degraded" : "full"}`;
    let s = servers.get(k);
    if (!s) {
      s = createServer({
        ...opts.shared,
        catalog: degraded ? degradeCatalog(pack.catalog) : pack.catalog,
        basket: {
          secret: pack.json.id === rootSite ? opts.basketSecret : siteBasketSecret(opts.basketSecret, pack.json.id),
        },
        capabilities: eff,
      });
      servers.set(k, s);
    }
    return s;
  };

  const view = (pack: SitePack): SiteView => {
    const switches = switchesFor(pack);
    return { pack, overrides: opts.state.get(pack.json.id), switches, effective: effectiveFor(pack, switches) };
  };

  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
  };

  const handleHttp = async (req: IncomingMessage, res: ServerResponse) => {
    const url = req.url ?? "/";
    const q = url.indexOf("?");
    const path = q === -1 ? url : url.slice(0, q);
    const m = SITE_PATH.exec(path);
    if (!path.startsWith(SITE_PREFIX) || !m) return opts.root.handleHttp(req, res);

    const pack = packs.get(m[1] ?? "");
    if (!pack) return json(res, 404, { error: { code: "NOT_FOUND", message: `No site at ${path}.` } });
    const rest = m[2] ?? "/";

    if (rest === "/capabilities.json") {
      if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { error: "method_not_allowed" });
      const { effective } = view(pack);
      return json(res, 200, {
        site: pack.json.id,
        on: effective.on,
        degraded: effective.degraded,
        storeSurfaces: effective.storeSurfaces,
      });
    }

    let server: AgentReadyServer;
    let inner = rest;
    const pm = PRESET_PATH.exec(rest);
    if (pm) {
      const p = findPreset(pm[1] ?? "");
      if (!p) return json(res, 404, { error: { code: "NOT_FOUND", message: `No preset at ${path}.` } });
      const eff = effectiveFor(pack, p.switches);
      server = serverFor(pack, p.id, eff.degraded, () => eff);
      inner = pm[2] ?? "/mcp";
    } else {
      // Live switches: choose the full or degraded server by the current state, then let it read
      // the switches again on each MCP request.
      const degraded = view(pack).effective.degraded;
      server = serverFor(pack, "live", degraded, () => view(pack).effective);
    }
    req.url = inner + (q === -1 ? "" : url.slice(q));
    return server.handleHttp(req, res);
  };

  return {
    handleHttp,
    sites: () => [...packs.values()].map(view),
    site: (id) => {
      const p = packs.get(id);
      return p ? view(p) : undefined;
    },
    preview: (id, switches) => {
      const p = packs.get(id);
      return p ? effectiveFor(p, { ...switchesFor(p), ...switches }) : undefined;
    },
    state: opts.state,
  };
}

export { PRESETS };
