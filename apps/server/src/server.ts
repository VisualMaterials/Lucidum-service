import { randomUUID } from "node:crypto";
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { loadCatalog } from "@agent-ready/catalog-core";
import {
  type Catalog,
  loadToolDefinitions,
  parseToolError,
  TOOL_NAMES,
  type ToolErrorCode,
  type ToolName,
} from "@agent-ready/contracts";
import { listUiResources, readUiResource, UI_RESOURCES } from "@agent-ready/ui";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  CallToolRequestSchema,
  type CallToolResult,
  type ElicitRequestFormParams,
  type ElicitResult,
  ErrorCode,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema,
  ListToolsRequestSchema,
  McpError,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { type AuthConfig, authenticate } from "./auth.ts";
import { BasketTools } from "./basket.ts";
import { BasketSigner, ephemeralBasketSecret } from "./basket-token.ts";
import { errorResult, INTERNAL_MESSAGE, ToolFailure } from "./errors.ts";
import { GUIDE_TEMPLATES, guideDocs } from "./guides.ts";
import { type Logger, stdoutLogger } from "./logging.ts";
import { getPrompt, listPrompts } from "./prompts.ts";
import { DEFAULT_RATE_LIMIT, type RateLimitConfig, TokenBucketLimiter } from "./rate-limit.ts";
import { loadSite, SECURITY_HEADERS } from "./site.ts";
import { MEASUREMENTS, neededMeasurement, recommendSize } from "./sizing.ts";
import { getSkillResult, listSkillsResult, loadSkill, SKILL_NAMES, SKILLS_EXTENSION } from "./skills.ts";
import { CatalogTools, type Clock } from "./tools.ts";
import { createInputValidators } from "./validation.ts";

export const SERVER_NAME = "agent-ready-catalogue";
export const SERVER_VERSION = "0.1.0";
export const MCP_PATH = "/mcp";
export const HEALTH_PATH = "/healthz";
/** Read-only basket lookup for the storefront's checkout page (spec 04). */
export const BASKET_API_PATH = "/api/basket";

export interface ServerConfig {
  /** Catalogue to serve. Default: the Northfield fixture. */
  catalog?: Catalog;
  /** Default `{ mode: "none" }`. */
  auth?: AuthConfig;
  /** Token bucket per client. `false` turns rate limiting off. Default DEFAULT_RATE_LIMIT. */
  rateLimit?: Partial<RateLimitConfig> | false;
  /**
   * Key clients by the rightmost X-Forwarded-For address, the one appended by the single trusted
   * proxy in front of this server. Only enable behind such a proxy. Default false.
   */
  trustProxy?: boolean;
  /**
   * With trustProxy: read the client address from this request header instead of
   * X-Forwarded-For, for platforms whose proxy sets a dedicated header and whose
   * rightmost X-Forwarded-For entry is not the client (Fly.io: `fly-client-ip`).
   * The header must be one the proxy always overwrites. Ignored without trustProxy.
   */
  clientIpHeader?: string;
  /** Log sink. Default: JSON lines on stdout. */
  logger?: Logger;
  /**
   * MCP Apps UI resources (spec 04) served as `ui://` resources. `false` turns them off.
   * `imageDomains` defaults to the origins of the catalogue's image URLs; `distDir` to
   * packages/ui/dist (run `pnpm --filter @agent-ready/ui build` first).
   */
  ui?: { imageDomains?: string[]; distDir?: string } | false;
  /** Clock in ms, for tests. */
  now?: () => number;
  /**
   * Let recommend_size ask the shopper for one missing measurement through MCP form
   * elicitation, when the client declared it. Default true. Over this server's
   * stateless HTTP endpoint the client's capabilities are not known at tools/call
   * time, so there the tool always returns `needs` instead (see README).
   */
  elicitation?: boolean;
  /** How long recommend_size waits for an elicitation answer before returning `needs`. Default 120 s. */
  elicitationTimeoutMs?: number;
  /**
   * Clock for delivery dates (spec 02). Default: the system clock, or `now` if given.
   * A fixed clock (CLOCK_FIXED) also makes get_shipping_options honour `order_date`.
   */
  clock?: Clock;
  /**
   * The storefront's static export, served from this origin (spec 06). `root` is apps/storefront/out.
   * Storefront requests have their own token bucket (pages pull in many assets); `false` turns it off.
   */
  site?: { root: string; rateLimit?: Partial<RateLimitConfig> | false };
  /**
   * Basket handles (spec 04). `secret` signs them (HMAC-SHA256); without one the server makes a random
   * secret at startup, so baskets stop working when it restarts. `allowedOrigin` is the one other origin
   * whose pages may read GET /api/basket, for a storefront served apart from this server (the deployed
   * storefront is same-origin and needs none).
   */
  basket?: { secret?: string; allowedOrigin?: string };
}

