# @agent-ready/ui (spec 04)

Two MCP Apps resources, built with the official
[`@modelcontextprotocol/ext-apps`](https://github.com/modelcontextprotocol/ext-apps) SDK:

| Resource                    | Tool              | Shows                                                                                   |
| --------------------------- | ----------------- | --------------------------------------------------------------------------------------- |
| `ui://catalog/product-list` | `search_products` | Vertical list of up to 20 results: image, title, price, stock, "View on store".         |
| `ui://catalog/product-card` | `get_product`     | Variant picker (display only), price per variant, stock, shipping for a country, returns, "View on store", and a "Check availability" button. |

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
`?locale=en-US`, `?view=list|card`.

## How it works

- `src/apps/*.ts` run in the host's iframe. They connect with `App`, render on
  `ontoolresult`, follow the host theme (`applyDocumentTheme`,
  `applyHostStyleVariables`) and send "View on store" clicks through
  `app.openLink`.
- "Check availability" calls `app.callServerTool({ name: "check_availability" })`.
  The host forwards it to the MCP server. The button is hidden if the host
  does not advertise the `serverTools` capability.
- **Tool errors** (`isError: true`) are read from the text content, whose
  text is `JSON.stringify(ToolError)` (`src/lib/tool-error.ts`). Results with
  the ToolError in `structuredContent` (servers built before that contract
  change) are accepted as a fallback; anything unparseable shows a generic
  message. TODO: switch to `parseToolError` from `@agent-ready/contracts`
  once it exists.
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
- **Images.** Fixture `image_url`s point at `northfield.example`, which never
  resolves, and hosts may block image origins by CSP. A broken image is
  replaced with a neutral placeholder that keeps the same accessible name.

## Wiring into the server (spec 02)

```ts
import { registerAppResource } from "@modelcontextprotocol/ext-apps/server";
import { readUiResource, UI_RESOURCES } from "@agent-ready/ui";

for (const r of UI_RESOURCES) {
  registerAppResource(server, r.name, r.uri, { description: r.description }, async () =>
    readUiResource(r.uri, { imageDomains: ["https://northfield.example"] }),
  );
}
```

Run `build` first: `readUiResource` reads `dist/` and throws a clear error if
it has not been built. The tool definitions in `/contracts` already point
`_meta.ui.resourceUri` at these URIs.

## Tests

- `test/view-model.test.ts`, `test/render.test.ts`: formatting, currency
  choice, escaping, the 20-result cap, availability messages.
- `test/contracts.test.ts`: mock outputs validate against the frozen output
  schemas, and resource URIs match the tools' `_meta.ui.resourceUri`.
- `test/browser.test.ts` (Chromium through Playwright): axe finds no serious
  or critical issues on the preview page and in both resources, in light and
  dark themes; the resource frames request nothing but images; the
  availability check goes through the bridge; keyboard selection works; image
  fallback works.

## Screenshots

`screenshots/` holds preview screenshots from the local mock host (2076px
wide). They are **not** screenshots of a Claude or ChatGPT response, so they
don't meet the spec 05 directory rules yet.
