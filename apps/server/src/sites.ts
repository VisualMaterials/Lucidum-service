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
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { ConsoleState } from "./console-state.ts";
import { type AgentReadyServer, createServer, type ServerConfig } from "./server.ts";
import { loadSiteGuidance, type SiteGuidance } from "./site-guidance.ts";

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
  /** A site's own storefront export, served under /s/<id>/ (built with that basePath), by site id. */
  storefronts?: Record<string, string>;
}

export interface SiteView {
  pack: SitePack;
  /** Operator overrides only. */
  overrides: Switches;
  /** Defaults from the pack, then overrides. */
  switches: Switches;
  effective: Effective;
}

export interface Inspection {
  tools: { name: string; title?: string; description?: string; view?: string }[];
  prompts: { name: string; title?: string; description?: string }[];
  resources: { uri: string; name: string; title?: string }[];
  resourceTemplates: { uriTemplate: string; name: string; title?: string }[];
}

export interface SiteRouter {
  handleHttp(req: IncomingMessage, res: ServerResponse): Promise<void>;
  sites(): SiteView[];
  site(id: string): SiteView | undefined;
  /** What a set of switches would give, without applying it. */
  preview(id: string, switches: Switches): Effective | undefined;
  /** What an assistant connected to the site's live URL (or a preset URL) sees, read over MCP in process. */
  inspect(id: string, presetId?: string): Promise<Inspection | undefined>;
  /** Run one tool on the site's live server (or a preset's), through the same switches, validation and limits. */
  tryTool(
    id: string,
    name: string,
    args: unknown,
    presetId?: string,
    clientKey?: string,
  ): Promise<CallToolResult | undefined>;
  /** What a preset gives, optionally with some switches changed: never reads the live overrides (public showcase, DC7). */
  effectiveAt(id: string, presetId: string, switches?: Switches): Effective | undefined;
  readonly state: ConsoleState;
}

/** Per-site basket secret: a basket handle from one site is refused by another. */
export const siteBasketSecret = (base: string, site: string) =>
  createHmac("sha256", base).update(`site:${site}`).digest("base64url");

export function createSiteRouter(opts: SiteRouterOptions): SiteRouter {
  const rootSite = opts.rootSite ?? "northfield";
  const packs = new Map(opts.packs.map((p) => [p.json.id, p]));
  const servers = new Map<string, AgentReadyServer>();
  // Sites other than the root one serve their own prompts, guides and skills from the pack (never Northfield's).
  const guidance = new Map<string, SiteGuidance>();
  const guidanceFor = (pack: SitePack): SiteGuidance | undefined => {
    if (pack.json.id === rootSite) return undefined;
    let g = guidance.get(pack.json.id);
    if (!g) {
      g = loadSiteGuidance(pack.dir, pack.json.id);
      guidance.set(pack.json.id, g);
    }
    return g;
  };

  const switchesFor = (pack: SitePack): Switches => ({ ...pack.defaults, ...opts.state.get(pack.json.id) });
  const effectiveFor = (pack: SitePack, switches: Switches) => resolve(switches, pack.catalog, SITE_UNAVAILABLE);

  const serverFor = (pack: SitePack, key: string, degraded: boolean, eff: () => Effective) => {
    const k = `${pack.json.id}:${key}:${degraded ? "degraded" : "full"}`;
    let s = servers.get(k);
    if (!s) {
      const g = guidanceFor(pack);
      s = createServer({
        ...opts.shared,
        catalog: degraded ? degradeCatalog(pack.catalog) : pack.catalog,
        basket: {
          secret: pack.json.id === rootSite ? opts.basketSecret : siteBasketSecret(opts.basketSecret, pack.json.id),
        },
        capabilities: eff,
        ...(g ? { guidance: g } : {}),
        ...(opts.storefronts?.[pack.json.id] ? { site: { root: opts.storefronts[pack.json.id] as string } } : {}),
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

  const serverForView = (pack: SitePack, presetId?: string) => {
    const p = presetId ? findPreset(presetId) : undefined;
    if (presetId && !p) return undefined;
    if (p) {
      const eff = effectiveFor(pack, p.switches);
      return serverFor(pack, p.id, eff.degraded, () => eff);
    }
    return serverFor(pack, "live", view(pack).effective.degraded, () => view(pack).effective);
  };

  const inspect = async (id: string, presetId?: string): Promise<Inspection | undefined> => {
    const pack = packs.get(id);
    const server = pack && serverForView(pack, presetId);
    if (!server) return undefined;
    const mcp = server.createMcpServer({ clientKey: "console" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "demo-console", version: "0.1.0" });
    await Promise.all([mcp.connect(b), client.connect(a)]);
    try {
      const [tools, prompts, resources, templates] = await Promise.all([
        client.listTools(),
        client.listPrompts(),
        client.listResources(),
        client.listResourceTemplates(),
      ]);
      return {
        tools: tools.tools.map((t) => ({
          name: t.name,
          ...(t.title ? { title: t.title } : {}),
          ...(t.description ? { description: t.description } : {}),
          ...((t._meta as { ui?: { resourceUri?: string } } | undefined)?.ui?.resourceUri
            ? { view: (t._meta as { ui: { resourceUri: string } }).ui.resourceUri }
            : {}),
        })),
        prompts: prompts.prompts.map(({ name, title, description }) => ({
          name,
          ...(title ? { title } : {}),
          ...(description ? { description } : {}),
        })),
        resources: resources.resources.map(({ uri, name, title }) => ({ uri, name, ...(title ? { title } : {}) })),
        resourceTemplates: templates.resourceTemplates.map(({ uriTemplate, name, title }) => ({
          uriTemplate,
          name,
          ...(title ? { title } : {}),
        })),
      };
    } finally {
      await client.close();
      await mcp.close();
    }
  };

  const tryTool = async (id: string, name: string, args: unknown, presetId?: string, clientKey = "console") => {
    const pack = packs.get(id);
    const server = pack && serverForView(pack, presetId);
    return server?.callTool(name, args, { clientKey });
  };

  const effectiveAt = (id: string, presetId: string, switches: Switches = {}) => {
    const pack = packs.get(id);
    const p = findPreset(presetId);
    return pack && p ? effectiveFor(pack, { ...p.switches, ...switches }) : undefined;
  };

  return {
    handleHttp,
    inspect,
    tryTool,
    effectiveAt,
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