/** Defaults for storefront requests: a page load fetches its HTML, scripts, fonts and images. */
export const SITE_RATE_LIMIT: RateLimitConfig = { capacity: 400, refillPerSecond: 20, maxClients: 10_000 };

export interface CallContext {
  /** Who the rate limiter counts this call against. Never logged. */
  clientKey?: string;
  /** Correlates tool log lines with their HTTP request line. */
  requestId?: string;
  /** Ask the user for input mid-call (form elicitation). Set only when the client supports it. */
  elicit?: (params: ElicitRequestFormParams) => Promise<ElicitResult>;
}

export interface AgentReadyServer {
  /** A fresh MCP server with the tools (catalogue, sizing, basket), prompts, resources and skill. Connect it to any transport, e.g. InMemoryTransport in tests. */
  createMcpServer(ctx?: CallContext): Server;
  /** Run one tool through the same validation, rate limiting and logging as MCP calls. */
  callTool(name: string, args: unknown, ctx?: CallContext): Promise<CallToolResult>;
  /** Node HTTP handler: Streamable HTTP MCP on /mcp, health on /healthz. */
  handleHttp(req: IncomingMessage, res: ServerResponse): Promise<void>;
  /** Listen on a port (0 picks a free one). Resolves with the MCP URL. */
  listen(port?: number, host?: string): Promise<{ url: string; close: () => Promise<void> }>;
}

const errorCodeOf = (r: CallToolResult): ToolErrorCode | "ok" =>
  r.isError ? (parseToolError(r)?.error.code ?? "INTERNAL") : "ok";

/** Distinct http(s) origins of the catalogue's image URLs, for the UI's CSP resourceDomains. */
export function imageOrigins(catalog: Catalog): string[] {
  const origins = new Set<string>();
  for (const item of catalog.items) {
    try {
      const u = new URL(item.image_url);
      if (u.protocol === "https:" || u.protocol === "http:") origins.add(u.origin);
    } catch {
      // Not an absolute URL: nothing to allow.
    }
  }
  return [...origins].sort();
}

