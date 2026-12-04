# @agent-ready/server

Read-only remote MCP server for the catalogue (spec 02). It uses Streamable
HTTP, runs stateless, and exposes four catalogue tools defined by the frozen
schemas in `/contracts/tools`. With the demo sign-in on (`AUTH_MODE=demo`, spec
05) it also serves three account tools for fictional shoppers.

```sh
pnpm dev                       # http://127.0.0.1:3000/mcp, health at /healthz
PORT=8080 HOST=0.0.0.0 pnpm dev
```

## Tools

| Tool                   | Title                | readOnlyHint | `_meta.ui.resourceUri`      |
| ---------------------- | -------------------- | ------------ | --------------------------- |
| `search_products`      | Search products      | true         | `ui://catalog/product-list` |
| `get_product`          | Get product details  | true         | `ui://catalog/product-card` |
| `check_availability`   | Check availability   | true         |                             |
| `get_shipping_options` | Get shipping options | true         |                             |
| `get_my_orders`        | Get my orders        | true         | sign-in only                |
| `get_my_sizes`         | Get my saved sizes   | true         | sign-in only                |
| `request_exchange`     | Request an exchange  | false        | sign-in only, simulated     |

The account tools are listed only when sign-in is configured. Each tool then
carries `securitySchemes` (`noauth` or `oauth2` with scope `account`), at the
top level and in `_meta`, for ChatGPT. `request_exchange` checks the order,
the returns window (from the product's returns policy, on the shop's
Europe/London date) and stock, then returns a `DEMO-EXCH-…` reference derived
from the request. Nothing is stored or sent.

`tools/list` returns the contract files as they are: name, title, description,
annotations, `_meta`, input and output schema. Arguments are checked with Ajv
against the same input schema before any tool logic runs.

Each success result has `structuredContent` that matches the output schema,
plus the same JSON as a text block. Each failure has `isError: true`, no
`structuredContent`, and one text block holding a `contracts/error.schema.json`
object as JSON. Read it with `parseToolError()` from `@agent-ready/contracts`:

| Code                  | When                                                                       |
| --------------------- | -------------------------------------------------------------------------- |
| `INVALID_INPUT`       | Fails the input schema, unknown category, unknown tool                     |
| `NOT_FOUND`           | Unknown product id or SKU                                                  |
| `UNSUPPORTED_COUNTRY` | Store has no market for the country, or the product does not ship there   |
| `RATE_LIMITED`        | Client's token bucket is empty. `details.retry_after_seconds`              |
| `UNAUTHORIZED`        | HTTP 401 body for a missing (`oauth`) or invalid (`oauth`, `mixed`) token |
| `AUTH_REQUIRED`       | Account tool called signed out, in-band (see Auth); carries `_meta["mcp/www_authenticate"]` |
| `INTERNAL`            | Anything unexpected. A fixed message is returned; nothing about the cause |

Out of stock is an answer, not an error: `check_availability` returns
`available: false` with `reason` set to `OUT_OF_STOCK` or `INSUFFICIENT_STOCK`.

## UI resources (spec 04)

The server also serves the two MCP Apps views from `packages/ui` as
resources, so hosts that support MCP Apps can render results as cards:

| URI                         | Shown for         |
| --------------------------- | ----------------- |
| `ui://catalog/product-list` | `search_products` |
| `ui://catalog/product-card` | `get_product`     |

`resources/list` and `resources/read` return them with
`mimeType: text/html;profile=mcp-app`. Each one declares the catalogue's image
origins as `_meta.ui.csp.resourceDomains`, because the UI loads images and
nothing else. By default the origins are worked out from the items'
`image_url` values; set `ui.imageDomains` in `createServer` to override them.
`ui: false` turns the resources off.

`pnpm dev` builds the UI first. If you call `createServer` yourself, run
`pnpm --filter @agent-ready/ui build` first, or `resources/read` returns
"UI resource is not built on this server". Resource reads are not
rate-limited; only `tools/call` is.

## Ranking

`search_products` scores each item by keyword match. The function and its
field weights are in [`src/ranking.ts`](src/ranking.ts):

- Every distinct query term adds the weight of the best field it appears in:
  title 3, tags 2, category 2, brand 1, attribute values 1, description 1.
- Terms are lower-cased whole words. Stop words and single letters are
  dropped, and a plural "s" is stripped.
- Items that score 0 are not returned. Ties break by product id.
- Filters only include or exclude items: `category`, `max_price` (compared
  with the lowest variant price), `in_stock_only` and `ship_to_country`.
- Stock never changes the score. Whether it should is an open question for
  Taylor.

Currency comes from `filters.currency`, else the market currency for
`ship_to_country`, else GBP, as the contract says.

## Configuration

`pnpm dev` reads environment variables. The table in
[`src/config.ts`](src/config.ts) lists them all:

| Variable                                         | Default            |
| ------------------------------------------------ | ------------------ |
| `PORT`, `HOST`                                   | `3000`, `127.0.0.1` |
| `AUTH_MODE` (`none`, `demo`)                     | `none`             |
| `PUBLIC_URL`, `AUTH_CHALLENGE` (with `demo`)     | none, `auto`       |
| `DEMO_AUTH_SIGNING_JWK`, `DEMO_AUTH_COOKIE_KEYS` (secrets) | generated at start |
| `RATE_LIMIT_CAPACITY`, `RATE_LIMIT_REFILL_PER_SEC` | `30`, `1`          |
| `RATE_LIMIT_DISABLED`, `TRUST_PROXY`             | `false`            |
| `CLIENT_IP_HEADER` (with `TRUST_PROXY`)          | not set            |
| `CATALOG_FORMAT` (`native`, `acp`, `shopify`)    | `native`           |
| `CATALOG_PATH`, `CATALOG_STORE_PATH`             | Northfield fixture |

