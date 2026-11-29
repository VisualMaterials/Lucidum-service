# Agent-ready catalogue server

A read-only MCP server that will let AI assistants search a store's catalogue,
check stock and price, and get shipping options.

> **Fictional store.** All product data is for Northfield Outdoor, a store
> invented for this project. No real store, products or prices are involved.
> Image URLs point at `northfield.example`, a reserved domain that never
> resolves. USD and EUR prices are GBP times a fixed multiplier, not real rates.

## Status

| Part                                       | State                  | Spec                                        |
| ------------------------------------------ | ---------------------- | ------------------------------------------- |
| Contracts, types, fixture, CI              | Built                  | [01](specs/01-foundation.md)                |
| MCP server, feed adapters, rate limits     | **Pending**            | [02](specs/02-server-core.md)               |
| Evals (prompt set, runner, reports)        | **Pending**            | [03](specs/03-evals.md)                     |
| `ui://` product list and card              | **Pending**            | [04](specs/04-ui.md)                        |
| Docs: README, architecture, case study     | In progress            | [05](specs/05-docs.md)                      |

This README only describes what exists. Sections for parts that aren't built
yet are marked **Pending** and name the spec they come from.

## Quick start

**Pending: spec 02.** There is no server to run yet. Once spec 02 lands, this
section will cover starting the local server, adding it to an MCP host, and
calling each tool. Until then, all you can run is the foundation checks:

```sh
pnpm install
pnpm lint && pnpm typecheck && pnpm test
```

Requires Node 22 or later and pnpm 10 (see `package.json`).

## Tools

All four tools are defined in [`contracts/tools/`](contracts/tools/) and are
frozen. The table is taken from those files. The server that implements them
is **pending (spec 02)**.

| Name                   | Title                | Required input                        | `readOnlyHint` | `destructiveHint` | `idempotentHint` | `openWorldHint` | UI resource                  |
| ---------------------- | -------------------- | ------------------------------------- | -------------- | ----------------- | ---------------- | --------------- | ---------------------------- |
| `search_products`      | Search products      | `query` (opt. `filters`, `limit` ≤20) | `true`         | `false`           | `true`           | `false`         | `ui://catalog/product-list`  |
| `get_product`          | Get product details  | `id`                                  | `true`         | `false`           | `true`           | `false`         | `ui://catalog/product-card`  |
| `check_availability`   | Check availability   | `sku`, `quantity` (≤100), `ship_to_country` | `true`   | `false`           | `true`           | `false`         | none                         |
| `get_shipping_options` | Get shipping options | `sku`, `ship_to_country`              | `true`         | `false`           | `true`           | `false`         | none                         |

`search_products` filters: `category`, `max_price`, `currency`,
`in_stock_only`, `ship_to_country`.

The decisions built into the contracts are listed in
[`contracts/README.md`](contracts/README.md): money is a decimal string with a
currency code, out of stock is an answer rather than an error, and an
unlisted shipping country returns `UNSUPPORTED_COUNTRY`.

## Architecture

The full sketch, with notes on each part, is in
[`docs/architecture.md`](docs/architecture.md). In short:

```mermaid
flowchart LR
  host["MCP host<br/>(Claude, ChatGPT)"]
  server["MCP server<br/>PLANNED · spec 02"]
  ui["ui:// resources<br/>product-list, product-card<br/>PLANNED · spec 04"]
  core["packages/catalog-core<br/>loadCatalog() BUILT<br/>feed adapters PLANNED · spec 02"]
  fixture[("fixtures/northfield<br/>BUILT")]
  feeds[("ACP-style feed /<br/>Shopify-style export<br/>PLANNED · spec 02")]
  evals["evals runner<br/>PLANNED · spec 03"]

  host -- "tool calls" --> server
  server -- "_meta.ui.resourceUri" --> ui
  ui -. "rendered by" .-> host
  server --> core
  core --> fixture
  core -.-> feeds
  evals -- "drives a model with the server attached" --> server
```

## Eval results

**Pending: spec 03.** No eval has run yet. The headline will be quoted from a
report in `evals/reports/` and will cite its path and date. No numbers will
appear here before such a report exists.

## Layout

| Path                    | What                                                    |
| ----------------------- | ------------------------------------------------------- |
| `specs/`                | What each piece of work must build. Start here.         |
| `contracts/`            | Frozen JSON Schemas for the catalogue, tools and errors.|
| `packages/contracts`    | TypeScript types and schema loaders for the contracts.  |
| `packages/catalog-core` | Catalogue loading (feed adapters to come in spec 02).   |
| `fixtures/northfield`   | The fictional store's catalogue (20 products).          |
| `docs/`                 | Architecture sketch and case-study skeleton.            |
| `apps/` (planned)       | Server (spec 02) and UI (spec 04). Not created yet.     |
| `evals/` (planned)      | Prompts, runner and reports (spec 03). Not created yet. |

## Not in scope

This is a read-only server. Carts, checkout, orders and payments are out of
scope (spec 02). Nothing here connects to a real store.
