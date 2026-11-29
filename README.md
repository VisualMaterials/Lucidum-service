# Agent-ready catalogue server

A read-only MCP server that lets AI assistants search a store's catalogue,
check stock and price, and get shipping options.

> **Fictional store.** All product data is for Northfield Outdoor, a store
> invented for this project. No real store, products or prices are involved.

Status: foundation and server core (spec 02). The README is completed in spec 05.

## Layout

| Path                    | What                                             |
| ----------------------- | ------------------------------------------------ |
| `specs/`                | What each piece of work must build. Start here.  |
| `contracts/`            | Frozen JSON Schemas for the catalogue and tools. |
| `packages/contracts`    | TypeScript types for the contracts.              |
| `packages/catalog-core` | Catalogue loading and ACP / Shopify adapters.    |
| `apps/server`           | The MCP server. See `apps/server/README.md`.     |
| `fixtures/samples`      | Small ACP-style and Shopify-style sample feeds.  |
| `fixtures/northfield`   | The fictional store's catalogue.                 |

## Develop

```sh
pnpm install
pnpm lint && pnpm typecheck && pnpm test
pnpm dev   # MCP server on http://127.0.0.1:3000/mcp
```
