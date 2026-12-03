# Privacy policy (DRAFT)

> **Draft, not legal advice.** Written from what the code does on 3 Dec 2026,
> for review before use. Items in **[brackets]** must be filled in or
> confirmed by the owner. It covers the five areas Anthropic's
> [submission guide](https://claude.com/docs/connectors/building/submission.md)
> lists: data collection, usage and storage, third-party sharing, retention,
> and contact. It names the actual log fields from
> [`apps/server/README.md`](../apps/server/README.md#request-log-fields).

**Service:** Northfield catalogue demo: a demo storefront website at
`https://dry-water-8759.fly.dev`, and a read-only catalogue server for AI
assistants (an MCP server) at `https://dry-water-8759.fly.dev/mcp`. Both are
served by the same app.
**Operator:** [operator name]. **Last updated:** [date of publication].

The catalogue is for **Northfield Outdoor, a fictional store**. No real
products are sold, and the service can't place orders, take payments or
create accounts.

## 1. What we collect

The service has no accounts and no sign-in. **The website sets no cookies,
stores nothing in your browser, and loads nothing from any other site** (no
analytics, trackers, ads, or third-party fonts or scripts). The country you
choose for prices is kept in the page address (for example `?m=US`), not
stored. Site search runs entirely in your browser: your search text is never
sent to the server.

The "Try the MCP" panel on the website sends one of four fixed example
questions to the catalogue server when you pick one; it sends nothing you
type. Its "Use it in your assistant" buttons copy text to your clipboard and
open Claude's or ChatGPT's own page in a new tab; what happens there is
covered by that provider's policy. When an assistant such as Claude
calls one of its tools, the request includes the tool's arguments: search
text, a product id or SKU, a quantity, and a country code. The service uses
these only to answer that request.

For each request, the service writes one line to its operational log with
these fields and no others:

| Field | What it holds |
| --- | --- |
| `ts` | Time of the request |
| `event` | `http_request` or `tool_call` |
| `request_id` | A random ID generated per request, to link its log lines |
| `method`, `path`, `status` | HTTP method; the path (`/mcp`, `/healthz`, or a page or file the website actually serves, such as `/products/nf-001`; anything else is logged as `other`, and query strings are never logged); and the response code |
| `duration_ms` | How long the request took |
| `auth_mode` | Always `none` for this service |
| `tool`, `outcome` | Which tool was called, and `ok` or an error code |
| `result_bytes` | The size of the response |

**The log never contains** IP addresses, user agents, tool arguments (so no
search text, product IDs or countries), or any account or session identifier.
A test in the codebase fails if any other field appears.

To limit request rates (for tool calls and for website requests separately),
the service keeps the caller's IP address in memory.
It's never written to the log or to disk. All of it is dropped when the server
stops, which happens whenever the service is idle. Once more than 10,000
callers are being tracked, the least recently seen ones are dropped.

## 2. How we use and store it

- **Tool arguments:** used only to answer the request, then discarded.
- **Log lines:** used to run and debug the service. They're stored by the
  hosting provider's logging system (see section 3).
- **IP addresses:** used only for rate limiting, in memory, as described
  above.

We don't sell data, build profiles, use it for advertising, or use it to
train models.

## 3. Third parties

- **Hosting: Fly.io.** The service runs on Fly.io, in the Paris region
  (`cdg`). Fly.io's proxy handles incoming connections and Fly.io stores the
  log output. [Confirm and link Fly.io's privacy policy and data processing
  terms, including what its proxy records.]
- **The AI assistant you use**, for example Anthropic's Claude, sends the
  requests and receives the results. Its handling of your conversation is
  covered by that provider's own privacy policy, not this one.
- No other parties receive data from this service.

## 4. Retention

- Tool arguments aren't kept after the response is sent.
- In-memory rate-limit data is lost when the server stops.
- Log lines are kept for as long as Fly.io's log storage keeps them for this
  app. [Confirm Fly.io's log retention period for this plan.]

## 5. Contact

Questions about this policy or this service: **[privacy contact email]**.

## Changes

[How changes will be announced, for example "We'll update the date at the
top of this page."]
