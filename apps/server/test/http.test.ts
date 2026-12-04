import { SAMPLE_FEEDS } from "@agent-ready/catalog-core";
import { ACCOUNT_TOOL_NAMES, TOOL_NAMES } from "@agent-ready/contracts";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it } from "vitest";
import {
  configFromEnv,
  createServer,
  LOG_FIELDS,
  type LogEntry,
  type ServerConfig,
  serverConfig,
  TokenBucketLimiter,
} from "../src/index.ts";
import { checkResult, errorOf } from "./helpers.ts";

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (closers.length) await closers.pop()?.();
});

async function start(config: ServerConfig = {}) {
  const logs: LogEntry[] = [];
  const { url, close } = await createServer({ ...config, logger: (e) => logs.push(e) }).listen(0);
  closers.push(close);
  return { url, logs, base: url.replace(/\/mcp$/, "") };
}

async function mcpClient(url: string, headers: Record<string, string> = {}) {
  const client = new Client({ name: "http-test", version: "0.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } }));
  closers.push(() => client.close());
  return client;
}

const rawCall = (client: Client, name: string, args: Record<string, unknown>) =>
  client.request({ method: "tools/call", params: { name, arguments: args } }, CallToolResultSchema);

describe("HTTP", () => {
  it("serves /healthz", async () => {
    const { base } = await start();
    const res = await fetch(`${base}/healthz`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", name: "agent-ready-catalogue", version: "0.1.0", items: 20 });
  });

  it("speaks Streamable HTTP MCP on /mcp: lists every tool and calls each read-only catalogue tool", async () => {
    const { url } = await start();
    const client = await mcpClient(url);
    const { tools } = await client.listTools();
    expect(tools.map((t) => [t.name, t.title, t.annotations?.readOnlyHint])).toEqual([
      ["search_products", "Search products", true],
      ["get_product", "Get product details", true],
      ["check_availability", "Check availability", true],
      ["get_shipping_options", "Get shipping options", true],
      ["recommend_size", "Recommend a size", true],
      ["create_basket", "Create a basket", false],
      ["add_to_basket", "Add to basket", false],
      ["update_basket_line", "Change or remove a basket line", false],
      ["get_basket", "Get basket", true],
      ["start_checkout", "Start checkout", false],
    ]);
    const calls = [
      ["search_products", { query: "tent" }],
      ["get_product", { id: "nf-010" }],
      ["check_availability", { sku: "NF-010-STD", quantity: 1, ship_to_country: "GB" }],
      ["get_shipping_options", { sku: "NF-010-STD", ship_to_country: "GB" }],
      ["recommend_size", { product_id: "nf-005", usual_uk_size: "8" }],
    ] as const;
    for (const [name, args] of calls) {
      const result = await client.callTool({ name, arguments: args });
      expect(result.isError).toBeFalsy();
      checkResult(name, result as never);
    }
  });

  it("returns 404 for unknown paths and 405 for GET /mcp", async () => {
    const { base } = await start();
    expect((await fetch(`${base}/nope`)).status).toBe(404);
    const get = await fetch(`${base}/mcp`);
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST");
  });
});

describe("rate limiting", () => {
  it("token bucket allows a burst, then refuses until it refills", () => {
    let t = 0;
    const limiter = new TokenBucketLimiter({ capacity: 2, refillPerSecond: 0.5, maxClients: 10 }, () => t);
    expect(limiter.take("a")).toEqual({ allowed: true });
    expect(limiter.take("a")).toEqual({ allowed: true });
    expect(limiter.take("a")).toEqual({ allowed: false, retryAfterSeconds: 2 });
    expect(limiter.take("b")).toEqual({ allowed: true }); // per client
    t = 2000;
    expect(limiter.take("a")).toEqual({ allowed: true });
  });

  it("evicts the least recently seen client beyond maxClients", () => {
    const limiter = new TokenBucketLimiter({ capacity: 1, refillPerSecond: 0.001, maxClients: 2 }, () => 0);
    limiter.take("a");
    limiter.take("b");
    limiter.take("c"); // evicts "a"
    expect(limiter.take("a")).toEqual({ allowed: true });
  });

  it("returns a clear RATE_LIMITED tool error over HTTP after the limit", async () => {
    const { url, logs } = await start({ rateLimit: { capacity: 3, refillPerSecond: 0.1 } });
    const client = await mcpClient(url);
    for (let i = 0; i < 3; i++) expect((await rawCall(client, "get_product", { id: "nf-001" })).isError).toBeFalsy();
    const limited = await rawCall(client, "get_product", { id: "nf-001" });
    checkResult("get_product", limited);
    expect(limited.isError).toBe(true);
    expect(errorOf(limited)).toEqual({
      code: "RATE_LIMITED",
      message: "Too many requests. Try again in 10 seconds.",
      details: { retry_after_seconds: 10 },
    });
    expect(logs.filter((l) => l.event === "tool_call").map((l) => "outcome" in l && l.outcome)).toEqual([
      "ok",
      "ok",
      "ok",
      "RATE_LIMITED",
    ]);
  });
});

describe("TRUST_PROXY client key", () => {
  it("keys on the rightmost X-Forwarded-For entry, so spoofed left-hand entries share one bucket", async () => {
    const { base } = await start({ trustProxy: true, rateLimit: { capacity: 2, refillPerSecond: 0.01 } });
    const call = (xff: string) =>
      fetch(`${base}/mcp`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "x-forwarded-for": xff,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "get_product", arguments: { id: "nf-001" } },
        }),
      }).then(async (r) => (await r.json()) as { result: { isError?: boolean; structuredContent?: unknown } });
    const outcomes = [];
    for (let i = 1; i <= 5; i++) {
      const r = await call(`198.51.100.${i}, 203.0.113.9`);
      outcomes.push(r.result.isError ? errorOf(r.result as never).code : "ok");
    }
    expect(outcomes).toEqual(["ok", "ok", "RATE_LIMITED", "RATE_LIMITED", "RATE_LIMITED"]);
    // A different proxy-appended address is a different client.
    const other = await call("198.51.100.1, 203.0.113.10");
    expect(other.result.isError).toBeFalsy();
  });

  it("with clientIpHeader, keys on that header and ignores X-Forwarded-For (Fly.io)", async () => {
    const { base } = await start({
      trustProxy: true,
      clientIpHeader: "Fly-Client-IP",
      rateLimit: { capacity: 2, refillPerSecond: 0.01 },
    });
    const call = (clientIp: string, xff: string) =>
      fetch(`${base}/mcp`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "fly-client-ip": clientIp,
          "x-forwarded-for": xff,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "get_product", arguments: { id: "nf-001" } },
        }),
      }).then(async (r) => (await r.json()) as { result: { isError?: boolean } });
    const code = async (ip: string, xff: string) => {
      const r = await call(ip, xff);
      return r.result.isError ? errorOf(r.result as never).code : "ok";
    };
    // On Fly the rightmost X-Forwarded-For entry is the app's own IP, the same for every caller.
    // Keyed on it, two clients would share a bucket; keyed on Fly-Client-IP they don't.
    const appIp = "203.0.113.50";
    expect(await code("198.51.100.1", `198.51.100.1, ${appIp}`)).toBe("ok");
    expect(await code("198.51.100.1", `198.51.100.1, ${appIp}`)).toBe("ok");
    expect(await code("198.51.100.1", `198.51.100.1, ${appIp}`)).toBe("RATE_LIMITED");
    expect(await code("198.51.100.2", `198.51.100.2, ${appIp}`)).toBe("ok");
    // Spoofing X-Forwarded-For doesn't change the key.
    expect(await code("198.51.100.1", `10.9.9.9, ${appIp}`)).toBe("RATE_LIMITED");
  });
});

