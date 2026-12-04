/**
 * Demo authorization server for the Northfield demo (phase 2, spec 05).
 *
 * Built on oidc-provider (panva/node-oidc-provider, OpenID Certified, maintained), which does the
 * OAuth 2.1 work: authorization code with PKCE S256, refresh tokens with rotation, Dynamic Client
 * Registration (RFC 7591), Client ID Metadata Documents (draft-03), resource indicators
 * (RFC 8707) with JWT access tokens (RFC 9068), and `iss` in every authorization response
 * (RFC 9207). This file only adds the demo's policy: two fictional accounts, a sign-in page with
 * no passwords, and a fixed list of redirect URIs.
 *
 * State (clients, codes, tokens) lives in memory: a restart signs everyone out and clients
 * register again. Fine for a demo with fictional accounts; a real deployment needs an adapter.
 */
import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { loadDemoAccounts } from "@agent-ready/catalog-core";
import type { DemoAccounts } from "@agent-ready/contracts";
import { createLocalJWKSet, exportJWK, generateKeyPair, type JWK, jwtVerify } from "jose";
import Provider, { type Configuration, errors } from "oidc-provider";
import { messagePage, PAGE_HEADERS, signInPage } from "./page.ts";
import { isAllowedRedirect, isLoopbackRedirect, loopbackMatches } from "./redirects.ts";

export { FIXED_REDIRECT_URIS, isAllowedRedirect, isLoopbackRedirect, loopbackMatches } from "./redirects.ts";

/** The one scope the account tools need. */
export const ACCOUNT_SCOPE = "account";
export const AUTH_PREFIX = "/oauth";
export const AUTHORIZE_PATH = `${AUTH_PREFIX}/authorize`;
export const TOKEN_PATH = `${AUTH_PREFIX}/token`;
export const REGISTER_PATH = `${AUTH_PREFIX}/register`;
export const INTERACTION_PATH = `${AUTH_PREFIX}/interaction`;
const OIDC_DISCOVERY = "/.well-known/openid-configuration";
const OAUTH_DISCOVERY = "/.well-known/oauth-authorization-server";

const MAX_FORM_BYTES = 2_048;
/** Paths logged verbatim; anything else under /oauth is logged as /oauth/other. */
const LOGGED_PATHS = new Set([
  OIDC_DISCOVERY,
  OAUTH_DISCOVERY,
  AUTHORIZE_PATH,
  TOKEN_PATH,
  REGISTER_PATH,
  `${AUTH_PREFIX}/jwks`,
  `${AUTH_PREFIX}/revoke`,
]);

export interface DemoAuthOptions {
  /** Issuer: the public origin, e.g. https://example.fly.dev (no trailing slash). */
  issuer: string;
  /** The MCP endpoint URL this server issues tokens for, e.g. https://example.fly.dev/mcp. */
  resource: string;
  /** Default: the Northfield demo accounts fixture. */
  accounts?: DemoAccounts;
  /** Private EC P-256 JWK for signing access tokens. Generated at start when absent. */
  signingKey?: JWK;
  /** Keys for signing the sign-in cookies. Random at start when absent. */
  cookieKeys?: string[];
  /** Behind a TLS-terminating proxy (Fly.io): trust X-Forwarded-Proto and -Host. */
  trustProxy?: boolean;
  /** Redirect URIs to allow besides the fixed list (redirects.ts). */
  extraRedirectUris?: string[];
  /** Access token lifetime. Default 15 minutes. */
  accessTokenTtlSeconds?: number;
  /** Fetch used to read Client ID Metadata Documents. For tests. */
  fetch?: (url: URL | string, init: RequestInit) => Promise<Response>;
}

export interface DemoAuth {
  issuer: string;
  resource: string;
  scope: string;
  /** True for paths this server answers: discovery documents and everything under /oauth. */
  handles(path: string): boolean;
  /** Path to log: per-request ids in paths are dropped. */
  logPath(path: string): string;
  handle(req: IncomingMessage, res: ServerResponse): Promise<void>;
  /** Checks access tokens for the MCP server: signature, issuer, audience, expiry, scope, known account. */
  verifier: { verify(token: string): Promise<{ subject: string } | null> };
  /** The underlying provider, for tests. */
  provider: Provider;
}

const send = (res: ServerResponse, status: number, html: string) => {
  res.writeHead(status, PAGE_HEADERS);
  res.end(html);
};

async function readForm(req: IncomingMessage): Promise<URLSearchParams | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_FORM_BYTES) return undefined;
    chunks.push(chunk as Buffer);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