Serve the sample Shopify export instead of the fixture:

```sh
CATALOG_FORMAT=shopify CATALOG_PATH=fixtures/samples/shopify-products.csv \
  CATALOG_STORE_PATH=fixtures/samples/store.json pnpm dev
```

(`pnpm dev` runs in `apps/server`, so pass absolute paths or `../../fixtures/...`.)

### Rate limiting

Each client gets a token bucket, and each `tools/call` takes one token.
Listing tools and `/healthz` take none. By default a client can make a burst
of 30 calls and then 1 call per second, and up to 10,000 clients are tracked
in memory. These defaults are starting values for a demo and have not been
tuned against real traffic.

With the demo sign-in on, requests to `/oauth/…` and the authorization
server's discovery documents have their own bucket per client address (60,
then one every two seconds; also untuned).

The client key is the bearer token's subject in `oauth` and `mixed` mode. Otherwise it is
the socket address, or the rightmost `X-Forwarded-For` entry when
`TRUST_PROXY=true`. That is the entry the proxy in front of the server
appended; entries to its left come from the client and are ignored, so they
cannot be used to get a fresh bucket. This assumes exactly one trusted proxy hop.

Some platforms put something other than the client in that rightmost slot.
On Fly.io it is the app's own IP, which would put every caller in one
bucket. For those platforms, set `CLIENT_IP_HEADER` to the header the
platform's proxy sets to the client address. On Fly.io that's
`fly-client-ip`, and `fly.toml` sets it. Keys stay in memory and are never
logged. The limiter runs
in one process, so several replicas would each keep their own buckets.

### Auth

- `none` (default): a public catalogue with no credentials.
- `mixed` (`AUTH_MODE=demo`, spec 05): lazy sign-in. Anyone can connect, list
  tools and call the catalogue tools. A `tools/call` for an account tool with
  no token gets HTTP 401 before the MCP SDK runs, with
  `WWW-Authenticate: Bearer resource_metadata="<origin>/.well-known/oauth-protected-resource/mcp", scope="account", error="invalid_token"`.
  That is what starts Claude's Connect card. For requests whose User-Agent
  starts with `openai-mcp/` (ChatGPT; `AUTH_CHALLENGE` overrides the guess)
  the call instead returns an `AUTH_REQUIRED` tool error carrying
  `_meta["mcp/www_authenticate"]`, which OpenAI documents for its linking UI.
  A request that carries a token always has it checked (signature, issuer,
  audience, expiry, scope), even for catalogue tools, so a stale token gets a
  401 and the client refreshes it. The server serves its protected resource
  metadata at `/.well-known/oauth-protected-resource` and `…/mcp`; the
  authorization server is `apps/auth`, on the same origin.
- `oauth`: an interface stub. Pass `auth: { mode: "oauth", verifier }` to
  `createServer`, where `verifier.verify(token)` resolves to `{ subject }` or
  `null`. Requests without a valid `Authorization: Bearer` token get a 401
  with a `WWW-Authenticate` challenge, including `resource_metadata` when
  `resourceMetadataUrl` is set. No OAuth provider ships with this repo, so
  `AUTH_MODE=oauth` in the environment fails at startup on purpose.

## Request log fields

Logs are JSON lines on stdout, with one line per HTTP request and one per tool
call. The fields below are the complete list. `LOG_FIELDS` in
`src/logging.ts` holds the same list, and a test fails if any other field
appears.

| Field          | Event        | Content                                                    |
| -------------- | ------------ | ---------------------------------------------------------- |
| `ts`           | both         | ISO 8601 time                                              |
| `event`        | both         | `http_request` or `tool_call`                              |
| `request_id`   | both         | Random UUID per HTTP request; links its tool-call lines    |
| `method`       | http_request | HTTP method                                                |
| `path`         | http_request | `/mcp`, `/healthz`, a discovery or `/oauth/…` route with ids removed, or `other` (other paths are not logged as typed) |
| `status`       | http_request | HTTP status code                                           |
| `duration_ms`  | both         | Time taken                                                 |
| `auth_mode`    | http_request | `none`, `oauth` or `mixed`                                 |
| `tool`         | tool_call    | Tool name, or `unknown`                                    |
| `outcome`      | tool_call    | `ok` or an error code                                      |
| `result_bytes` | tool_call    | Size of the serialized result                              |

The logs never contain IP addresses, user agents, tokens or subjects, MCP
session ids, or tool arguments. Search text and SKUs are left out because a
shopper can type anything into a query.

## In-process use (spec 03)

```ts
import { createServer } from "@agent-ready/server";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

const app = createServer({ rateLimit: false, logger: () => {} }); // catalog defaults to Northfield
const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
await app.createMcpServer().connect(serverSide);
const client = new Client({ name: "evals", version: "0" });
await client.connect(clientSide);

// Or skip MCP and call a tool directly, or start a real HTTP server on a free port:
await app.callTool("search_products", { query: "tent" });
const { url, close } = await app.listen(0);
```

`Client.callTool` returns error results normally (`isError: true`); pass the
result to `parseToolError()` to get the code and message.

## Result size

Claude's limit for one tool result is 25,000 tokens. The tests check that
every result's serialized JSON stays under 25,000 bytes, which also keeps it
under 25,000 tokens because every token covers at least one byte. The cases
include 20 search results and every product in the fixture.