describe("auth mode switch", () => {
  const verifier = { verify: async (token: string) => (token === "good" ? { subject: "user-1" } : null) };

  it("defaults to none: no Authorization header needed", async () => {
    const { url } = await start();
    await expect(mcpClient(url)).resolves.toBeDefined();
  });

  it("oauth stub: 401 with a Bearer challenge without a valid token, 200 with one", async () => {
    const { url, logs } = await start({
      auth: {
        mode: "oauth",
        verifier,
        resourceMetadataUrl: "https://mcp.example/.well-known/oauth-protected-resource",
      },
    });
    const init = {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    };
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });

    const missing = await fetch(url, { ...init, body });
    expect(missing.status).toBe(401);
    expect(missing.headers.get("www-authenticate")).toBe(
      'Bearer resource_metadata="https://mcp.example/.well-known/oauth-protected-resource"',
    );
    expect(await missing.json()).toEqual({
      error: { code: "UNAUTHORIZED", message: "A valid bearer token is required." },
    });

    const bad = await fetch(url, { ...init, headers: { ...init.headers, authorization: "Bearer nope" }, body });
    expect(bad.status).toBe(401);
    expect(bad.headers.get("www-authenticate")).toMatch(/error="invalid_token"/);

    const client = await mcpClient(url, { authorization: "Bearer good" });
    expect((await client.listTools()).tools).toHaveLength(TOOL_NAMES.length - ACCOUNT_TOOL_NAMES.length); // account tools need auth `mixed`
    expect(JSON.stringify(logs)).not.toMatch(/user-1|good/);
  });

  it("oauth without a verifier fails at startup", () => {
    expect(() => createServer({ auth: { mode: "oauth" } as never })).toThrow(/needs a TokenVerifier/);
    expect(() => configFromEnv({ AUTH_MODE: "oauth" })).toThrow(/interface stub/);
  });

  it("AUTH_MODE=demo needs a PUBLIC_URL origin and checks its settings", () => {
    expect(() => configFromEnv({ AUTH_MODE: "demo" })).toThrow(/needs PUBLIC_URL/);
    expect(() => configFromEnv({ AUTH_MODE: "demo", PUBLIC_URL: "http://shop.example" })).toThrow(/needs PUBLIC_URL/);
    expect(() => configFromEnv({ AUTH_MODE: "demo", PUBLIC_URL: "https://shop.example/mcp" })).toThrow(/no path/);
    expect(() =>
      configFromEnv({ AUTH_MODE: "demo", PUBLIC_URL: "https://shop.example", AUTH_CHALLENGE: "maybe" }),
    ).toThrow(/AUTH_CHALLENGE/);
    expect(() =>
      configFromEnv({ AUTH_MODE: "demo", PUBLIC_URL: "https://shop.example", DEMO_AUTH_SIGNING_JWK: "{oops secret" }),
    ).toThrow(/^DEMO_AUTH_SIGNING_JWK is not valid JSON$/);
    expect(configFromEnv({ AUTH_MODE: "demo", PUBLIC_URL: "https://shop.example/" }).demoAuth).toEqual({
      publicUrl: "https://shop.example",
      challenge: "auto",
    });
    expect(configFromEnv({}).demoAuth).toBeUndefined();
  });

  it("AUTH_MODE=demo wires the demo sign-in into the server", async () => {
    const env = configFromEnv({ AUTH_MODE: "demo", PUBLIC_URL: "http://127.0.0.1:3000", RATE_LIMIT_DISABLED: "true" });
    const server = await serverConfig(env);
    expect(server.auth?.mode).toBe("mixed");
    const { base } = await start(server);
    const prm = await fetch(`${base}/.well-known/oauth-protected-resource/mcp`);
    expect(await prm.json()).toMatchObject({
      resource: "http://127.0.0.1:3000/mcp",
      authorization_servers: ["http://127.0.0.1:3000"],
    });
    const meta = await fetch(`${base}/.well-known/oauth-authorization-server`);
    expect(((await meta.json()) as { issuer: string }).issuer).toBe("http://127.0.0.1:3000");
  });

  it("rate-limits sign-in requests per client, separately from tool calls", async () => {
    const authServer = {
      handles: (p: string) => p.startsWith("/oauth/"),
      logPath: () => "/oauth/token",
      handle: async (_req: unknown, res: import("node:http").ServerResponse) => void res.end("ok"),
    };
    const { base } = await start({ authServer, now: () => 0 });
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) statuses.push((await fetch(`${base}/oauth/token`, { method: "POST" })).status);
    expect(statuses.slice(0, 60).every((s) => s === 200)).toBe(true);
    expect(statuses[60]).toBe(429);
    expect((await fetch(`${base}/healthz`)).status).toBe(200);
  });
});

