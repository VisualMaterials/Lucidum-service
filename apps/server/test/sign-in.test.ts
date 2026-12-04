// Spec 05: lazy sign-in over HTTP, with the real demo authorization server (apps/auth) on the same origin.
import { createHash, randomBytes } from "node:crypto";
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { createDemoAuth, type DemoAuth } from "@agent-ready/auth";
import { parseToolError } from "@agent-ready/contracts";
import type { OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import { exportJWK, generateKeyPair, importJWK, type JWK, SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type LogEntry } from "../src/index.ts";

const INSPECTOR_REDIRECT = "http://localhost:6274/oauth/callback";

let base = "";
let mcpUrl = "";
let demoAuth: DemoAuth;
let signingKey: JWK;
const logs: LogEntry[] = [];
let close: () => Promise<void>;

beforeAll(async () => {
  // Listen first: the issuer and resource URLs need the port.
  let handler: (req: IncomingMessage, res: ServerResponse) => void = (_q, s) => s.end();
  const http = createHttpServer((req, res) => handler(req, res));
  await new Promise<void>((r) => http.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  mcpUrl = `${base}/mcp`;
  const { privateKey } = await generateKeyPair("ES256", { extractable: true });
  signingKey = { ...(await exportJWK(privateKey)), kid: "test-key" };
  demoAuth = await createDemoAuth({
    issuer: base,
    resource: mcpUrl,
    signingKey,
    // A Client ID Metadata Document "hosted" at https://client.example, served by this fake fetch.
    fetch: async (url) => {
      if (String(url) !== "https://client.example/oauth/metadata.json") return new Response("", { status: 404 });
      return Response.json(
        {
          client_id: "https://client.example/oauth/metadata.json",
          client_name: "Example CIMD client",
          redirect_uris: ["http://localhost/callback", "http://127.0.0.1/callback"],
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          token_endpoint_auth_method: "none",
        },
        { headers: { "cache-control": "max-age=60" } },
      );
    },
  });
  const app = createServer({
    rateLimit: false,
    ui: false,
    logger: (e) => logs.push(e),
    auth: {
      mode: "mixed",
      verifier: demoAuth.verifier,
      resource: { resource: demoAuth.resource, authorizationServer: demoAuth.issuer, scope: demoAuth.scope },
    },
    authServer: demoAuth,
  });
  handler = (req, res) => void app.handleHttp(req, res);
  close = () =>
    new Promise<void>((done) => {
      http.closeAllConnections();
      http.close(() => done());
    });
});
afterAll(() => close());

// ---- raw HTTP helpers ----

const rpc = (method: string, params: unknown, headers: Record<string, string> = {}) =>
  fetch(mcpUrl, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
const callTool = (name: string, args: unknown, headers: Record<string, string> = {}) =>
  rpc("tools/call", { name, arguments: args }, headers);

const pkce = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};

/** Drives the browser side of sign-in: authorize, the sign-in page, pressing a button, the redirect back. */
async function browserSignIn(opts: {
  clientId: string;
  redirectUri: string;
  challenge: string;
  account?: string;
  scope?: string;
  resource?: string;
}) {
  const jar = new Map<string, string>();
  const go = async (url: string, init: RequestInit = {}) => {
    const res = await fetch(new URL(url, base), {
      ...init,
      redirect: "manual",
      headers: {
        ...(init.headers as Record<string, string>),
        cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "),
      },
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair = ""] = c.split(";");
      const i = pair.indexOf("=");
      jar.set(pair.slice(0, i), pair.slice(i + 1));
    }
    return res;
  };
  const q = new URLSearchParams({
    response_type: "code",
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    code_challenge: opts.challenge,
    code_challenge_method: "S256",
    scope: opts.scope ?? "account offline_access",
    state: "state-123",
    resource: opts.resource ?? mcpUrl,
  });
  let res = await go(`/oauth/authorize?${q}`);
  if (res.status !== 303 && res.status !== 302) return { status: res.status, page: await res.text() };
  const interaction = res.headers.get("location") ?? "";
  if (!interaction.startsWith("/oauth/interaction/")) {
    const direct = URL.parse(interaction);
    return { status: res.status, location: interaction, error: direct?.searchParams.get("error") ?? null };
  }
  res = await go(interaction);
  const page = await res.text();
  const pageHeaders = res.headers;
  res = await go(`${interaction}/login`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ account: opts.account ?? "demo-alex" }).toString(),
  });
  let location = res.headers.get("location") ?? "";
  while (location.startsWith("/") || location.startsWith(base)) {
    res = await go(location);
    location = res.headers.get("location") ?? "";
  }
  const back = new URL(location);
  return {
    status: res.status,
    page,
    pageHeaders,
    location,
    code: back.searchParams.get("code"),
    state: back.searchParams.get("state"),
    iss: back.searchParams.get("iss"),
    error: back.searchParams.get("error"),
  };
}

