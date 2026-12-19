import { randomUUID } from "node:crypto";
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { capabilityFor, type Effective, servesName, servesResource } from "@agent-ready/capabilities";
import { loadCatalog, loadDemoAccounts } from "@agent-ready/catalog-core";
import {
  type Catalog,
  type DemoAccounts,
  isAccountTool,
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
import { AccountTools } from "./account-tools.ts";
import {
  type AuthConfig,
  authenticate,
  bearerChallenge,
  calledTools,
  challengeStyle,
  protectedResourceMetadata,
  resourceMetadataUrl,
} from "./auth.ts";
import { BasketTools } from "./basket.ts";
import { BasketSigner, ephemeralBasketSecret } from "./basket-token.ts";
import { errorResult, INTERNAL_MESSAGE, ToolFailure } from "./errors.ts";
import { GUIDE_TEMPLATES, guideDocs } from "./guides.ts";
import { type Logger, stdoutLogger } from "./logging.ts";
import { getPrompt, listPrompts, PROMPTS } from "./prompts.ts";
import { DEFAULT_RATE_LIMIT, type RateLimitConfig, TokenBucketLimiter } from "./rate-limit.ts";
import { encodeFor, loadSite, SECURITY_HEADERS } from "./site.ts";
import type { SiteGuidance } from "./site-guidance.ts";
import { MEASUREMENTS, neededMeasurement, recommendSize } from "./sizing.ts";
import { getSkillResult, listSkillsResult, loadSkill, SKILL_NAMES, SKILLS_EXTENSION } from "./skills.ts";
import { CatalogTools, type Clock } from "./tools.ts";
import { createInputValidators } from "./validation.ts";

export const SERVER_NAME = "agent-ready-catalogue";
export const SERVER_VERSION = "0.1.0";
export const MCP_PATH = "/mcp";
export const HEALTH_PATH = "/healthz";
/** Protected resource metadata (RFC 9728), served with auth `mixed`. */
export const PRM_PATH = "/.well-known/oauth-protected-resource";
/** JSON-RPC bodies are small; the MCP SDK's own limit is 4 MB. */
const MAX_BODY_BYTES = 1_000_000;
/** Discovery documents are public; browser-based clients such as MCP Inspector read them cross-origin. */
const CORS_HEADERS = { "access-control-allow-origin": "*" } as const;

type BodyResult = { ok: true; value: unknown } | { ok: false; status: 400 | 413; message: string };

async function readJsonBody(req: IncomingMessage, limit: number): Promise<BodyResult> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) return { ok: false, status: 413, message: "Request body too large." };
    chunks.push(chunk as Buffer);
  }
  try {
    return { ok: true, value: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
  } catch {
    return { ok: false, status: 400, message: "Parse error: the body is not valid JSON." };
  }
}
/** The storefront's basket API: GET reads a basket (checkout page, spec 04); POST changes one (Add to bag). */
export const BASKET_API_PATH = "/api/basket";

export interface ServerConfig {
  /** Catalogue to serve. Default: the Northfield fixture. */
  catalog?: Catalog;
  /** Default `{ mode: "none" }`. `mixed` serves the account tools (spec 05). */
  auth?: AuthConfig;
  /** Fictional shoppers for the account tools. Default: the Northfield demo accounts. Only used with auth `mixed`. */
  accounts?: DemoAccounts;
  /**
   * An authorization server served from this origin (spec 05's demo sign-in, apps/auth). Requests
   * whose path it claims are handed to it before anything else. `logPath` maps a path to the
   * value logged for it, so per-request ids in paths never reach the log.
   */
  authServer?: {
    handles(path: string): boolean;
    handle(req: IncomingMessage, res: ServerResponse): Promise<void>;
    logPath(path: string): string;
  };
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
  /**
   * Demo console (DC2): the site's live capability switches, read on every request. Tools, prompts,
   * resources and skills of switched-off capabilities are not listed, and a call to a switched-off tool
   * gets a plain NOT_FOUND error naming the capability. Absent: everything this server has is served.
   */
  capabilities?: () => Effective;
  /**
   * Demo console sites other than Northfield: prompts, guides and skills from the site pack
   * (site-guidance.ts). Absent: Northfield's, from code, exactly as before.
   */
  guidance?: SiteGuidance;
}

