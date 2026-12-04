# @agent-ready/ui (spec 04, phase 2 spec 06)

Three MCP Apps resources, built with the official
[`@modelcontextprotocol/ext-apps`](https://github.com/modelcontextprotocol/ext-apps) SDK:

| Resource                    | Tool              | Shows                                                                                   |
| --------------------------- | ----------------- | --------------------------------------------------------------------------------------- |
| `ui://catalog/product-list` | `search_products` | Vertical list of up to 20 results: image, title, price, stock, "View on store".         |
| `ui://catalog/product-card` | `get_product`     | Variant picker (display only), price per variant, stock, shipping for a country, returns, "View on store", and a "Check availability" button. |
| `ui://catalog/basket`       | basket tools (pending, see below) | Basket lines grouped by kit role, editable quantities, warnings, delivery date, total against an optional budget with cheaper swaps, and "Go to checkout". |

### Phase 2 additions (spec 06)

| Where        | What the shopper can do                       | Bridge calls (tool name and arguments are tested)                         |
| ------------ | --------------------------------------------- | ------------------------------------------------------------------------- |
| Product list | Tick 2 or 3 results and press Compare         | `get_product` per id, `get_shipping_options` per default SKU, full-screen request where offered |
| Compare      | "Ask about these"                             | `ui/message` ("Compare A (id) and B (id). Which suits me best, and why?") |
| Compare      | Assistant opens it                            | App tool `show_compare({ ids })`, registered with `app.registerTool`      |
| Product card | Arrival dates and "Order within 3 h 20 min for Tue 8 Dec with Next day" | `get_shipping_options({ sku, ship_to_country })`          |
| Product card | "Find my size"                                | `recommend_size({ product_id, usual_uk_size })`, then `measurements` if it asks |
| Product card | "Add to basket"                               | `create_basket` (first time), `add_to_basket`, then `ui/update-model-context` with the new `basket_id` |
| Basket       | Change or remove a line                       | `update_basket_line` (0 removes)                                          |
| Basket       | Budget, over: cheaper in-stock swaps for the dearest kit role | `get_product`, `search_products` with `kit_role`, `in_stock_only`, `max_price`; swap = `add_to_basket` then `update_basket_line` 0 |
| Basket       | "Go to checkout"                              | `start_checkout`, then `openLink(checkout_url)`                           |

Everything degrades: without `serverTools` the ticks, size, basket and
budget controls are hidden; without `message` there is no "Ask about these";
without full screen the table stays inline and scrolls sideways; if
`get_shipping_options` returns no dates (before spec 02 lands) the card and
table show day ranges.

**Basket view: pending contract change.** The frozen contracts don't yet point
any basket tool at `ui://catalog/basket`, and `UI_RESOURCE_URIS` has no basket
entry. So the resource is built and readable (`PLANNED_UI_RESOURCES`,
`readUiResource`) but not listed. Once `_meta.ui.resourceUri:
"ui://catalog/basket"` is added to `get_basket`, `create_basket`,
`add_to_basket` and `update_basket_line` (and `basket` to `UI_RESOURCE_URIS`),
move the entry into `UI_RESOURCES`; a test fails on purpose when that happens.

**Prices** are still shown exactly as returned. The only amounts the views
work out are the gap between the basket total and the shopper's own budget
("over by", "to spare"), done in whole pence so nothing is rounded.

Each resource is one self-contained HTML file (script and CSS inlined). It
reads only the tool result's `structuredContent` and makes no network requests
except product images.

## Commands

```sh
pnpm --filter @agent-ready/ui build        # → packages/ui/dist/*.html
pnpm --filter @agent-ready/ui preview      # → http://127.0.0.1:4173/preview/
pnpm --filter @agent-ready/ui screenshots  # → packages/ui/screenshots/*.png
```

Preview query options: `?theme=dark`, `?product=nf-017`, `?currency=USD`,
`?locale=en-US`, `?view=list|card|basket`, `?compare=nf-010,nf-011` (host calls
the `show_compare` app tool), `?basket=kit|warnings|empty|expired`,
`?host=basic` (no messages, context updates or full screen).

The phase 2 tools in the preview (sizes, delivery dates, baskets, checkout)
are simplified mocks in `src/mock/northfield.ts`, not the server's logic
(specs 02 to 04 own that). Their outputs are checked against the spec 01
output schemas.

## How it works

- `src/apps/*.ts` run in the host's iframe. They connect with `App`, render on
  `ontoolresult`, follow the host theme (`applyDocumentTheme`,
  `applyHostStyleVariables`) and send "View on store" clicks through
  `app.openLink`.
- "Check availability" calls `app.callServerTool({ name: "check_availability" })`.
  The host forwards it to the MCP server. The button is hidden if the host
  does not advertise the `serverTools` capability.
- **Tool errors** (`isError: true`): the first content block's text is
  `JSON.stringify(ToolError)`, read with `parseToolError` from
  `@agent-ready/contracts/browser` (the browser-safe entry, with no Node
  built-ins). Anything unparseable shows a generic message.
- `src/views/*.ts` are pure functions that turn contract types into escaped
  HTML, so they are unit tested without a browser.
- `src/preview/` is a mock host built on the SDK's `AppBridge`. It loads each
  resource in a sandboxed iframe (`allow-scripts` only), sends mock results
  from `src/mock/northfield.ts` and answers `check_availability` from the
  fixture. The mock is not the server's logic.

### Display rules

- **Money** is shown as the returned decimal string plus currency code
  (`140.00 GBP`). Nothing is parsed, rounded or converted.
- **Currency on the card.** `get_product` returns every variant price in GBP,
  USD and EUR but has no market table. The card shows the price whose
  currency matches the shipping options for the selected country, and shows
  all prices if the product doesn't ship there.
- **Country on the card.** Defaults to the host locale's region (`en-US` → US)
  if the product ships there, else the first country listed in `shipping`.
- **Images.** Fixture `image_url`s point at the store's own origin
  (`dry-water-8759.fly.dev/photos/...`): studio photos for photographed
  products, a "Photography to come" image for the rest. Hosts may still block
  image origins by CSP, so a broken image is replaced with a neutral
  placeholder that keeps the same accessible name.

## Wiring into the server

`apps/server` already does this (see its README, "UI resources"). The notes
below explain how, for anyone wiring a different server.

`apps/server` uses `@modelcontextprotocol/sdk` **1.x**. The ext-apps helper
`registerAppResource` (`@modelcontextprotocol/ext-apps/server`) needs
`@modelcontextprotocol/server` **2.x**, so don't use it here. This package
exports plain data instead (`UI_RESOURCES`, `MCP_APP_MIME_TYPE`,
`listUiResources()`, `readUiResource()`), which a 1.x `Server` registers by
hand:

```ts
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { ListResourcesRequestSchema, ReadResourceRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { listUiResources, readUiResource } from "@agent-ready/ui";

const imageDomains = ["https://dry-water-8759.fly.dev"]; // the store's image origin(s)
const server = new Server(info, { capabilities: { tools: {}, resources: {} } });

server.setRequestHandler(ListResourcesRequestSchema, () => ({ resources: listUiResources({ imageDomains }) }));
// Throws for an unknown URI or an unbuilt dist/; map that to an MCP error.
server.setRequestHandler(ReadResourceRequestSchema, (req) => readUiResource(req.params.uri, { imageDomains }));
```

Each `resources/read` content item has `mimeType: "text/html;profile=mcp-app"`
(ext-apps 2.1.0's `RESOURCE_MIME_TYPE`), the self-contained HTML as `text`, and
`_meta.ui.csp.resourceDomains` set to `imageDomains`. Run
`pnpm --filter @agent-ready/ui build` first: `readUiResource` reads `dist/`.
The tool definitions in `/contracts` already point `_meta.ui.resourceUri` at
these URIs.

## Tests

- `test/view-model.test.ts`: money and delivery-day formatting, shipping
  countries, currency per country, price selection, locale → default country,
  default variant.
- `test/render.test.ts`: HTML escaping and the http(s)-only link check, the
  list (exact prices, stock, links, 20-result cap, empty state, hostile
  input), the card (prices in the country's currency, per-country shipping,
  hidden availability check without `serverTools`), availability messages
  and tool-error display.
- `test/contracts.test.ts`: mock outputs validate against the frozen output
  schemas, and resource URIs match the tools' `_meta.ui.resourceUri`.
- `test/browser.test.ts` (Chromium through Playwright): axe finds no serious
  or critical issues on the preview page and in both resources, in light and
  dark themes; the resource frames request nothing but images; the
  availability check goes through the bridge; keyboard selection works;
  transitions are off under reduced motion; a JSON-text tool error is shown;
  image fallback works.

## Screenshots

`screenshots/` holds preview screenshots from the local mock host (2076px
wide). They are **not** screenshots of a Claude or ChatGPT response, so they
don't meet the spec 05 directory rules yet.
