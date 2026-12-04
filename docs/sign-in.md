# Demo sign-in and account tools (spec 05)

> Note for spec 08 (docs and privacy policy). Written from the code on
> 4 Dec 2026. Nothing here is deployed; `fly.toml` still runs `AUTH_MODE=none`.

## What it shows

Level 4 ("personal"): a shopper browses the catalogue signed out, asks
something that needs their account ("what boots did I buy?"), signs in from
the assistant's prompt, and the same call carries on with their orders,
saved sizes, and a simulated exchange ("swap, don't refund").

## How it works

1. Catalogue tools answer anyone. `get_my_orders`, `get_my_sizes` and
   `request_exchange` need a token.
2. Signed out, an account tool call gets HTTP 401 with
   `WWW-Authenticate: Bearer resource_metadata=…, scope="account"`. Claude
   shows its Connect card on this
   ([Anthropic, lazy authentication](https://claude.com/docs/connectors/building/lazy-authentication.md)).
   ChatGPT is sent an in-band tool error with `_meta["mcp/www_authenticate"]`
   instead, which is what [OpenAI's auth guide](https://developers.openai.com/plugins/build/auth)
   asks for; it is picked by User-Agent (`openai-mcp/…`). **Unverified**: not
   yet tried in ChatGPT (open choice 6).
3. The assistant finds the demo authorization server (`apps/auth`) from the
   metadata, registers (DCR) or presents its Client ID Metadata Document, and
   opens the sign-in page. The shopper picks Alex Demo or Sam Demo.
4. The assistant gets a 15-minute access token and a rotating refresh token,
   and retries the call.

Run it locally:

```sh
AUTH_MODE=demo PUBLIC_URL=http://127.0.0.1:3000 pnpm dev
```

Claude reaches custom connectors from Anthropic's servers, so trying it in
Claude needs a public https URL (a tunnel or a deploy), with `PUBLIC_URL` set
to that origin.

## Personal data: the demo

The demo holds **no real personal data**. The two accounts are fictional
(`fixtures/northfield/demo-accounts.json`, `@example.com` addresses).

| Data | Where it goes |
| --- | --- |
| Account id (`demo-alex`) | Access token subject; in memory in the authorization server |
| Display name | The sign-in page only. Never in tokens, tool results or logs |
| Email | Nowhere: read from the fixture, never used |
| Orders, saved sizes | Tool results, so the assistant (Anthropic or OpenAI) receives them |
| `request_exchange` reason and note | Used to answer, then discarded; the note is not read or logged |
| Cookies | Sign-in sets `_interaction`, `_interaction_resume` and `_session` (signed, http-only, `SameSite=Lax`), on `/oauth/…` paths and `/`; up to 1 hour |
| Logs | Same fields as before. Paths under `/oauth` are logged without ids. No tokens, subjects, names or emails (tested) |

## Personal data: a real deployment

For a real shop, the same flow would carry real personal data. Points for the
privacy policy and a DPIA screen, to be confirmed by the operator:

- **Identity.** A real identity provider (the shop's own login) would hold
  name, email, password or social login, and sign-in history. The MCP server
  should still see only a stable subject id.
- **Order history and addresses.** `get_my_orders` would return real orders.
  Delivery addresses are not in the contract today; adding them would send
  them to the assistant on every call, so keep them out unless a tool needs
  them.
- **Sizes and measurements.** Saved sizes, and measurements if spec 03's
  `recommend_size` stores them, describe a person's body. Check whether any
  could count as health data, and keep them optional.
- **Free text.** The exchange `note` can hold anything the shopper types.
- **The assistant as a recipient.** Tool results go to Anthropic or OpenAI
  under their own terms. The policy needs to say so, and the roles
  (controller, processor, independent controller) need confirming.
- **Cookies.** The sign-in cookies are set only to complete a sign-in the
  shopper asked for. Check whether that meets the strictly-necessary
  exemption in PECR (UK) and the ePrivacy rules (EU), and update the draft
  policy's "sets no cookies" line, which is only true with sign-in off.
- **Storage and retention.** The demo keeps clients, codes and refresh tokens
  in memory only. A real deployment needs a store, a retention period for
  refresh tokens (demo: 7 days) and a way to revoke them.
- **Transfers.** Hosting region (Fly.io `cdg`), the identity provider's
  region, and the assistants' regions.
