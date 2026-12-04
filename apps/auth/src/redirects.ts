/**
 * Where the demo authorization server may send an authorization code. Every client, whether it
 * registered with DCR or identified itself with a Client ID Metadata Document, can only use these.
 *
 * Sources, read 4 Dec 2026:
 * - Claude (claude.ai, Desktop, mobile, Cowork): https://claude.ai/api/mcp/auth_callback, and a
 *   loopback redirect on any port for Claude Code. https://claude.com/docs/connectors/building/authentication
 * - ChatGPT: https://chatgpt.com/connector_platform_oauth_redirect when the server returns `iss`
 *   (this one does), or https://chatgpt.com/connector/oauth/{callback_id}.
 *   https://developers.openai.com/plugins/build/auth
 * - MCP Inspector and other local tools: loopback, any port (RFC 8252 section 7.3).
 */
export const FIXED_REDIRECT_URIS: readonly string[] = [
  "https://claude.ai/api/mcp/auth_callback",
  "https://chatgpt.com/connector_platform_oauth_redirect",
];

const CHATGPT_CALLBACK = /^https:\/\/chatgpt\.com\/connector\/oauth\/[A-Za-z0-9_-]{1,128}$/;
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** True when `uri` is a loopback http(s) URL, on any port. */
export function isLoopbackRedirect(uri: string): boolean {
  const u = URL.parse(uri);
  if (!u) return false;
  return (u.protocol === "http:" || u.protocol === "https:") && LOOPBACK_HOSTS.has(u.hostname) && !u.username;
}

/** True when the demo may redirect to `uri`. Exact match except for the ChatGPT callback id and loopback ports. */
export function isAllowedRedirect(uri: string, extra: readonly string[] = []): boolean {
  if (FIXED_REDIRECT_URIS.includes(uri) || extra.includes(uri)) return true;
  if (CHATGPT_CALLBACK.test(uri)) return true;
  return isLoopbackRedirect(uri);
}

/**
 * RFC 8252 section 7.3: a loopback redirect matches a registered one on any port. oidc-provider
 * does this only for `application_type: native`; Claude's docs ask for it for every client
 * (Claude Code's metadata document lists http://localhost/callback), so the demo applies it to all.
 */
export function loopbackMatches(requested: string, registered: string): boolean {
  if (!isLoopbackRedirect(requested) || !isLoopbackRedirect(registered)) return false;
  const a = new URL(requested);
  const b = new URL(registered);
  return a.protocol === b.protocol && a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
}
