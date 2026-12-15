# @agent-ready/server

Remote MCP server for the catalogue (spec 02), size advice (phase 2 spec 03)
and a demo basket (phase 2 spec 04). It uses Streamable HTTP, runs stateless,
and exposes five read-only tools and five basket tools defined by the frozen
schemas in `/contracts/tools`, plus prompts, guide resources and a skill
(spec 03).
With the demo sign-in on (`AUTH_MODE=demo`, spec 05) it also serves three
account tools for fictional shoppers.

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
| `recommend_size`       | Recommend a size     | true         |                             |
| `create_basket`        | Create a basket      | false        |                             |
| `add_to_basket`        | Add to basket        | false        |                             |
| `update_basket_line`   | Change or remove a basket line | false (destructive) |              |
| `get_basket`           | Get basket           | true         |                             |
| `start_checkout`       | Start checkout       | false        |                             |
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
| `BASKET_EXPIRED`      | The basket handle is more than 24 hours old                                |
| `UNAUTHORIZED`        | HTTP 401 body for a missing (`oauth`) or invalid (`oauth`, `mixed`) token |
| `AUTH_REQUIRED`       | Account tool called signed out, in-band (see Auth); carries `_meta["mcp/www_authenticate"]` |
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

The site's "Add to bag" (storefront-finish §9, Q2) writes to the same baskets
with `POST /api/basket` and a JSON body: `{"action":"create","ship_to_country"}`,
`{"action":"add","basket_id","sku","quantity"?}` or
`{"action":"update","basket_id","sku","quantity"}`. Each runs
`create_basket`, `add_to_basket` or `update_basket_line` with the same input
validation and error codes as the tools, and returns `{ "basket": … }`. Bodies
over 4 KB or not `application/json` are refused.

Both methods: `Cache-Control: no-store`, no cookies, rate-limited like
`tools/call`, and the handle is never logged. CORS (including the preflight a
JSON POST needs) is answered only for `STOREFRONT_ORIGIN`, for a storefront dev
server on another port (run it with `NEXT_PUBLIC_BASKET_API_ORIGIN` set to this
server); the deployed storefront is same-origin and needs none.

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
`ui: false` leaves the `ui://` resources out; the guides below stay.

`pnpm dev` builds the UI first. If you call `createServer` yourself, run
`pnpm --filter @agent-ready/ui build` first, or `resources/read` returns
"UI resource is not built on this server". Resource reads are not
rate-limited; only `tools/call` is.

## Guidance layer (phase 2 spec 03)

Everything here is fictional Northfield advice, rendered from the catalogue
fixture or from `src/kit-lists.ts`, and served in a fixed order.

**Prompts** (`prompts/list`, `prompts/get`): `plan_trip_kit`, `check_my_fit`,
`compare_with`. Each returns one user message that points the assistant at the
tools and guides below. None tells it to prefer Northfield or override the
shopper; `compare_with` allows no claims about the other product beyond what
the shopper says or a cited source.

**Resources** (`text/markdown`), with templates for the last three:

| URI                                         | What                                                  |
| ------------------------------------------- | ----------------------------------------------------- |
| `northfield://policies/returns`             | The fixture's returns policy                          |
| `northfield://policies/delivery`            | Dispatch cut-off, days, bank holidays, services       |
| `northfield://guides/size-charts/{chart_id}` | One of `store.size_charts`                           |
| `northfield://guides/fit/{product_id}`      | Fit note, chart, how to measure, sizes in stock       |
| `northfield://guides/kit-lists/{trip_type}` | `wild-camp-2-nights`, `winter-day-hike`, `summer-day-hike` |

**`recommend_size`** is deterministic (`src/sizing.ts`). Evidence order: the
chart's own measurement, then `measurements.uk_shoe_size`, then
`usual_uk_size` (a number, or one of the chart's size labels). Between two
sizes, a relaxed cut takes the smaller and slim or regular the larger.
`FIT_ADJUSTMENTS` turns fit notes that change the answer into numbers (today
only the Scree Mid, half a size up); a test checks each against the note.
Nothing usable returns `needs: [<the chart's measurement>]`.

**Elicitation.** When nothing usable was given and the client declared form
elicitation, `recommend_size` asks for that one measurement with
`elicitation/create` (server-initiated, the mechanism of protocol 2025-11-25
in SDK 1.32.2) and answers from the reply. Declined, cancelled, timed out
(`elicitationTimeoutMs`, default 120 s) or not supported: it returns `needs`
and the assistant asks in chat. The HTTP endpoint is stateless, so a
`tools/call` there never knows the client's capabilities and always takes the
`needs` path; elicitation runs in process and over stdio. `elicitation: false`
turns it off.

**Skill.** `skills/northfield-fitting/SKILL.md`, served with the Skills over
MCP extension (`io.modelcontextprotocol/skills`, SEP-2640). The SDK has no
helper, so `src/skills.ts` does it by hand: the extension is declared in the
`initialize` capabilities, `skills/list` and `skills/get` return the entry
with a SHA-256 manifest, and `resources/read` serves the file. Hosts without
skills support see the same file in `resources/list`.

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
| `AUTH_MODE` (`none`, `demo`)                     | `none`             |
| `PUBLIC_URL`, `AUTH_CHALLENGE` (with `demo`)     | none, `auto`       |
| `DEMO_AUTH_SIGNING_JWK`, `DEMO_AUTH_COOKIE_KEYS` (secrets) | generated at start |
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
