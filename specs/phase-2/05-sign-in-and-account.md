# Phase 2, spec 05: sign-in and account

Project: Agent-ready catalogue server
Status: approved by Taylor, 3 Dec 2026, with the recommended options. Nothing built yet.
Branch: `phase2/05-sign-in`

## Goal

Show level 4 ("personal"): browse anonymously, sign in only when the shopper
asks something that needs their account, then use saved sizes and past orders,
including an exchange instead of a refund ("swap, don't refund" gem). Uses
fictional demo accounts only.

## Scope

- **Lazy (mixed) authentication.** Catalogue, guidance and basket tools stay
  public. `get_my_orders`, `get_my_sizes` and `request_exchange` need a token.
  - Claude: protected calls are refused with HTTP 401 and a
    `WWW-Authenticate` header pointing at protected resource metadata, so
    Claude shows its inline Connect card and retries the call after sign-in
    ([Anthropic lazy authentication](https://claude.com/docs/connectors/building/lazy-authentication.md)).
  - ChatGPT: per-tool `securitySchemes` with `noauth` on public tools and
    `oauth2` on account tools ([OpenAI auth guide](https://developers.openai.com/plugins/build/auth)).
- **Demo authorization server** (recommended; open question 1) in a new
  `apps/auth`, built on a maintained OAuth library with a one-line
  justification in the PR. Requirements from the two hosts' docs:
  OAuth 2.1 with PKCE `S256`; protected resource metadata; authorization
  server metadata; Dynamic Client Registration (Claude registers this way) and
  Client ID Metadata Documents (OpenAI's preferred method); `iss` in
  authorization responses; refresh tokens; allowed redirect URIs for Claude
  (`https://claude.ai/api/mcp/auth_callback`), ChatGPT (from OpenAI's current
  docs, checked at build time) and loopback for MCP Inspector and Claude Code.
- **Sign-in page**: "Sign in as Alex Demo" or "Sam Demo", with no passwords
  and a banner that this is a fictional demo. No other accounts can be created.
- **Account tools** (contracts from 01), reading `demo-accounts.json`:
  - `get_my_orders`: orders with dates, lines and status.
  - `get_my_sizes`: saved sizes per size chart.
  - `request_exchange(order_id, sku, new_sku, reason)`: checks the item is in
    the order and inside the returns window (on the injectable clock from 02),
    checks stock of `new_sku`, and returns a simulated reference
    (`DEMO-EXCH-...`). Nothing is stored or sent. Uses `recommend_size` from 03
    to suggest `new_sku` when the reason is fit.
- **Server token check**: every protected call verifies signature, audience
  and expiry; failures return 401, never a tool result with data. Implements the
  existing `TokenVerifier` interface in `apps/server/src/auth.ts`.
- **Logs**: the subject id only; no names or emails.

## Out of scope

Real identity providers for clients, passwords, account creation, real email,
saved baskets, loyalty prices (a later phase).

## Interfaces it depends on

Contracts and demo accounts from 01; clock from 02 (stub if not merged);
`recommend_size` contract from 03.

## Done criteria

1. Full OAuth flow passes in MCP Inspector, including refresh.
2. Tests: public tools work with no token; protected tools return 401 with the
   right header; wrong-audience and expired tokens rejected; exchange outside
   the window refused with a clear message.
3. Manual run in Claude as a custom connector: ask "what boots did I buy?",
   sign in from the Connect card, and see the call retry. Screenshot in the PR.
4. Docs note for 08: what personal data would flow in a real deployment.

## Open questions for Taylor

Decided 3 Dec 2026: demo authorization server inside the repo.

1. Demo authorization server inside the repo (recommended: no third-party
   account, fake users only, fully under our control), or a hosted identity
   provider? Hosted is closer to what a client would use but needs an account
   and a check that it supports both DCR and CIMD.