export function createServer(config: ServerConfig = {}): AgentReadyServer {
  const catalog = config.catalog ?? loadCatalog();
  const auth: AuthConfig = config.auth ?? { mode: "none" };
  if (auth.mode === "oauth" && typeof auth.verifier?.verify !== "function") {
    throw new Error("auth mode 'oauth' needs a TokenVerifier; no OAuth provider ships with this server");
  }
  const log = config.logger ?? stdoutLogger;
  const now = config.now ?? Date.now;
  const limiter =
    config.rateLimit === false
      ? undefined
      : new TokenBucketLimiter({ ...DEFAULT_RATE_LIMIT, ...config.rateLimit }, now);

  const ui =
    config.ui === false
      ? undefined
      : { imageDomains: config.ui?.imageDomains ?? imageOrigins(catalog), distDir: config.ui?.distDir };

  const site = config.site ? loadSite(config.site.root) : undefined;
  const siteLimiter =
    config.site && config.site.rateLimit !== false
      ? new TokenBucketLimiter({ ...SITE_RATE_LIMIT, ...config.site.rateLimit }, now)
      : undefined;

  const definitions = loadToolDefinitions();
  const validate = createInputValidators(definitions);
  const tools = new CatalogTools(catalog, config.clock ?? { now, fixed: false });
  const baskets = new BasketTools(
    catalog,
    new BasketSigner(config.basket?.secret ?? ephemeralBasketSecret()),
    config.clock?.now ?? now,
  );
  const basketOrigin = config.basket?.allowedOrigin;
  const isToolName = (n: string): n is ToolName => (TOOL_NAMES as readonly string[]).includes(n);

  const guides = guideDocs(catalog);
  const skills = SKILL_NAMES.map((n) => loadSkill(n));
  const skillFiles = skills.flatMap((s) => s.files);

  /**
   * recommend_size, with one optional round of form elicitation: when nothing usable was
   * given and the client can show a form, ask for the single missing measurement, then
   * answer from it. Declined, cancelled, timed out or unsupported: return `needs`.
   */
  const runRecommendSize = async (
    args: Parameters<typeof recommendSize>[1],
    ctx: CallContext,
  ): Promise<ReturnType<typeof recommendSize>> => {
    const first = recommendSize(catalog, args);
    const key = first.needs[0];
    if (!key || !ctx.elicit || key !== neededMeasurement(catalog, args.product_id)) return first;
    const m = MEASUREMENTS[key];
    const item = catalog.items.find((i) => i.id === args.product_id);
    let answer: ElicitResult;
    try {
      answer = await ctx.elicit({
        mode: "form",
        message:
          `To size the ${item?.title ?? args.product_id}, what is your ${m?.label ?? key}${m?.unit ? ` in ${m.unit}` : ""}? ${m?.how ?? ""}`.trim(),
        requestedSchema: {
          type: "object",
          properties: {
            [key]: {
              type: "number",
              title: `${m?.label ?? key}${m?.unit ? ` (${m.unit})` : ""}`,
              description: m?.how ?? "",
              minimum: 0,
            },
          },
          required: [key],
        },
      });
    } catch {
      return first;
    }
    const value = answer.action === "accept" ? answer.content?.[key] : undefined;
    if (typeof value !== "number" || !(value > 0)) return first;
    return recommendSize(catalog, { ...args, measurements: { ...args.measurements, [key]: value } });
  };

  /** The structured result (sync, or async for recommend_size), plus an optional note sent as an extra text block. */
  const run = async (
    name: ToolName,
    args: unknown,
    ctx: CallContext,
  ): Promise<{ structured: unknown; note?: string | undefined }> => {
    validate(name, args);
    switch (name) {
      case "search_products": {
        const { output, note } = tools.searchProducts(args as Parameters<CatalogTools["searchProducts"]>[0]);
        return { structured: output, note };
      }
      case "get_product":
        return { structured: tools.getProduct(args as Parameters<CatalogTools["getProduct"]>[0]) };
      case "check_availability":
        return { structured: tools.checkAvailability(args as Parameters<CatalogTools["checkAvailability"]>[0]) };
      case "get_shipping_options":
        return { structured: tools.getShippingOptions(args as Parameters<CatalogTools["getShippingOptions"]>[0]) };
      case "recommend_size":
        return { structured: await runRecommendSize(args as Parameters<typeof recommendSize>[1], ctx) };
      case "create_basket":
        return { structured: baskets.createBasket(args as Parameters<BasketTools["createBasket"]>[0]) };
      case "add_to_basket":
        return { structured: baskets.addToBasket(args as Parameters<BasketTools["addToBasket"]>[0]) };
      case "update_basket_line":
        return { structured: baskets.updateBasketLine(args as Parameters<BasketTools["updateBasketLine"]>[0]) };
      case "get_basket":
        return { structured: baskets.getBasket(args as Parameters<BasketTools["getBasket"]>[0]) };
      case "start_checkout":
        return { structured: baskets.startCheckout(args as Parameters<BasketTools["startCheckout"]>[0]) };
    }
  };

  const callTool = async (name: string, args: unknown, ctx: CallContext = {}): Promise<CallToolResult> => {
    const started = now();
    let result: CallToolResult;
    try {
      if (!isToolName(name)) throw new ToolFailure("INVALID_INPUT", `Unknown tool "${name}".`);
      const take = limiter?.take(ctx.clientKey ?? "anonymous");
      if (take && !take.allowed) {
        throw new ToolFailure(
          "RATE_LIMITED",
          `Too many requests. Try again in ${take.retryAfterSeconds} second${take.retryAfterSeconds === 1 ? "" : "s"}.`,
          { retry_after_seconds: take.retryAfterSeconds },
        );
      }
      const answer = await run(name, args, ctx);
      const structured = answer.structured as Record<string, unknown>;
      result = {
        content: [
          { type: "text", text: JSON.stringify(structured) },
          ...(answer.note === undefined ? [] : [{ type: "text" as const, text: answer.note }]),
        ],
        structuredContent: structured,
      };
    } catch (err) {
      result =
        err instanceof ToolFailure
          ? errorResult(err.code, err.message, err.details)
          : errorResult("INTERNAL", INTERNAL_MESSAGE);
    }
    log({
      ts: new Date(now()).toISOString(),
      event: "tool_call",
      request_id: ctx.requestId ?? randomUUID(),
      tool: isToolName(name) ? name : "unknown",
      outcome: errorCodeOf(result),
      duration_ms: Math.max(0, now() - started),
      result_bytes: Buffer.byteLength(JSON.stringify(result)),
    });
    return result;
  };

  const createMcpServer = (ctx: CallContext = {}): Server => {
    const server = new Server(
      { name: SERVER_NAME, version: SERVER_VERSION, title: `${catalog.store.name} catalogue` },
      {
        capabilities: {
          tools: {},
          prompts: {},
          resources: {},
          extensions: { [SKILLS_EXTENSION]: {} },
        },
        instructions:
          `Catalogue and demo basket for ${catalog.store.name}. Search products, get details, check stock and ` +
          "price for a country, and list shipping options. Build a basket and get a link to the store's own " +
          "checkout page; no order is placed and no payment is taken. Prices are decimal strings; show them " +
          "as returned.",
      },
    );
    server.setRequestHandler(ListToolsRequestSchema, () => ({
      tools: definitions.map((d) => ({
        name: d.name,
        title: d.title,
        description: d.description,
        annotations: d.annotations,
        ...(d._meta ? { _meta: d._meta } : {}),
        inputSchema: d.inputSchema as { type: "object" },
        outputSchema: d.outputSchema as { type: "object" },
      })),
    }));
    server.setRequestHandler(CallToolRequestSchema, (req, extra) => {
      // Elicitation needs the client's capabilities from initialize on this same server
      // instance: true in-process and over stdio, never on the stateless HTTP endpoint.
      const canElicit = config.elicitation !== false && server.getClientCapabilities()?.elicitation?.form;
      const elicit = canElicit
        ? (params: ElicitRequestFormParams) =>
            server.elicitInput(params, {
              relatedRequestId: extra.requestId,
              timeout: config.elicitationTimeoutMs ?? 120_000,
            })
        : undefined;
      return callTool(req.params.name, req.params.arguments, { ...ctx, ...(elicit ? { elicit } : {}) });
    });

    server.setRequestHandler(ListPromptsRequestSchema, () => listPrompts());
    server.setRequestHandler(GetPromptRequestSchema, (req) => getPrompt(req.params.name, req.params.arguments));

    server.setRequestHandler(ListResourcesRequestSchema, () => ({
      resources: [
        ...(ui ? listUiResources({ imageDomains: ui.imageDomains }) : []),
        ...guides.map(({ uri, name, title, description, mimeType }) => ({ uri, name, title, description, mimeType })),
        ...skills.map((s) => ({
          uri: s.uri,
          name: `skill-${s.frontmatter.name}`,
          title: `Skill: ${s.frontmatter.name}`,
          description: s.frontmatter.description,
          mimeType: "text/markdown",
        })),
      ],
    }));
    server.setRequestHandler(ListResourceTemplatesRequestSchema, () => ({
      resourceTemplates: GUIDE_TEMPLATES.map((t) => ({ ...t })),
    }));
    server.setRequestHandler(ReadResourceRequestSchema, (req) => {
      const { uri } = req.params;
      const guide = guides.find((g) => g.uri === uri);
      if (guide) return { contents: [{ uri, mimeType: guide.mimeType, text: guide.render() }] };
      const file = skillFiles.find((f) => f.uri === uri);
      if (file) return { contents: [{ uri, mimeType: file.mimeType, text: file.bytes.toString("utf8") }] };
      if (!ui || !UI_RESOURCES.some((r) => r.uri === uri)) {
        throw new McpError(ErrorCode.InvalidParams, `Unknown resource ${uri}.`);
      }
      try {
        return readUiResource(uri, { imageDomains: ui.imageDomains }, ...(ui.distDir ? [ui.distDir] : []));
      } catch {
        // Only an unbuilt dist/ gets here. Say so without leaking paths.
        throw new McpError(ErrorCode.InternalError, "UI resource is not built on this server.");
      }
    });

    // Skills extension methods. The SDK has no schemas for them, so they go through
    // the fallback handler; anything else unknown is still "method not found".
    server.fallbackRequestHandler = async (request) => {
      if (request.method === "skills/list") return listSkillsResult(skills);
      if (request.method === "skills/get") {
        const uri = (request.params as { uri?: unknown } | undefined)?.uri;
        const found = typeof uri === "string" ? getSkillResult(skills, uri) : undefined;
        if (!found) throw new McpError(ErrorCode.InvalidParams, `Unknown skill ${String(uri)}.`);
        return found;
      }
      throw new McpError(ErrorCode.MethodNotFound, "Method not found");
    };
    return server;
  };

  const clientKeyFor = (req: IncomingMessage, subject: string | undefined): string => {
    if (subject) return `sub:${subject}`;
    if (config.trustProxy && config.clientIpHeader) {
      const v = req.headers[config.clientIpHeader.toLowerCase()];
      const ip = (Array.isArray(v) ? v[0] : v)?.trim();
      if (ip) return `ip:${ip}`;
    } else if (config.trustProxy) {
      // Use the rightmost entry: the one the trusted proxy appended. Entries to its left
      // come from the client and can be spoofed to dodge the rate limiter.
      const fwd = req.headers["x-forwarded-for"];
      const hops = (Array.isArray(fwd) ? fwd.join(",") : (fwd ?? ""))
        .split(",")
        .map((h) => h.trim())
        .filter(Boolean);
      const last = hops.at(-1);
      if (last) return `ip:${last}`;
    }
    return `ip:${req.socket.remoteAddress ?? "unknown"}`;
  };

  const sendJson = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
    res.writeHead(status, { "content-type": "application/json", ...headers });
    res.end(JSON.stringify(body));
  };

  /** Serves a storefront file. Returns the canonical path served, for the log. */
  const serveSite = (req: IncomingMessage, res: ServerResponse, path: string): string | undefined => {
    if (!site) return undefined;
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { allow: "GET, HEAD", "content-type": "text/plain; charset=utf-8" });
      res.end("Method not allowed.");
      return undefined;
    }
    const take = siteLimiter?.take(clientKeyFor(req, undefined));
    if (take && !take.allowed) {
      res.writeHead(429, {
        "retry-after": String(take.retryAfterSeconds),
        "content-type": "text/plain; charset=utf-8",
      });
      res.end("Too many requests. Try again shortly.");
      return undefined;
    }
    const hit = site.lookup(path);
    const entry = hit?.entry ?? site.notFound;
    if (!entry) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Not found.");
      return undefined;
    }
    res.writeHead(hit ? 200 : 404, {
      "content-type": entry.type,
      "content-length": String(entry.body.length),
      "cache-control": hit ? entry.cacheControl : "no-cache",
      ...(entry.csp ? { "content-security-policy": entry.csp } : {}),
    });
    res.end(req.method === "HEAD" ? undefined : entry.body);
    return hit?.path;
  };

  /**
   * GET /api/basket?basket=<basket_id>: the basket, rebuilt from the catalogue, for the checkout page.
   * Read-only, no cookies, never cached. Returns only the Basket object (the same as get_basket), or 400
   * for a bad or expired handle. The handle is never logged (the log has the path only).
   */
  const serveBasket = (req: IncomingMessage, res: ServerResponse) => {
    const origin = req.headers.origin;
    const cors: Record<string, string> =
      basketOrigin && origin === basketOrigin ? { "access-control-allow-origin": basketOrigin, vary: "Origin" } : {};
    const headers = { "cache-control": "no-store", ...cors };
    if (req.method !== "GET" && req.method !== "HEAD") {
      return sendJson(
        res,
        405,
        { error: { code: "INVALID_INPUT", message: "Method not allowed. Use GET." } },
        { allow: "GET, HEAD", ...headers },
      );
    }
    const take = limiter?.take(clientKeyFor(req, undefined));
    if (take && !take.allowed) {
      return sendJson(
        res,
        429,
        { error: { code: "RATE_LIMITED", message: "Too many requests. Try again shortly." } },
        { "retry-after": String(take.retryAfterSeconds), ...headers },
      );
    }
    const id = new URL(req.url ?? "/", "http://localhost").searchParams.get("basket") ?? "";
    try {
      if (id.length === 0) throw new ToolFailure("INVALID_INPUT", "Add ?basket=<basket_id> to the address.");
      const { basket } = baskets.getBasket({ basket_id: id });
      return sendJson(res, 200, { basket }, headers);
    } catch (err) {
      if (err instanceof ToolFailure) {
        return sendJson(res, 400, { error: { code: err.code, message: err.message } }, headers);
      }
      throw err;
    }
  };

  const handleHttp = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const started = now();
    const requestId = randomUUID();
    const path = (req.url ?? "/").split("?")[0] ?? "/";
    // Only known paths are logged verbatim; anything else could carry arbitrary text.
    let logPath = path === MCP_PATH || path === HEALTH_PATH || path === BASKET_API_PATH ? path : "other";
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    res.on("finish", () =>
      log({
        ts: new Date(now()).toISOString(),
        event: "http_request",
        request_id: requestId,
        method: req.method ?? "UNKNOWN",
        path: logPath,
        status: res.statusCode,
        duration_ms: Math.max(0, now() - started),
        auth_mode: auth.mode,
      }),
    );

    try {
      if (path === HEALTH_PATH && req.method === "GET") {
        return sendJson(res, 200, { status: "ok", name: SERVER_NAME, version: SERVER_VERSION, items: tools.itemCount });
      }
      if (path === BASKET_API_PATH) return serveBasket(req, res);
      if (path !== MCP_PATH && site) {
        const served = serveSite(req, res, path);
        if (served) logPath = served;
        return;
      }
      if (path !== MCP_PATH) {
        return sendJson(res, 404, {
          error: { code: "NOT_FOUND", message: `Nothing at ${path}. MCP is at ${MCP_PATH}.` },
        });
      }
      const authOutcome = await authenticate(auth, req);
      if (!authOutcome.ok) {
        return sendJson(
          res,
          401,
          { error: { code: "UNAUTHORIZED", message: "A valid bearer token is required." } },
          { "www-authenticate": authOutcome.wwwAuthenticate },
        );
      }
      if (req.method !== "POST") {
        // Stateless server: no standalone SSE stream (GET) and no sessions to delete (DELETE).
        return sendJson(
          res,
          405,
          {
            jsonrpc: "2.0",
            error: { code: -32000, message: "Method not allowed. Send JSON-RPC with POST." },
            id: null,
          },
          { allow: "POST" },
        );
      }
      // Stateless Streamable HTTP (no sessionIdGenerator): a fresh server and transport per request.
      const server = createMcpServer({ clientKey: clientKeyFor(req, authOutcome.subject), requestId });
      const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true });
      res.on("close", () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res);
    } catch {
      if (!res.headersSent) sendJson(res, 500, { error: { code: "INTERNAL", message: INTERNAL_MESSAGE } });
      else res.end();
    }
  };

  const listen = (port = 0, host = "127.0.0.1") =>
    new Promise<{ url: string; close: () => Promise<void> }>((resolve, reject) => {
      const http = createHttpServer((req, res) => void handleHttp(req, res));
      http.once("error", reject);
      http.listen(port, host, () => {
        const { port: bound } = http.address() as AddressInfo;
        const shownHost = host.includes(":") ? `[${host}]` : host;
        resolve({
          url: `http://${shownHost}:${bound}${MCP_PATH}`,
          close: () =>
            new Promise<void>((done, fail) => {
              http.closeAllConnections();
              http.close((e) => (e ? fail(e) : done()));
            }),
        });
      });
    });

  return { createMcpServer, callTool, handleHttp, listen };
}
