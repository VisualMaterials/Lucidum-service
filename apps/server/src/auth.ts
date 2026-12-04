import type { IncomingMessage } from "node:http";

/**
 * Auth mode switch.
 *
 * - `none` (default): public catalogue. No credentials; clients are told apart
 *   for rate limiting by network address only. Account tools are not listed.
 * - `oauth`: every MCP request needs `Authorization: Bearer <token>`, checked by
 *   a `TokenVerifier`.
 * - `mixed` (spec 05, "lazy authentication"): anyone can connect, list tools and
 *   call the catalogue tools. Only the account tools need a token. A request that
 *   carries a token always has it checked, so an expired token is refused even on
 *   a public tool and the client refreshes it.
 */
export type AuthConfig =
  | { mode: "none" }
  | { mode: "oauth"; verifier: TokenVerifier; resourceMetadataUrl?: string }
  | ({ mode: "mixed" } & MixedAuthConfig);

export type AuthMode = AuthConfig["mode"];

export interface MixedAuthConfig {
  verifier: TokenVerifier;
  /** Protected resource metadata (RFC 9728) this server serves and points clients at. */
  resource: ProtectedResource;
  /**
   * How a signed-out call to an account tool asks for sign-in.
   * - `http`: HTTP 401 with `WWW-Authenticate` before the MCP SDK runs. Claude, Claude Code and
   *   MCP Inspector start sign-in only on this.
   * - `tool`: a tool error result carrying `_meta["mcp/www_authenticate"]`, which is what ChatGPT
   *   documents for its linking UI.
   * - `auto` (default): `tool` when the User-Agent starts with `openai-mcp`, else `http`.
   */
  challenge?: "auto" | "http" | "tool";
}

export interface ProtectedResource {
  /** The MCP endpoint URL exactly as users enter it, e.g. https://example.com/mcp. */
  resource: string;
  /** Issuer URL of the authorization server. */
  authorizationServer: string;
  /** Scope the account tools need. */
  scope: string;
}

export interface TokenVerifier {
  /** Resolve a bearer token to a stable subject, or null if it is not valid. */
  verify(token: string): Promise<{ subject: string } | null>;
}

export type AuthOutcome = { ok: true; subject: string | undefined } | { ok: false; wwwAuthenticate: string };

/** Path-suffixed protected resource metadata URL (RFC 9728 section 3.1), the form clients try first. */
export function resourceMetadataUrl(resource: string): string {
  const u = new URL(resource);
  const path = u.pathname === "/" ? "" : u.pathname;
  return `${u.origin}/.well-known/oauth-protected-resource${path}`;
}

/** The RFC 9728 document for a protected resource. */
export function protectedResourceMetadata(r: ProtectedResource): Record<string, unknown> {
  return {
    resource: r.resource,
    authorization_servers: [r.authorizationServer],
    scopes_supported: [r.scope],
    bearer_methods_supported: ["header"],
    resource_name: "Northfield Outdoor demo account (fictional)",
  };
}

/** The Bearer challenge for a request with no token, or with one that failed verification. */
export function bearerChallenge(r: ProtectedResource, invalidToken: boolean): string {
  const parts = [
    `resource_metadata="${resourceMetadataUrl(r.resource)}"`,
    `scope="${r.scope}"`,
    invalidToken
      ? 'error="invalid_token", error_description="The access token is invalid or expired"'
      : 'error="invalid_token", error_description="Sign in to use this tool"',
  ];
  return `Bearer ${parts.join(", ")}`;
}

const bearerToken = (req: IncomingMessage): string | undefined => {
  const header = req.headers.authorization ?? "";
  return /^Bearer\s+(\S+)$/i.exec(header)?.[1];
};

const verifySafely = async (verifier: TokenVerifier, token: string) => {
  try {
    return await verifier.verify(token);
  } catch {
    return null;
  }
};

export async function authenticate(auth: AuthConfig, req: IncomingMessage): Promise<AuthOutcome> {
  if (auth.mode === "none") return { ok: true, subject: undefined };
  if (auth.mode === "mixed") {
    const token = bearerToken(req);
    if (!token) return { ok: true, subject: undefined };
    const verified = await verifySafely(auth.verifier, token);
    if (!verified) return { ok: false, wwwAuthenticate: bearerChallenge(auth.resource, true) };
    return { ok: true, subject: verified.subject };
  }
  const challenge = auth.resourceMetadataUrl
    ? `Bearer resource_metadata="${auth.resourceMetadataUrl}"`
    : 'Bearer realm="catalogue"';
  const token = bearerToken(req);
  if (!token) return { ok: false, wwwAuthenticate: challenge };
  const verified = await verifySafely(auth.verifier, token);
  if (!verified) return { ok: false, wwwAuthenticate: `${challenge}, error="invalid_token"` };
  return { ok: true, subject: verified.subject };
}

/** Which challenge style a signed-out account tool call gets (see MixedAuthConfig.challenge). */
export function challengeStyle(auth: AuthConfig, req: IncomingMessage): "http" | "tool" {
  if (auth.mode !== "mixed") return "http";
  const style = auth.challenge ?? "auto";
  if (style !== "auto") return style;
  const ua = req.headers["user-agent"] ?? "";
  return /^openai-mcp\//i.test(ua) ? "tool" : "http";
}

/** Names of the tools a JSON-RPC message (or batch) calls. */
export function calledTools(body: unknown): string[] {
  const messages = Array.isArray(body) ? body : [body];
  const names: string[] = [];
  for (const msg of messages) {
    if (msg && typeof msg === "object" && (msg as { method?: unknown }).method === "tools/call") {
      const name = (msg as { params?: { name?: unknown } }).params?.name;
      if (typeof name === "string") names.push(name);
    }
  }
  return names;
}