const token = (body: Record<string, string>) =>
  fetch(`${base}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });

async function register(redirectUris = [INSPECTOR_REDIRECT]) {
  const res = await fetch(`${base}/oauth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "Test client",
      redirect_uris: redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { client_id: string };
}

/** A complete sign-in for demo-alex through DCR. Returns the token response. */
async function signedIn(account = "demo-alex") {
  const { client_id } = await register();
  const { verifier, challenge } = pkce();
  const back = await browserSignIn({ clientId: client_id, redirectUri: INSPECTOR_REDIRECT, challenge, account });
  const res = await token({
    grant_type: "authorization_code",
    code: back.code ?? "",
    redirect_uri: INSPECTOR_REDIRECT,
    code_verifier: verifier,
    client_id,
    resource: mcpUrl,
  });
  expect(res.status).toBe(200);
  return { client_id, ...((await res.json()) as { access_token: string; refresh_token?: string; scope: string }) };
}

const mint = async (claims: Record<string, unknown>, key: JWK = signingKey) => {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ scope: "account", client_id: "x", ...claims })
    .setProtectedHeader({ alg: "ES256", typ: "at+jwt", kid: key.kid ?? "test-key" })
    .setIssuer(String(claims.iss ?? base))
    .setSubject(String(claims.sub ?? "demo-alex"))
    .setAudience(String(claims.aud ?? mcpUrl))
    .setIssuedAt(now - 60)
    .setExpirationTime(Number(claims.exp ?? now + 300))
    .sign(await importJWK(key, "ES256"));
};

// ---- discovery ----