/** Sign-in requests per client address: a sign-in takes about six; untuned demo values. */
export const AUTH_RATE_LIMIT: RateLimitConfig = { capacity: 60, refillPerSecond: 0.5, maxClients: 10_000 };

/** Defaults for storefront requests: a page load fetches its HTML, scripts, fonts and images. */
export const SITE_RATE_LIMIT: RateLimitConfig = { capacity: 400, refillPerSecond: 20, maxClients: 10_000 };

export interface CallContext {
  /** Who the rate limiter counts this call against. Never logged. */
  clientKey?: string;
  /** Correlates tool log lines with their HTTP request line. */
  requestId?: string;
  /** Verified token subject: the demo account id. Account tools need it. Never logged. */
  subject?: string;
  /** Ask the user for input mid-call (form elicitation). Set only when the client supports it. */
  elicit?: (params: ElicitRequestFormParams) => Promise<ElicitResult>;
}

export interface AgentReadyServer {
  /**
   * A fresh MCP server with the tools (catalogue, sizing, basket, and account with auth `mixed`),
   * prompts, resources and skill. Connect it to any transport, e.g. InMemoryTransport in tests.
   */
  createMcpServer(ctx?: CallContext): Server;
  /**
   * Run one tool through the same validation, rate limiting and logging as MCP calls.
   * Account tools need `ctx.subject`; without it they return an AUTH_REQUIRED error.
   */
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
  if ((auth.mode === "oauth" || auth.mode === "mixed") && typeof auth.verifier?.verify !== "function") {
    throw new Error(`auth mode '${auth.mode}' needs a TokenVerifier`);
  }
  const accountsEnabled = auth.mode === "mixed";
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
  // Sign-in requests get their own bucket per address: registration and token calls are cheap to
  // send and the demo authorization server keeps its state in a bounded in-memory store.
  const authLimiter =
    config.authServer && config.rateLimit !== false ? new TokenBucketLimiter(AUTH_RATE_LIMIT, now) : undefined;
  const siteLimiter =
    config.site && config.site.rateLimit !== false
      ? new TokenBucketLimiter({ ...SITE_RATE_LIMIT, ...config.site.rateLimit }, now)
      : undefined;

  // Account tools are only listed and served when sign-in is configured.
  const definitions = loadToolDefinitions().filter((d) => accountsEnabled || !isAccountTool(d.name));
  const validate = createInputValidators(definitions);
  const clock = config.clock ?? { now, fixed: false };
  const tools = new CatalogTools(catalog, clock);
  // request_exchange asks spec 03's recommend_size which size to suggest for a fit exchange.
  const adviseSize = (productId: string, usualUkSize: string) =>
    recommendSize(catalog, { product_id: productId, usual_uk_size: usualUkSize }).recommended;
  const account = accountsEnabled
    ? new AccountTools(config.accounts ?? loadDemoAccounts(), catalog, adviseSize)
    : undefined;
  const served = new Set<string>(definitions.map((d) => d.name));
  const isToolName = (n: string): n is ToolName => (TOOL_NAMES as readonly string[]).includes(n) && served.has(n);

  /** The `WWW-Authenticate` value a signed-out account tool call carries in its result (ChatGPT's form). */
  const signInChallenge = auth.mode === "mixed" ? bearerChallenge(auth.resource, false) : undefined;
  /** Per-tool auth policy for ChatGPT (`securitySchemes`), in both places OpenAI's docs show it. */
  const securitySchemes = (name: string) =>
    auth.mode !== "mixed"
      ? undefined
      : isAccountTool(name)
        ? [{ type: "oauth2", scopes: [auth.resource.scope] }]
        : [{ type: "noauth" }];
  const baskets = new BasketTools(
    catalog,
    new BasketSigner(config.basket?.secret ?? ephemeralBasketSecret()),
    config.clock?.now ?? now,
  );
  const basketOrigin = config.basket?.allowedOrigin;