describe("request logs", () => {
  it("contain only the documented fields and no personal data", async () => {
    const { url, logs, base } = await start({ trustProxy: true });
    const secretQuery = "jacket for Jane Doe at 1 High Street jane@example.com";
    const client = await mcpClient(url, { "x-forwarded-for": "203.0.113.7", "user-agent": "SecretAgent/1.0" });
    await rawCall(client, "search_products", { query: secretQuery });
    await rawCall(client, "get_product", { id: "nf-999" });
    await fetch(`${base}/private/jane@example.com?token=abc`);

    expect(logs.length).toBeGreaterThan(3);
    for (const entry of logs) {
      for (const key of Object.keys(entry)) expect(LOG_FIELDS).toContain(key);
    }
    const text = JSON.stringify(logs);
    for (const forbidden of [
      "Jane",
      "jane@example.com",
      "High Street",
      "203.0.113.7",
      "127.0.0.1",
      "SecretAgent",
      "token=abc",
      "nf-999",
    ]) {
      expect(text).not.toContain(forbidden);
    }
    expect(logs.find((l) => l.event === "http_request" && l.status === 404)).toMatchObject({ path: "other" });
    const toolLogs = logs.filter((l) => l.event === "tool_call");
    expect(toolLogs.map((l) => "tool" in l && [l.tool, l.outcome])).toEqual([
      ["search_products", "ok"],
      ["get_product", "NOT_FOUND"],
    ]);
  });
});

