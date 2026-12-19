# Agent-ready catalogue server

A read-only MCP server that lets AI assistants search a store's catalogue,
check stock and price, and get shipping options. Results can render as
product cards in hosts that support MCP Apps.

> **Fictional store.** All product data is for Northfield Outdoor, a store
> invented for this project. No real store, products or prices are involved.
> Product and image URLs point at the demo store on `dry-water-8759.fly.dev`;
> products not yet photographed show a "Photography to come" image. USD and EUR prices are GBP times a fixed multiplier, not real rates.

## Status

| Part                                                     | State                     | Spec                          |
| -------------------------------------------------------- | ------------------------- | ----------------------------- |
| Contracts, types, fixture, CI                            | Built                     | [01](specs/01-foundation.md)  |
| MCP server: four tools, ranking, errors, logs, `/healthz` | Built                    | [02](specs/02-server-core.md) |
| Feed adapters (ACP-style, Shopify-style)                 | Built                     | [02](specs/02-server-core.md) |
| Rate limiting (per-client token bucket)                  | Built, defaults not tuned | [02](specs/02-server-core.md) |
| `ui://` product list and product card                    | Built                     | [04](specs/04-ui.md)          |
| Evals harness: prompts, runner, grading, budget guard    | Built                     | [03](specs/03-evals.md)       |
| Tested as a Claude custom connector                      | Connected: the live demo answered tool calls as a Claude connector on 3 Dec 2026. A by-hand run of each tool is not recorded yet | 02, 04                        |
| Tested in ChatGPT developer mode                         | **Not done yet**          | 04                            |
| Hosting / public deployment                              | Live on Fly.io at [`dry-water-8759.fly.dev`](https://dry-water-8759.fly.dev/) ([guide](docs/deploy.md)) | 02 (open question 2)          |
| Real model eval run (Opus 5.5, Sonnet 5.5)               | Done, see Eval results    | 03                            |

The server is hosted on Fly.io and has answered tool calls as a Claude
connector (3 Dec 2026). It has not been run in ChatGPT. Evals have run on real
models through the API (see Eval results), with the server in process.

## Quick start

Needs Node 22.18 or later and pnpm 10 (see `package.json` and `.nvmrc`).

```sh
pnpm install
pnpm dev
```

`pnpm dev` builds the UI resources, then serves:

- MCP endpoint: `http://127.0.0.1:3000/mcp` (Streamable HTTP, stateless)
- Health check: `http://127.0.0.1:3000/healthz`

In a second terminal, check it's up:

```sh
curl -s http://127.0.0.1:3000/healthz
```

Call a tool. The server is stateless, so a single JSON-RPC request is enough:

```sh
curl -s http://127.0.0.1:3000/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_products","arguments":{"query":"tent","limit":2}}}'
```

The other three tools take the same request shape. Swap in one of these as
`params`:

```json
{"name":"get_product","arguments":{"id":"nf-001"}}
{"name":"check_availability","arguments":{"sku":"NF-001-S","quantity":1,"ship_to_country":"US"}}
{"name":"get_shipping_options","arguments":{"sku":"NF-001-S","ship_to_country":"GB"}}
```

Use `"method":"tools/list"` with no `params` to list the tools. To use the
server from an MCP client, point it at the `/mcp` URL above. Port, host,
catalogue source, rate limits and auth mode come from environment variables.
They are listed in [`apps/server/README.md`](apps/server/README.md#configuration).

Run the checks:

```sh
pnpm lint && pnpm typecheck && pnpm test
```

## Tools

All four tools are defined in [`contracts/tools/`](contracts/tools/), which is
frozen. The server returns those definitions unchanged from `tools/list`, and
this table is taken from the same files.

| Name                   | Title                | Required input                               | `readOnlyHint` | `destructiveHint` | `idempotentHint` | `openWorldHint` | UI resource                 |
| ---------------------- | -------------------- | -------------------------------------------- | -------------- | ----------------- | ---------------- | --------------- | --------------------------- |
| `search_products`      | Search products      | `query` (opt. `filters`, `limit` ≤20)        | `true`         | `false`           | `true`           | `false`         | `ui://catalog/product-list` |
| `get_product`          | Get product details  | `id`                                         | `true`         | `false`           | `true`           | `false`         | `ui://catalog/product-card` |
| `check_availability`   | Check availability   | `sku`, `quantity` (≤100), `ship_to_country`  | `true`         | `false`           | `true`           | `false`         | none                        |
| `get_shipping_options` | Get shipping options | `sku`, `ship_to_country`                     | `true`         | `false`           | `true`           | `false`         | none                        |

`search_products` filters: `category`, `max_price`, `currency`,
`in_stock_only`, `ship_to_country`, and from phase 2 `arrive_by`,
`compatible_with` and `kit_role`. `get_shipping_options` gives estimated
arrival dates. Ranking is a keyword score with fixed field
weights and no hidden boosting. The weights are in
[`apps/server/README.md`](apps/server/README.md#ranking).

**Errors** come back as `isError: true` with no `structuredContent`. Instead
there's one text block holding a `contracts/error.schema.json` object as JSON,
for example `{"error":{"code":"NOT_FOUND",...}}`. Read it with
`parseToolError()` from `@agent-ready/contracts`. The reason it isn't
`structuredContent` is in [`contracts/README.md`](contracts/README.md). Out of
stock is a normal answer (`available: false`), not an error.

## UI resources

[`packages/ui`](packages/ui/README.md) builds two MCP Apps views. Each is one
self-contained HTML file:

| URI                         | Rendered for      | Shows                                                                 |
| --------------------------- | ----------------- | --------------------------------------------------------------------- |
| `ui://catalog/product-list` | `search_products` | Up to 20 results: image, title, price, stock, "View on store".        |
| `ui://catalog/product-card` | `get_product`     | Variants, price per variant, stock, shipping, returns, "Check availability". |

How hosts get them: the tool definitions point at these URIs with
`_meta.ui.resourceUri`. A host that supports MCP Apps fetches the HTML with
`resources/read` (`mimeType: text/html;profile=mcp-app`) and renders it with
the tool result's `structuredContent`. Each resource declares the catalogue's
image origins in `_meta.ui.csp.resourceDomains`, because images are the only
thing it loads. The "Check availability" button asks the host to call
`check_availability`.

To see both views without an MCP host, run the local preview:

```sh
pnpm --filter @agent-ready/ui preview   # http://127.0.0.1:4173/preview/
```

![Product list, rendered by the local preview host](packages/ui/screenshots/product-list-light.png)

_Local preview host with mock data, not a Claude or ChatGPT screenshot._

## Evals

[`evals/`](evals/README.md) holds 48 shopper prompts across six intent tags,
and [`packages/evals`](packages/evals) holds the runner. Each prompt runs
against a full copy and a deliberately degraded copy of the catalogue. The
runner measures:

- **Selection:** did the model recommend an acceptable product?
- **Expected tool calls:** did it make the calls the prompt needs?
- **Tool-call error rate:** how many calls failed input validation?

It also shows the spread across repeated runs. Grading is deterministic, with
no LLM judge.

Two ways to attach the server:
- **Default (`mcp`):** a real run attaches a server URL that the internet can
  reach as Claude's MCP connector, such as the live demo at
  `https://dry-water-8759.fly.dev/` (see Status).
- **`--transport local`:** the tools run against the real server in process
  (`createServer` from `apps/server`),
  and the deterministic tests use the same setup.

```sh
pnpm evals:run --dry-run   # number of calls, estimated tokens, worst-case cost; no API calls
```

**Budget guard.** A real run refuses to start if no budget is set
(`EVALS_BUDGET_USD` or `--budget-usd`), if the model isn't in the price table,
or if the worst-case cost is over budget. Once running, it stops starting new
runs when recorded usage reaches the budget. API keys are read only from the
environment. Full options are in [`evals/README.md`](evals/README.md).

## Eval results

Two runs, one report each. Every figure below is copied from those reports,
not rounded, combined or extrapolated.

|                                                        | Opus 5.5                                                   | Sonnet 5.5                                                   |
| ------------------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------ |
| Report                                                 | [`2026-12-02-claude-opus-5-5-mx60duys`](evals/reports/2026-12-02-claude-opus-5-5-mx60duys.md)     | [`2026-11-30-claude-sonnet-5-5-mx3rtig6`](evals/reports/2026-11-30-claude-sonnet-5-5-mx3rtig6.md)   |
| Model ID                                               | `claude-opus-5-5`                                          | `claude-sonnet-5-5`                                          |
| Date                                                   | 2026-12-02                                                 | 2026-11-30                                                   |
| Selection rate, full catalogue (mean; range over 3 repeats) | 97.9% (97.9% – 97.9%)                                 | 95.8% (93.8% – 97.9%)                                        |
| Selection rate, degraded catalogue                     | 27.1% (27.1% – 27.1%)                                      | 31.9% (31.3% – 33.3%)                                        |
| Full minus degraded                                    | 70.8 pp                                                    | 63.9 pp                                                      |
| Expected tool calls made, full catalogue               | 93.1%                                                      | 97.9%                                                        |
| Tool-call error rate (INVALID_INPUT), full catalogue   | 1.3% (6 of 476 calls)                                      | 0.6% (3 of 514 calls)                                        |

**Setup:**
- 48 shopper prompts across six intents, 3 repeats each, on two versions of the catalogue: 288 runs per model.
- The catalogue is a fictional 20-product store. The degraded version has no attributes or tags, vague titles and no shipping data.
- Tools ran in process against the real server (`--transport local`).
- Grading is deterministic, with no LLM judge.

Per-intent tables, spread and definitions are in each report. Every graded run points at its transcript line.

**Read with care:**

- **The grading is strict about extra products.** For "Can you find me a small gas stove for camping?" (`spec-05`), both models recommend the stove and also the gas canister it needs, whose listing says gas is sold separately. Any product outside the expected set fails the prompt, so this one fails on every repeat. It accounts for all 3 of Opus's 144 full-catalogue misses and 3 of Sonnet's 6.
- **The two runs are not a model comparison.** They ran on different dates, and on the full catalogue they differ by only a few runs out of 144.
- **The degraded catalogue makes some prompts easier.** With no shipping data, every product looks unshippable, so prompts whose right answer is "nothing ships there" become easier. This narrows the gap for shipping and UK vs US prompts.
- **What the reports' limitations sections say:** small sample, one fictional store, specific model versions, and variance between runs. These evals measure this server with these models only. They make no claim about how ChatGPT shopping, Google AI Mode or any other assistant ranks products.

## Architecture

Notes on each part are in [`docs/architecture.md`](docs/architecture.md).

```mermaid
flowchart LR
  host["MCP host<br/>(Claude: connected<br/>ChatGPT: not yet tested)"]
  server["apps/server<br/>MCP server"]
  ui["packages/ui<br/>ui://catalog/product-list<br/>ui://catalog/product-card"]
  core["packages/catalog-core<br/>loadCatalog + adapters"]
  fixture[("fixtures/northfield")]
  feeds[("ACP-style feed /<br/>Shopify-style export")]
  evals["packages/evals<br/>runner"]

  host -- "tools/call" --> server
  host -- "resources/read" --> server
  server -- "serves built HTML" --> ui
  server --> core
  core --> fixture
  core --> feeds
  evals -- "createServer in process<br/>or MCP connector URL" --> server
```

## Layout

| Path                    | What                                                         |
| ----------------------- | ------------------------------------------------------------ |
| `specs/`                | What each piece of work must build. Start here.              |
| `contracts/`            | Frozen JSON Schemas for the catalogue, tools and errors.     |
| `packages/contracts`    | TypeScript types, schema loaders, `parseToolError()`.        |
| `packages/catalog-core` | Catalogue loading and ACP / Shopify adapters.                |
| `apps/server`           | The MCP server. See [its README](apps/server/README.md).     |
| `packages/ui`           | MCP Apps views. See [its README](packages/ui/README.md).     |
| `packages/evals`        | Eval runner, grading, budget guard.                          |
| `evals/`                | Prompts, report template, pipeline-check example.            |
| `fixtures/northfield`   | The fictional store's catalogue (20 products).               |
| `fixtures/samples`      | Small ACP-style and Shopify-style sample feeds.              |
| `docs/`                 | Architecture notes and case-study skeleton.                  |

## Not in scope

This server is read-only. Carts, checkout, orders and payments are out of
scope (spec 02), and "View on store" links out to the store's own site.
Nothing here connects to a real store.