  const g = config.guidance;
  const prompts = g ? g.prompts : PROMPTS;
  const guides = g ? g.guides.map((d) => ({ ...d, render: () => d.text })) : guideDocs(catalog);
  const guideTemplates = g ? [] : GUIDE_TEMPLATES;
  const skills = g ? g.skills : SKILL_NAMES.map((n) => loadSkill(n));
  const skillFiles = skills.flatMap((s) => s.files);

  // Demo console switches (DC2). Read per request so a change applies on the next call.
  const live = () => config.capabilities?.();
  const toolOn = (name: string) => live()?.tools.includes(name) ?? true;
  const promptOn = (name: string) => {
    const e = live();
    return e ? servesName(e.prompts, name) : true;
  };
  const resourceOn = (uri: string) => {
    const e = live();
    return e ? servesResource(e, uri) : true;
  };
  const liveSkills = () => {
    const e = live();
    return e ? skills.filter((sk) => servesName(e.skills, sk.frontmatter.name ?? "")) : skills;
  };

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
    if (isAccountTool(name)) {
      if (!account) throw new ToolFailure("INVALID_INPUT", `Unknown tool "${name}".`);
      if (!ctx.subject) throw new ToolFailure("AUTH_REQUIRED", "Sign in to your Northfield demo account to use this.");
    }
    const subject = ctx.subject ?? "";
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
      case "get_my_orders":
        return { structured: account?.getMyOrders(subject, args as Parameters<AccountTools["getMyOrders"]>[1]) };
      case "get_my_sizes":
        return { structured: account?.getMySizes(subject) };
      case "request_exchange":
        return {
          structured: account?.requestExchange(
            subject,
            args as Parameters<AccountTools["requestExchange"]>[1],
            clock.now(),
          ),
        };
    }
  };

  const callTool = async (name: string, args: unknown, ctx: CallContext = {}): Promise<CallToolResult> => {
    const started = now();
    let result: CallToolResult;
    try {
      if (!isToolName(name)) throw new ToolFailure("INVALID_INPUT", `Unknown tool "${name}".`);
      if (!toolOn(name)) {
        const cap = capabilityFor(name);
        throw new ToolFailure(
          "NOT_FOUND",
          `${cap ? `${cap.name} is` : "This tool is"} switched off on this store for the demo, so ${name} isn't available right now.`,
        );
      }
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
      // ChatGPT shows its sign-in UI for a tool error that carries this challenge.
      if (err instanceof ToolFailure && err.code === "AUTH_REQUIRED" && signInChallenge) {
        result._meta = { "mcp/www_authenticate": [signInChallenge] };
      }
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
          "as returned." +
          (accountsEnabled
            ? " Signed-in shoppers (fictional demo accounts) can also see their orders and saved sizes and request a" +
              " simulated exchange; those tools ask the shopper to sign in when needed."
            : ""),
      },
    );
    server.setRequestHandler(ListToolsRequestSchema, () => ({
      tools: definitions
        .filter((d) => toolOn(d.name))
        .map((d) => ({
          name: d.name,
          title: d.title,
          description: d.description,
          annotations: d.annotations,
          ...(d._meta || securitySchemes(d.name)
            ? {
                _meta: { ...d._meta, ...(securitySchemes(d.name) ? { securitySchemes: securitySchemes(d.name) } : {}) },
              }
            : {}),
          ...(securitySchemes(d.name) ? { securitySchemes: securitySchemes(d.name) } : {}),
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

    server.setRequestHandler(ListPromptsRequestSchema, () => {
      const all = listPrompts(prompts);
      return { ...all, prompts: all.prompts.filter((p) => promptOn(p.name)) };
    });
    server.setRequestHandler(GetPromptRequestSchema, (req) => {
      if (!promptOn(req.params.name)) throw new McpError(ErrorCode.InvalidParams, `Unknown prompt ${req.params.name}.`);
      return getPrompt(req.params.name, req.params.arguments, prompts);
    });

    server.setRequestHandler(ListResourcesRequestSchema, () => ({
      resources: [
        ...(ui ? listUiResources({ imageDomains: ui.imageDomains }) : []),
        ...guides.map(({ uri, name, title, description, mimeType }) => ({ uri, name, title, description, mimeType })),
        ...liveSkills().map((s) => ({
          uri: s.uri,
          name: `skill-${s.frontmatter.name}`,
          title: `Skill: ${s.frontmatter.name}`,
          description: s.frontmatter.description,
          mimeType: "text/markdown",
        })),
      ].filter((r) => resourceOn(r.uri)),
    }));
    server.setRequestHandler(ListResourceTemplatesRequestSchema, () => ({
      resourceTemplates: guideTemplates.filter((t) => resourceOn(t.uriTemplate)).map((t) => ({ ...t })),
    }));
    server.setRequestHandler(ReadResourceRequestSchema, (req) => {
      const { uri } = req.params;
      if (!resourceOn(uri)) throw new McpError(ErrorCode.InvalidParams, `Unknown resource ${uri}.`);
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
      if (request.method === "skills/list") return listSkillsResult(liveSkills());
      if (request.method === "skills/get") {
        const uri = (request.params as { uri?: unknown } | undefined)?.uri;
        const found = typeof uri === "string" ? getSkillResult(liveSkills(), uri) : undefined;
        if (!found) throw new McpError(ErrorCode.InvalidParams, `Unknown skill ${String(uri)}.`);
        return found;
      }
      throw new McpError(ErrorCode.MethodNotFound, "Method not found");
    };
    return server;
  };

  const prmPaths =
    auth.mode === "mixed"
      ? new Set([PRM_PATH, new URL(resourceMetadataUrl(auth.resource.resource)).pathname])
      : new Set();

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
    const { body, encoding } = encodeFor(entry, req.headers["accept-encoding"]);
    res.writeHead(hit ? 200 : 404, {
      "content-type": entry.type,
      "content-length": String(body.length),
      "cache-control": hit ? entry.cacheControl : "no-cache",
      ...(encoding ? { "content-encoding": encoding } : {}),
      // Every text file may be sent compressed or not, so caches must key on the header.
      ...(entry.type.startsWith("image/") || entry.type.startsWith("font/") ? {} : { vary: "accept-encoding" }),
      ...(entry.csp ? { "content-security-policy": entry.csp } : {}),
    });
    res.end(req.method === "HEAD" ? undefined : body);
    return hit?.path;
  };

  /**
   * /api/basket, for the storefront. No cookies, never cached, and the handle is never logged (the log has
   * the path only). Baskets are the same signed handles the MCP basket tools use, so a basket started on
   * the site can be finished in an assistant and the reverse.
   * - GET ?basket=<basket_id>: the basket, rebuilt from the catalogue (the same as get_basket).
   * - POST {"action":"create","ship_to_country"} | {"action":"add","basket_id","sku","quantity"?} |
   *   {"action":"update","basket_id","sku","quantity"}: create_basket, add_to_basket or update_basket_line,
   *   with the same input validation as the tools. The site's "Add to bag" (storefront-finish §9, Q2).
   * Either returns only {basket}, or 400 with the tool's error code.
   */
  const BASKET_ACTIONS = { create: "create_basket", add: "add_to_basket", update: "update_basket_line" } as const;
  /** A basket call is a few short fields; anything bigger is not from the site. */
  const MAX_BASKET_BODY_BYTES = 4096;
  const serveBasket = async (req: IncomingMessage, res: ServerResponse) => {
    const origin = req.headers.origin;
    const cors: Record<string, string> =
      basketOrigin && origin === basketOrigin ? { "access-control-allow-origin": basketOrigin, vary: "Origin" } : {};
    const headers = { "cache-control": "no-store", ...cors };
    if (req.method === "OPTIONS" && cors["access-control-allow-origin"]) {
      res.writeHead(204, {
        ...headers,
        "access-control-allow-methods": "GET, POST",
        "access-control-allow-headers": "content-type",
        "access-control-max-age": "600",
      });
      return void res.end();
    }
    if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "POST") {
      return sendJson(
        res,
        405,
        { error: { code: "INVALID_INPUT", message: "Method not allowed. Use GET or POST." } },
        { allow: "GET, HEAD, POST", ...headers },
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
    try {
      if (req.method === "POST") {
        if (!(req.headers["content-type"] ?? "").startsWith("application/json")) {
          throw new ToolFailure("INVALID_INPUT", "Send the request as application/json.");
        }
        const body = await readJsonBody(req, MAX_BASKET_BODY_BYTES);
        if (!body.ok) {
          return sendJson(res, body.status, { error: { code: "INVALID_INPUT", message: body.message } }, headers);
        }
        const { action, ...args } = (body.value ?? {}) as { action?: unknown };
        const tool = typeof action === "string" ? BASKET_ACTIONS[action as keyof typeof BASKET_ACTIONS] : undefined;
        if (!tool) throw new ToolFailure("INVALID_INPUT", 'action must be "create", "add" or "update".');
        validate(tool, args);
        const out =
          tool === "create_basket"
            ? baskets.createBasket(args as Parameters<BasketTools["createBasket"]>[0])
            : tool === "add_to_basket"
              ? baskets.addToBasket(args as Parameters<BasketTools["addToBasket"]>[0])
              : baskets.updateBasketLine(args as Parameters<BasketTools["updateBasketLine"]>[0]);
        return sendJson(res, 200, { basket: out.basket }, headers);
      }
      const id = new URL(req.url ?? "/", "http://localhost").searchParams.get("basket") ?? "";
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
      if (config.authServer?.handles(path)) {
        logPath = config.authServer.logPath(path);
        const take = authLimiter?.take(clientKeyFor(req, undefined));
        if (take && !take.allowed) {
          return sendJson(
            res,
            429,
            { error: "temporarily_unavailable", error_description: "Too many requests. Try again shortly." },
            { "retry-after": String(take.retryAfterSeconds) },
          );
        }
        return await config.authServer.handle(req, res);
      }
      if (auth.mode === "mixed" && prmPaths.has(path)) {
        logPath = PRM_PATH;
        if (req.method === "OPTIONS") {
          res.writeHead(204, { ...CORS_HEADERS, "access-control-allow-headers": "mcp-protocol-version" });
          return void res.end();
        }
        if (req.method !== "GET" && req.method !== "HEAD") {
          return sendJson(res, 405, { error: "method_not_allowed" }, { allow: "GET, HEAD" });
        }
        return sendJson(res, 200, protectedResourceMetadata(auth.resource), {
          ...CORS_HEADERS,
          "cache-control": "public, max-age=300",
        });
      }
      if (path === BASKET_API_PATH) return await serveBasket(req, res);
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
      // Lazy sign-in (spec 05): read the JSON-RPC body here, because a signed-out call to an
      // account tool must fail at the HTTP level (401) before the MCP SDK wraps it in a 200.
      let parsedBody: unknown;
      if (auth.mode === "mixed" && req.method === "POST") {
        const body = await readJsonBody(req, MAX_BODY_BYTES);
        if (!body.ok) {
          return sendJson(res, body.status, {
            jsonrpc: "2.0",
            error: { code: body.status === 413 ? -32600 : -32700, message: body.message },
            id: null,
          });
        }
        parsedBody = body.value;
        const needsSignIn =
          !authOutcome.subject &&
          challengeStyle(auth, req) === "http" &&
          calledTools(parsedBody).some((n) => isAccountTool(n) && served.has(n));
        if (needsSignIn) {
          return sendJson(
            res,
            401,
            { error: "invalid_token", error_description: "Sign in to use this tool" },
            { "www-authenticate": bearerChallenge(auth.resource, false) },
          );
        }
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
      const server = createMcpServer({
        clientKey: clientKeyFor(req, authOutcome.subject),
        requestId,
        ...(authOutcome.subject ? { subject: authOutcome.subject } : {}),
      });
      const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true });
      res.on("close", () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, parsedBody);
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