describe("discovery", () => {
  it("serves protected resource metadata at both RFC 9728 paths", async () => {
    for (const path of ["/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-protected-resource"]) {
      const res = await fetch(`${base}${path}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("access-control-allow-origin")).toBe("*");
      expect(await res.json()).toEqual({
        resource: mcpUrl,
        authorization_servers: [base],
        scopes_supported: ["account"],
        bearer_methods_supported: ["header"],
        resource_name: "Northfield Outdoor demo account (fictional)",
      });
    }
  });

  it("serves authorization server metadata with what Claude and ChatGPT check", async () => {
    for (const path of ["/.well-known/oauth-authorization-server", "/.well-known/openid-configuration"]) {
      const meta = (await (await fetch(`${base}${path}`)).json()) as Record<string, unknown>;
      expect(meta).toMatchObject({
        issuer: base,
        authorization_endpoint: `${base}/oauth/authorize`,
        token_endpoint: `${base}/oauth/token`,
        registration_endpoint: `${base}/oauth/register`,
        code_challenge_methods_supported: ["S256"],
        client_id_metadata_document_supported: true,
        authorization_response_iss_parameter_supported: true,
        response_types_supported: ["code"],
      });
      expect(meta.token_endpoint_auth_methods_supported).toContain("none");
      expect(meta.grant_types_supported).toEqual(expect.arrayContaining(["authorization_code", "refresh_token"]));
      expect(meta.scopes_supported).toEqual(expect.arrayContaining(["account", "offline_access"]));
    }
  });
});

// ---- lazy authentication ----

describe("lazy sign-in on /mcp", () => {
  it("lets anyone initialize, list tools and call catalogue tools with no token", async () => {
    const init = await rpc("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "t", version: "0" },
    });
    expect(init.status).toBe(200);
    const list = await rpc("tools/list", {});
    expect(list.status).toBe(200);
    const tools = ((await list.json()) as { result: { tools: Record<string, unknown>[] } }).result.tools;
    // On the wire, securitySchemes sits both at the top level and in _meta (OpenAI documents both).
    expect(tools.find((t) => t.name === "get_my_orders")?.securitySchemes).toEqual([
      { type: "oauth2", scopes: ["account"] },
    ]);
    expect(tools.find((t) => t.name === "search_products")?.securitySchemes).toEqual([{ type: "noauth" }]);
    const search = await callTool("search_products", { query: "boots" });
    expect(search.status).toBe(200);
    expect(search.headers.get("www-authenticate")).toBeNull();
  });

  it("refuses a signed-out account tool call with HTTP 401 and a challenge Claude follows", async () => {
    const res = await callTool("get_my_orders", {});
    expect(res.status).toBe(401);
    const challenge = res.headers.get("www-authenticate") ?? "";
    expect(challenge).toMatch(/^Bearer /);
    expect(challenge).toContain(`resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"`);
    expect(challenge).toContain('scope="account"');
    expect(challenge).toContain('error="invalid_token"');
    expect(await res.json()).toEqual({ error: "invalid_token", error_description: "Sign in to use this tool" });
  });

  it("refuses a batch that includes an account tool", async () => {
    const res = await fetch(mcpUrl, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify([
        { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search_products", arguments: { query: "x" } } },
        { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "get_my_sizes", arguments: {} } },
      ]),
    });
    expect(res.status).toBe(401);
  });

  it("answers ChatGPT (openai-mcp user agent) in-band, with _meta mcp/www_authenticate", async () => {
    const res = await callTool("get_my_orders", {}, { "user-agent": "openai-mcp/1.0.0" });
    expect(res.status).toBe(200);
    const { result } = (await res.json()) as { result: { isError: boolean; _meta: Record<string, string[]> } };
    expect(result.isError).toBe(true);
    expect(parseToolError(result as never)?.error.code).toBe("AUTH_REQUIRED");
    expect(result._meta["mcp/www_authenticate"]?.[0]).toContain(
      `resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"`,
    );
  });

  it("returns 400 for a body that is not JSON", async () => {
    const res = await fetch(mcpUrl, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: "{not json",
    });
    expect(res.status).toBe(400);
  });
});

// ---- the demo authorization server ----

