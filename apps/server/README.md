# @agent-ready/server

Remote MCP server for the catalogue (spec 02) and a demo basket (phase 2,
spec 04). It uses Streamable HTTP, runs stateless, and exposes four read-only
catalogue tools and five basket tools, defined by the frozen schemas in
`/contracts/tools`.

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
| `create_basket`        | Create a basket      | false        |                             |
| `add_to_basket`        | Add to basket        | false        |                             |
| `update_basket_line`   | Change or remove a basket line | false (destructive) |              |
| `get_basket`           | Get basket           | true         |                             |
| `start_checkout`       | Start checkout       | false        |                             |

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
| `BASKET_EXPIRED`      | The basket handle is more than 24 hours old                                |
| `UNAUTHORIZED`        | `oauth` mode only: HTTP 401 with a `WWW-Authenticate: Bearer` challenge    |
| `INTERNAL`            | Anything unexpected. A fixed message is returned; nothing about the cause |

Out of stock is an answer, not an error: `check_availability` returns
`available: false` with `reason` set to `OUT_OF_STOCK` or `INSUFFICIENT_STOCK`.

## Basket and checkout handoff (phase 2, spec 04)

There is no database. `basket_id` is a signed handle, `nfb1.<payload>.<signature>`:
base64url JSON holding SKUs, quantities, ship-to country, an optional
arrive-by date and the creation time, signed with HMAC-SHA256 and
`BASKET_SECRET`. Every change returns a new handle; the latest one is the
basket. Prices, stock and delivery are re-read from the catalogue on every
call, so the handle never carries a price. A handle that has been changed or
signed with another secret is `INVALID_INPUT`; one older than 24 hours is
`BASKET_EXPIRED`. Limits: 20 lines, 1 to 10 of each, 2,048 characters.

Out of stock is still an answer: the line is added with an `OUT_OF_STOCK` or
`INSUFFICIENT_STOCK` warning. An item that does not ship to the basket's
country is refused with `UNSUPPORTED_COUNTRY`.

Shipping is a demo rule: the basket ships as one parcel, by a service every
line's product offers to the country, at the highest of their prices for it,
arriving when the slowest would. The basket shows the cheapest such service;
with `arrive_by`, the cheapest that arrives in time, or the cheapest overall
plus a `MISSES_ARRIVE_BY` warning. Dates come from spec 02's `estimateArrival`
(`@agent-ready/catalog-core`) on the server's clock, so `CLOCK_FIXED` pins them.

`start_checkout` returns `<store base_url>/checkout?basket=<basket_id>` and a
note that no order is placed and no payment is taken. The storefront's
checkout page reads the basket from `GET /api/basket?basket=<basket_id>`:
JSON `{ "basket": … }` (the same object as `get_basket`), or 400 with
`{ "error": { code, message } }` for a missing, bad or expired handle.
`Cache-Control: no-store`, GET only, rate-limited like `tools/call`, and the
handle is never logged. It sends `Access-Control-Allow-Origin` only to
`STOREFRONT_ORIGIN`, for a storefront dev server on another port; the
deployed storefront is same-origin and needs none.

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
  with the lowest variant price), `in_stock_only`, `ship_to_country`,
  `arrive_by`, `compatible_with` and `kit_role` (see below).
- Stock never changes the score. Whether it should is an open question for
  Taylor.

Currency comes from `filters.currency`, else the market currency for
`ship_to_country`, else GBP, as the contract says.

## Delivery dates and compatibility (phase 2, spec 02)

`estimateArrival()` in
[`packages/catalog-core/src/arrival.ts`](../../packages/catalog-core/src/arrival.ts)
turns a shipping option's `min_days`/`max_days` into dates, using the store's
`dispatch` rules and built-in `Intl` for the Europe/London time zone:

- Orders before the cut-off (14:00 UK time for Northfield) on a dispatch day
  ship that day, otherwise on the next dispatch day. Weekends and the listed
  England and Wales bank holidays are not dispatch days.
- Delivery days are business days after dispatch. They skip weekends for every
  country, and the bank holidays for GB deliveries only.
- `get_shipping_options` adds `estimated_arrival` and `order_within` (the
  cut-off for that dispatch day, with its UTC offset) to every option.

`search_products` filters:

- `arrive_by` (needs `ship_to_country`): keeps a product only if it has an
  in-stock variant and a shipping option whose `latest` date is on or before
  the date. Each result's `delivery` names the fastest such option. A date in
  the past is `INVALID_INPUT`. A date nothing can meet is an empty result plus
  a second text block saying the soonest date a match could arrive.
- `compatible_with`: products whose `compatibility.provides` meets a
  `requires` of the given product, or the reverse. Never the product itself.
- `kit_role`: exact match.

`CLOCK_FIXED=2026-12-07T10:00:00Z` (any ISO instant) pins "now" for tests and
evals, and only then does `get_shipping_options` honour `order_date`. Off by
default.

## Configuration

`pnpm dev` reads environment variables. The table in
[`src/config.ts`](src/config.ts) lists them all:

| Variable                                         | Default            |
| ------------------------------------------------ | ------------------ |
| `PORT`, `HOST`                                   | `3000`, `127.0.0.1` |
| `AUTH_MODE`                                      | `none`             |
| `RATE_LIMIT_CAPACITY`, `RATE_LIMIT_REFILL_PER_SEC` | `30`, `1`          |
| `RATE_LIMIT_DISABLED`, `TRUST_PROXY`             | `false`            |
| `CLIENT_IP_HEADER` (with `TRUST_PROXY`)          | not set            |
| `CATALOG_FORMAT` (`native`, `acp`, `shopify`)    | `native`           |
| `CATALOG_PATH`, `CATALOG_STORE_PATH`             | Northfield fixture |
| `CLOCK_FIXED` (tests and evals only)             | not set            |
| `BASKET_SECRET` (secret, 32+ characters)         | random per process |
| `STOREFRONT_ORIGIN`                              | not set            |

Without `BASKET_SECRET` the server makes a random one at startup and says so
on stderr: baskets then stop working when the process restarts (on Fly.io,
whenever an idle machine is stopped). Set it with `fly secrets set
BASKET_SECRET=…` before deploying, never in `fly.toml`.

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

The client key is the bearer token's subject in `oauth` mode. Otherwise it is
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
| `path`         | http_request | `/mcp`, `/healthz`, or `other` (other paths are not logged as typed) |
| `status`       | http_request | HTTP status code                                           |
| `duration_ms`  | both         | Time taken                                                 |
| `auth_mode`    | http_request | `none` or `oauth`                                          |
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