describe("configFromEnv", () => {
  it("has documented defaults and loads feed formats", () => {
    const c = configFromEnv({});
    expect(c).toMatchObject({ port: 3000, host: "127.0.0.1", server: { auth: { mode: "none" }, trustProxy: false } });
    expect(c.server.rateLimit).toEqual({ capacity: 30, refillPerSecond: 1 });
    expect(configFromEnv({ RATE_LIMIT_DISABLED: "true" }).server.rateLimit).toBe(false);
    expect(() => configFromEnv({ CATALOG_FORMAT: "acp" })).toThrow(/needs CATALOG_PATH and CATALOG_STORE_PATH/);
    expect(() => configFromEnv({ PORT: "abc" })).toThrow(/PORT must be a positive number/);
  });

  it("serves a catalogue loaded through a feed adapter", async () => {
    for (const [format, path] of [
      ["acp", SAMPLE_FEEDS.acp],
      ["shopify", SAMPLE_FEEDS.shopify],
    ] as const) {
      const { server } = configFromEnv({
        CATALOG_FORMAT: format,
        CATALOG_PATH: path,
        CATALOG_STORE_PATH: SAMPLE_FEEDS.store,
      });
      const app = createServer({ ...server, logger: () => {} });
      const r = await app.callTool("search_products", { query: "tent" });
      expect((r.structuredContent as { results: { id: string }[] }).results.map((x) => x.id)).toEqual(["nf-010"]);
    }
  });
});