describe("sign-in flow (DCR client, like MCP Inspector)", () => {
  it("shows a sign-in page with the fictional-demo banner, two accounts, and no scripts", async () => {
    const { client_id } = await register();
    const back = await browserSignIn({
      clientId: client_id,
      redirectUri: INSPECTOR_REDIRECT,
      challenge: pkce().challenge,
    });
    expect(back.page).toContain("Fictional demo.");
    expect(back.page).toContain("Sign in as Alex Demo");
    expect(back.page).toContain("Sign in as Sam Demo");
    expect(back.page).toContain("Test client</span> <small>(name given by the app, not checked)");
    expect(back.page).toContain("localhost:6274");
    expect(back.page).toContain("This app runs on your own computer");
    expect(back.page).not.toContain("<script");
    expect(back.page).not.toContain('type="password"');
    expect(back.pageHeaders?.get("content-security-policy")).toContain("default-src 'none'");
  });

  it("returns code, state and iss; exchanges the code with PKCE; refreshes with rotation", async () => {
    const { client_id } = await register();
    const { verifier, challenge } = pkce();
    const back = await browserSignIn({ clientId: client_id, redirectUri: INSPECTOR_REDIRECT, challenge });
    expect(back.location?.startsWith(`${INSPECTOR_REDIRECT}?`)).toBe(true);
    expect(back.state).toBe("state-123");
    expect(back.iss).toBe(base); // RFC 9207, exact string match
    expect(back.code).toBeTruthy();

    // Wrong verifier: refused.
    const bad = await token({
      grant_type: "authorization_code",
      code: back.code ?? "",
      redirect_uri: INSPECTOR_REDIRECT,
      code_verifier: pkce().verifier,
      client_id,
    });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toBe("invalid_grant");

    // The code was burnt by the failed attempt? oidc-provider consumes codes only on success; use it now.
    const ok = await token({
      grant_type: "authorization_code",
      code: back.code ?? "",
      redirect_uri: INSPECTOR_REDIRECT,
      code_verifier: verifier,
      client_id,
      resource: mcpUrl,
    });
    expect(ok.status).toBe(200);
    const tokens = (await ok.json()) as {
      access_token: string;
      refresh_token: string;
      token_type: string;
      expires_in: number;
      scope: string;
    };
    expect(tokens.token_type).toBe("Bearer");
    expect(tokens.expires_in).toBe(900);
    expect(tokens.scope.split(" ")).toContain("account");
    expect(tokens.refresh_token).toBeTruthy();

    // The access token is a JWT for this resource, with the account id as subject and nothing else personal.
    const [, payloadPart = ""] = tokens.access_token.split(".");
    const payload = JSON.parse(Buffer.from(payloadPart, "base64url").toString()) as Record<string, unknown>;
    expect(payload).toMatchObject({ iss: base, aud: mcpUrl, sub: "demo-alex" });
    expect(JSON.stringify(payload)).not.toMatch(/Alex Demo|example\.com/);

    const orders = await callTool("get_my_orders", {}, { authorization: `Bearer ${tokens.access_token}` });
    expect(orders.status).toBe(200);
    const body = (await orders.json()) as { result: { structuredContent: { orders: { order_id: string }[] } } };
    expect(body.result.structuredContent.orders.map((o) => o.order_id)).toEqual(["NF-DEMO-1001", "NF-DEMO-0987"]);

    // Refresh: a new access token and a new refresh token; the old refresh token stops working.
    const refreshed = await token({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id });
    expect(refreshed.status).toBe(200);
    const next = (await refreshed.json()) as { access_token: string; refresh_token: string };
    expect(next.refresh_token).not.toBe(tokens.refresh_token);
    const again = await callTool("get_my_sizes", {}, { authorization: `Bearer ${next.access_token}` });
    expect(again.status).toBe(200);
    const replay = await token({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id });
    expect(replay.status).toBe(400);
    expect(((await replay.json()) as { error: string }).error).toBe("invalid_grant");
  });

  it("signs in as Sam and sees only Sam's orders", async () => {
    const { access_token } = await signedIn("demo-sam");
    const res = await callTool("get_my_orders", {}, { authorization: `Bearer ${access_token}` });
    const body = (await res.json()) as { result: { structuredContent: { orders: { order_id: string }[] } } };
    expect(body.result.structuredContent.orders.map((o) => o.order_id)).toEqual(["NF-DEMO-1012", "NF-DEMO-0950"]);
  });

  it("cancel sends access_denied back to the app, with iss", async () => {
    const { client_id } = await register();
    const jarless = await fetch(
      `${base}/oauth/authorize?${new URLSearchParams({
        response_type: "code",
        client_id,
        redirect_uri: INSPECTOR_REDIRECT,
        code_challenge: pkce().challenge,
        code_challenge_method: "S256",
        scope: "account",
        state: "s",
      })}`,
      { redirect: "manual" },
    );
    const cookies = jarless.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const interaction = jarless.headers.get("location") ?? "";
    const abort = await fetch(`${base}${interaction}/abort`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie: cookies },
    });
    const resume = await fetch(new URL(abort.headers.get("location") ?? "", base), {
      redirect: "manual",
      headers: { cookie: [cookies, ...abort.headers.getSetCookie().map((c) => c.split(";")[0])].join("; ") },
    });
    const back = new URL(resume.headers.get("location") ?? "");
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(back.searchParams.get("iss")).toBe(base);
  });

  it("refuses redirect URIs outside the allow-list, even for a registered client", async () => {
    const { client_id } = await register(["https://evil.example/callback"]);
    const back = await browserSignIn({
      clientId: client_id,
      redirectUri: "https://evil.example/callback",
      challenge: pkce().challenge,
    });
    expect(back.status).toBe(400);
    expect(back.page).toContain("Sign-in not allowed");
  });

  it("refuses an authorization request without PKCE", async () => {
    const { client_id } = await register();
    const res = await fetch(
      `${base}/oauth/authorize?${new URLSearchParams({
        response_type: "code",
        client_id,
        redirect_uri: INSPECTOR_REDIRECT,
        scope: "account",
      })}`,
      { redirect: "manual" },
    );
    const back = new URL(res.headers.get("location") ?? "");
    expect(back.searchParams.get("error")).toBe("invalid_request");
    expect(back.searchParams.get("iss")).toBe(base);
  });

  it("refuses tokens for another resource", async () => {
    const { client_id } = await register();
    const back = await browserSignIn({
      clientId: client_id,
      redirectUri: INSPECTOR_REDIRECT,
      challenge: pkce().challenge,
      resource: "https://other.example/mcp",
    });
    expect(back.error ?? back.status).toBe("invalid_target");
  });
});