export async function createDemoAuth(options: DemoAuthOptions): Promise<DemoAuth> {
  const issuer = options.issuer.replace(/\/+$/, "");
  const { resource } = options;
  const accounts = options.accounts ?? loadDemoAccounts();
  const accountIds = new Set(accounts.accounts.map((a) => a.id));
  const extra = options.extraRedirectUris ?? [];
  const allowed = (uri: string) => isAllowedRedirect(uri, extra);
  const accessTtl = options.accessTokenTtlSeconds ?? 900;

  let signingKey = options.signingKey;
  if (!signingKey) {
    const { privateKey } = await generateKeyPair("ES256", { extractable: true });
    signingKey = { ...(await exportJWK(privateKey)), kid: randomBytes(8).toString("hex") };
  }
  if (signingKey.kty !== "EC" || signingKey.crv !== "P-256" || !signingKey.d) {
    throw new Error("DEMO_AUTH_SIGNING_JWK must be a private EC P-256 JWK");
  }
  signingKey = { ...signingKey, alg: "ES256", use: "sig", kid: signingKey.kid ?? "demo-auth" };
  const { d: _private, ...publicKey } = signingKey;
  const keySet = createLocalJWKSet({ keys: [publicKey] });

  const configuration: Configuration = {
    clients: [],
    findAccount: (_ctx, id) => (accountIds.has(id) ? { accountId: id, claims: () => ({ sub: id }) } : undefined),
    jwks: { keys: [signingKey as never] },
    cookies: { keys: options.cookieKeys ?? [randomBytes(32).toString("base64url")] },
    scopes: ["openid", "offline_access", ACCOUNT_SCOPE],
    claims: { openid: ["sub"] },
    responseTypes: ["code"],
    routes: {
      authorization: AUTHORIZE_PATH,
      token: TOKEN_PATH,
      registration: REGISTER_PATH,
      jwks: `${AUTH_PREFIX}/jwks`,
      revocation: `${AUTH_PREFIX}/revoke`,
      end_session: `${AUTH_PREFIX}/logout`,
      userinfo: `${AUTH_PREFIX}/me`,
      introspection: `${AUTH_PREFIX}/introspect`,
      pushed_authorization_request: `${AUTH_PREFIX}/par`,
    },
    interactions: { url: (_ctx, interaction) => `${INTERACTION_PATH}/${interaction.uid}` },
    pkce: { required: () => true },
    clientDefaults: {
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      id_token_signed_response_alg: "ES256",
      token_endpoint_auth_method: "none",
    },
    enabledJWA: { idTokenSigningAlgValues: ["ES256"] },
    clientAuthMethods: ["none", "client_secret_basic", "client_secret_post"],
    allowOmittingSingleRegisteredRedirectUri: false,
    // Public clients use PKCE; browser-based ones (MCP Inspector) call the token endpoint cross-origin.
    clientBasedCORS: () => true,
    issueRefreshToken: async (_ctx, client) => client.grantTypeAllowed("refresh_token"),
    rotateRefreshToken: true,
    expiresWithSession: async () => false,
    ttl: {
      AccessToken: accessTtl,
      AuthorizationCode: 60,
      Interaction: 600,
      Session: 3_600,
      Grant: 7 * 86_400,
      RefreshToken: 7 * 86_400,
    },
    features: {
      devInteractions: { enabled: false },
      registration: { enabled: true },
      revocation: { enabled: true },
      userinfo: { enabled: false },
      introspection: { enabled: false },
      rpInitiatedLogout: { enabled: false },
      pushedAuthorizationRequests: { enabled: false },
      resourceIndicators: {
        enabled: true,
        defaultResource: () => resource,
        useGrantedResource: () => true,
        getResourceServerInfo: (_ctx, indicator) => {
          if (indicator !== resource) throw new errors.InvalidTarget();
          return {
            scope: ACCOUNT_SCOPE,
            audience: resource,
            accessTokenTTL: accessTtl,
            accessTokenFormat: "jwt",
            jwt: { sign: { alg: "ES256" } },
          };
        },
      },
      clientIdMetadataDocument: {
        enabled: true,
        ack: "draft-03",
        allowClient: async (_ctx, client) => client.redirectUris?.every(allowed) ?? false,
      },
    },
    renderError: (ctx, out) => {
      ctx.type = "html";
      ctx.set("content-security-policy", PAGE_HEADERS["content-security-policy"] ?? "");
      ctx.body = messagePage("Sign-in problem", out.error_description ?? out.error ?? "Something went wrong.");
    },
    ...(options.fetch ? { fetch: options.fetch as never } : {}),
  };

  const provider = new Provider(issuer, configuration);
  provider.proxy = options.trustProxy === true;
  // Port-agnostic loopback matching for every client, the override point oidc-provider's
  // redirect URI recipes use.
  const exactOrNative = provider.Client.prototype.redirectUriAllowed;
  provider.Client.prototype.redirectUriAllowed = function (this: InstanceType<Provider["Client"]>, value: string) {
    return exactOrNative.call(this, value) || (this.redirectUris ?? []).some((r: string) => loopbackMatches(value, r));
  };
  const callback = provider.callback();

  const clientLabel = async (clientId: string) => {
    if (clientId.startsWith("https://")) {
      // Client ID Metadata Document: the URL's host is what we know; the name inside is self-asserted.
      return { label: new URL(clientId).host, verified: true };
    }
    const client = await provider.Client.find(clientId);
    return { label: client?.clientName ?? "An app", verified: false };
  };

  const interaction = async (req: IncomingMessage, res: ServerResponse, rest: string) => {
    const [uid = "", action] = rest.split("/");
    let details: Awaited<ReturnType<Provider["interactionDetails"]>>;
    try {
      details = await provider.interactionDetails(req, res);
    } catch {
      return send(res, 400, messagePage("Sign-in expired", "Go back to the app and start signing in again."));
    }
    if (details.uid !== uid) return send(res, 400, messagePage("Sign-in expired", "Start signing in again."));
    const params = details.params as { client_id?: string; redirect_uri?: string; scope?: string };

    if (req.method === "GET" && action === undefined) {
      const redirect = params.redirect_uri ?? "";
      return send(
        res,
        200,
        signInPage({
          uid,
          app: await clientLabel(params.client_id ?? ""),
          redirectHost: URL.parse(redirect)?.host ?? redirect,
          loopbackOnly: isLoopbackRedirect(redirect),
          accounts: accounts.accounts.map((a) => ({ id: a.id, display_name: a.display_name })),
        }),
      );
    }
    if (req.method !== "POST")
      return send(res, 405, messagePage("Not allowed", "Use the buttons on the sign-in page."));

    if (action === "abort") {
      return provider.interactionFinished(
        req,
        res,
        { error: "access_denied", error_description: "The shopper cancelled sign-in." },
        { mergeWithLastSubmission: false },
      );
    }
    if (action !== "login") return send(res, 404, messagePage("Not found", "There is nothing here."));

    const form = await readForm(req);
    const accountId = form?.get("account") ?? "";
    if (!accountIds.has(accountId)) {
      return send(res, 400, messagePage("Unknown account", "Pick one of the demo accounts."));
    }
    // Signing in is the consent: the page lists what the app can do. Grant exactly that.
    const grant = new provider.Grant({ accountId, clientId: params.client_id ?? "" });
    const requested = new Set((params.scope ?? "").split(" ").filter(Boolean));
    // `account` is both a provider scope (so it is advertised in scopes_supported) and the resource's scope.
    for (const s of ["openid", "offline_access", ACCOUNT_SCOPE]) if (requested.has(s)) grant.addOIDCScope(s);
    grant.addResourceScope(resource, ACCOUNT_SCOPE);
    const grantId = await grant.save();
    return provider.interactionFinished(
      req,
      res,
      { login: { accountId }, consent: { grantId } },
      { mergeWithLastSubmission: false },
    );
  };

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = req.url ?? "/";
    const q = url.indexOf("?");
    const path = q < 0 ? url : url.slice(0, q);
    const query = q < 0 ? "" : url.slice(q);

    if (path === OAUTH_DISCOVERY) req.url = `${OIDC_DISCOVERY}${query}`; // RFC 8414 and OIDC discovery: one document
    if (path.startsWith(`${INTERACTION_PATH}/`)) {
      return interaction(req, res, path.slice(INTERACTION_PATH.length + 1));
    }
    if (path === AUTHORIZE_PATH) {
      if (req.method !== "GET") return send(res, 405, messagePage("Not allowed", "Start sign-in from the app."));
      const redirect = new URLSearchParams(query).get("redirect_uri");
      if (!redirect || !allowed(redirect)) {
        return send(
          res,
          400,
          messagePage(
            "Sign-in not allowed",
            "This demo only signs in to Claude, ChatGPT and local test tools. The app asked to return somewhere else.",
          ),
        );
      }
    }
    await new Promise<void>((resolve) => {
      res.once("finish", resolve);
      res.once("close", resolve);
      callback(req, res);
    });
  };

  const verify = async (token: string): Promise<{ subject: string } | null> => {
    try {
      const { payload } = await jwtVerify(token, keySet, {
        issuer,
        audience: resource,
        typ: "at+jwt",
        algorithms: ["ES256"],
        requiredClaims: ["exp", "sub"],
      });
      const scopes = typeof payload.scope === "string" ? payload.scope.split(" ") : [];
      if (!scopes.includes(ACCOUNT_SCOPE) || !payload.sub || !accountIds.has(payload.sub)) return null;
      return { subject: payload.sub };
    } catch {
      return null;
    }
  };

  return {
    issuer,
    resource,
    scope: ACCOUNT_SCOPE,
    handles: (path) => path === OIDC_DISCOVERY || path === OAUTH_DISCOVERY || path.startsWith(`${AUTH_PREFIX}/`),
    logPath: (path) => {
      if (path.startsWith(`${INTERACTION_PATH}/`)) return INTERACTION_PATH;
      if (path.startsWith(`${AUTHORIZE_PATH}/`)) return AUTHORIZE_PATH;
      return LOGGED_PATHS.has(path) ? path : `${AUTH_PREFIX}/other`;
    },
    handle,
    verifier: { verify },
    provider,
  };
}
