import type { IncomingMessage } from "node:http";

/**
 * Auth mode switch.
 *
 * - `none` (default): public catalogue. No credentials; clients are told apart
 *   for rate limiting by network address only.
 * - `oauth`: an interface stub for OAuth 2.0 bearer tokens. The server checks
 *   for `Authorization: Bearer <token>` and asks a `TokenVerifier` whether the
 *   token is valid. No verifier or OAuth provider ships with this repo (out of
 *   scope for spec 02); whoever deploys with `oauth` supplies one.
 */
export type AuthConfig = { mode: "none" } | { mode: "oauth"; verifier: TokenVerifier; resourceMetadataUrl?: string };

export type AuthMode = AuthConfig["mode"];

export interface TokenVerifier {
  /** Resolve a bearer token to a stable subject, or null if it is not valid. */
  verify(token: string): Promise<{ subject: string } | null>;
}

export type AuthOutcome = { ok: true; subject: string | undefined } | { ok: false; wwwAuthenticate: string };

export async function authenticate(auth: AuthConfig, req: IncomingMessage): Promise<AuthOutcome> {
  if (auth.mode === "none") return { ok: true, subject: undefined };
  const challenge = auth.resourceMetadataUrl
    ? `Bearer resource_metadata="${auth.resourceMetadataUrl}"`
    : 'Bearer realm="catalogue"';
  const header = req.headers.authorization ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match?.[1]) return { ok: false, wwwAuthenticate: challenge };
  try {
    const verified = await auth.verifier.verify(match[1]);
    if (!verified) return { ok: false, wwwAuthenticate: `${challenge}, error="invalid_token"` };
    return { ok: true, subject: verified.subject };
  } catch {
    return { ok: false, wwwAuthenticate: `${challenge}, error="invalid_token"` };
  }
}
