# @agent-ready/auth

Demo authorization server for the Northfield demo (phase 2, spec 05). It lets a
shopper sign in as one of two fictional accounts, **Alex Demo** or **Sam Demo**,
so Claude and ChatGPT can call the account tools. There are no passwords, and
no other account can be created.

It runs inside the MCP server's process, on the same origin, when
`AUTH_MODE=demo` (see `apps/server/src/demo-auth.ts`).

## Library

[`oidc-provider`](https://github.com/panva/node-oidc-provider) (panva, OpenID
Certified, MIT) does the OAuth work. Justification: it implements everything
the two hosts need (PKCE S256, DCR, Client ID Metadata Documents, resource
indicators with JWT access tokens, refresh token rotation, RFC 9207 `iss`),
so this package only adds the demo's policy. `jose`, by the same author and
already in the tree through the MCP SDK, verifies access tokens.

## Endpoints

| Path | What |
| --- | --- |
| `/.well-known/oauth-authorization-server`, `/.well-known/openid-configuration` | Authorization server metadata (same document) |
| `/oauth/authorize` | Authorization endpoint. Only allow-listed redirect URIs (below) |
| `/oauth/interaction/:uid` | The sign-in page |
| `/oauth/token` | Code and refresh token exchange (form-encoded) |
| `/oauth/register` | Dynamic Client Registration |
| `/oauth/jwks`, `/oauth/revoke` | Public keys; token revocation |

The MCP server serves the protected resource metadata
(`/.well-known/oauth-protected-resource` and `…/mcp`).

## Policy

- **Redirect URIs** (`src/redirects.ts`): `https://claude.ai/api/mcp/auth_callback`,
  `https://chatgpt.com/connector_platform_oauth_redirect`,
  `https://chatgpt.com/connector/oauth/{id}`, and loopback on any port (Claude
  Code, MCP Inspector). Anything else is refused at `/oauth/authorize`, even for
  a registered client.
- **Clients**: DCR (Claude falls back to it) or a Client ID Metadata Document
  (`client_id` is an https URL). The sign-in page names a CIMD client by its
  URL's host, and a DCR client by its self-declared name, marked as not checked.
- **Tokens**: access tokens are ES256 JWTs (`typ: at+jwt`) for the MCP URL,
  15 minutes, scope `account`, subject = demo account id. No names or emails.
  Refresh tokens last 7 days and rotate on use.
- **State is in memory.** A restart or a second machine loses clients, codes and
  refresh tokens; shoppers sign in again. Set `DEMO_AUTH_SIGNING_JWK` (a
  private EC P-256 JWK, as a platform secret) so access tokens survive a restart.