describe("sign-in flow (Client ID Metadata Document, like Claude and ChatGPT)", () => {
  it("names the client by its metadata URL's host and accepts a loopback redirect on any port", async () => {
    const clientId = "https://client.example/oauth/metadata.json";
    const { verifier, challenge } = pkce();
    const redirectUri = "http://localhost:43117/callback";
    const back = await browserSignIn({ clientId, redirectUri, challenge });
    expect(back.page).toContain('<span class="app">client.example</span> wants to use');
    expect(back.page).not.toContain("Example CIMD client");
    expect(back.iss).toBe(base);
    const res = await token({
      grant_type: "authorization_code",
      code: back.code ?? "",
      redirect_uri: redirectUri,
      code_verifier: verifier,
      client_id: clientId,
    });
    expect(res.status).toBe(200);
  });
});

// ---- the server's token check ----

describe("token check on /mcp", () => {
  const withToken = (t: string) => callTool("get_my_sizes", {}, { authorization: `Bearer ${t}` });

  it("accepts a token signed by the demo issuer for this resource", async () => {
    expect((await withToken(await mint({}))).status).toBe(200);
  });

  it.each([
    ["wrong audience", { aud: "https://other.example/mcp" }],
    ["wrong issuer", { iss: "https://other.example" }],
    ["expired", { exp: Math.floor(Date.now() / 1000) - 10 }],
    ["missing scope", { scope: "openid" }],
    ["unknown account", { sub: "demo-nobody" }],
  ])("rejects a token with %s: 401, never data", async (_label, claims) => {
    const res = await withToken(await mint(claims));
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain('error="invalid_token"');
    expect(await res.text()).not.toContain("NF-DEMO");
  });

  it("rejects a token signed by another key", async () => {
    const { privateKey } = await generateKeyPair("ES256", { extractable: true });
    const other = { ...(await exportJWK(privateKey)), kid: "test-key" };
    expect((await withToken(await mint({}, other))).status).toBe(401);
  });

  it("rejects an invalid token even on a public tool, so the client refreshes it", async () => {
    const res = await callTool("search_products", { query: "tent" }, { authorization: "Bearer not-a-token" });
    expect(res.status).toBe(401);
  });

  it("logs no tokens, subjects, names, emails or per-request ids", () => {
    const text = JSON.stringify(logs);
    expect(text).not.toMatch(/demo-alex|demo-sam|Alex Demo|example\.com|Bearer|eyJ/);
    const paths = new Set(logs.flatMap((l) => ("path" in l ? [l.path] : [])));
    for (const p of paths) expect(p).toMatch(/^(\/mcp|\/healthz|\/\.well-known\/[a-z-]+|\/oauth\/[a-z]+|other)$/);
    expect(paths).toContain("/oauth/interaction");
  });
});

// ---- the MCP SDK client: the same OAuth code MCP Inspector and Claude Code run ----

class TestOAuthProvider implements OAuthClientProvider {
  authUrl: URL | undefined;
  private info: OAuthClientInformationMixed | undefined;
  private saved: OAuthTokens | undefined;
  private verifier = "";
  get redirectUrl() {
    return INSPECTOR_REDIRECT;
  }
  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: "MCP SDK test client",
      redirect_uris: [INSPECTOR_REDIRECT],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    };
  }
  clientInformation() {
    return this.info;
  }
  saveClientInformation(info: OAuthClientInformationMixed) {
    this.info = info;
  }
  tokens() {
    return this.saved;
  }
  saveTokens(tokens: OAuthTokens) {
    this.saved = tokens;
  }
  redirectToAuthorization(url: URL) {
    this.authUrl = url;
  }
  saveCodeVerifier(v: string) {
    this.verifier = v;
  }
  codeVerifier() {
    return this.verifier;
  }
}

describe("MCP SDK client (the OAuth code in MCP Inspector and Claude Code)", () => {
  it("browses signed out, signs in on the account tool's 401, retries, and refreshes an expired token", async () => {
    const provider = new TestOAuthProvider();
    const client = new Client({ name: "sdk-oauth-test", version: "0.0.0" });
    const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), { authProvider: provider });
    await client.connect(transport); // no sign-in needed to connect
    const search = await client.callTool({ name: "search_products", arguments: { query: "boots" } });
    expect(search.isError).toBeFalsy();
    expect(provider.authUrl).toBeUndefined();

    await expect(client.callTool({ name: "get_my_orders", arguments: {} })).rejects.toBeInstanceOf(UnauthorizedError);
    const authUrl = provider.authUrl;
    expect(authUrl?.pathname).toBe("/oauth/authorize");
    expect(authUrl?.searchParams.get("resource")).toBe(mcpUrl);
    expect(authUrl?.searchParams.get("scope")).toContain("account");

    // The shopper signs in in the browser; the app gets the code back.
    const back = await browserSignIn({
      clientId: authUrl?.searchParams.get("client_id") ?? "",
      redirectUri: INSPECTOR_REDIRECT,
      challenge: authUrl?.searchParams.get("code_challenge") ?? "",
      scope: authUrl?.searchParams.get("scope") ?? "",
    });
    await transport.finishAuth(back.code ?? "");
    const orders = await client.callTool({ name: "get_my_orders", arguments: {} });
    expect(orders.isError).toBeFalsy();
    expect((orders.structuredContent as { orders: unknown[] }).orders).toHaveLength(2);

    // Make the access token invalid: the SDK sees 401, refreshes with the refresh token, retries.
    const before = provider.tokens();
    expect(before?.refresh_token).toBeTruthy();
    provider.saveTokens({ ...(before as OAuthTokens), access_token: "expired" });
    const sizes = await client.callTool({ name: "get_my_sizes", arguments: {} });
    expect(sizes.isError).toBeFalsy();
    expect(provider.tokens()?.access_token).not.toBe("expired");
    expect(provider.tokens()?.refresh_token).not.toBe(before?.refresh_token);
    await client.close();
  });
});
