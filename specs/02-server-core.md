# Spec 02: server-core

Project: Agent-ready catalogue server
Status: draft for Taylor's review, 28 Nov 2026. Nothing built, created or pushed.
Branch: `spec/02-server-core`

## Goal

A remote MCP server that lets Claude and ChatGPT search a store's catalogue, check stock and price, and get shipping options. It is read-only, rate-limited, and meets the Claude connector directory's tool rules, so it could be submitted unchanged.

## Scope

- Streamable HTTP transport using the official MCP TypeScript SDK.
- Four tools, each with a `title`, `readOnlyHint: true`, input JSON Schema and validated inputs (Claude directory requirement: every tool needs a `title` and `readOnlyHint` or `destructiveHint`, per [submission docs](https://claude.com/docs/connectors/building/submission.md)):
  - `search_products(query, filters?{category, max_price, currency, in_stock_only, ship_to_country}, limit≤20)`
  - `get_product(id)`
  - `check_availability(sku, quantity, ship_to_country)`
  - `get_shipping_options(sku, ship_to_country)`
- Results ranked by a transparent, documented scoring function (text match plus filters). No hidden boosting.
- Feed adapters in `packages/catalog-core`: load from the native fixture, an ACP-style product feed file, and a Shopify-style product export. Each adapter has a mapping table in code comments.
- Rate limiting per client (token bucket, configurable; default values set in config, documented, not claimed as tuned).
- Structured errors: clear messages for unknown IDs, bad countries and out-of-stock cases, never stack traces.
- Result size and duration kept well under Claude's limits: about 150,000 characters and 240 seconds per tool call on claude.ai and Desktop, and 25,000 tokens per tool result in Claude Code (configurable there with `MAX_MCP_OUTPUT_TOKENS`) ([Anthropic, checked 3 Dec 2026](https://claude.com/docs/connectors/building/index.md)).
- Auth mode switch: `none` (public catalogue, default) and an `oauth` interface stub ready for OAuth 2.0, since the directory requires OAuth for authenticated services.
- Structured request logs with no personal data. Log fields documented for the privacy policy in 05.
- `/healthz` endpoint and a local `pnpm dev` server.

## Out of scope

- Any write action: carts, checkout, orders, payments. Agentic checkout stays a documented future phase in 05.
- A real OAuth provider integration.
- The UI resources (04). This spec only reserves the `_meta.ui.resourceUri` field on `search_products` and `get_product`.
- Hosting, domains, or connecting to any real store.
- UCP endpoint compatibility. Noted as a stretch goal in 05 only.

## Interfaces it depends on

- From 01: `CatalogItem` and related types, `loadCatalog()`, fixture path.
- Provides to 03: server URL and tool names above, plus a `createServer(config)` export for in-process tests.
- Provides to 04: `_meta.ui.resourceUri` set to `ui://catalog/product-list` on `search_products` and `ui://catalog/product-card` on `get_product`, with `structuredContent` matching the `CatalogItem` subset in the tool's output schema.

## Done criteria

1. All four tools pass unit tests against the Northfield fixture, including invalid input, unknown ID, zero stock and unsupported country.
2. MCP Inspector lists all four tools with titles and `readOnlyHint: true`, and each call returns valid output (screenshot or log in the PR).
3. The server works as a custom connector in Claude, with each tool run by hand once (PR notes record the date and result).
4. A test shows rate limiting returns a clear error after the limit.
5. ACP-style and Shopify-style sample files load into identical `CatalogItem` output for the same products.
6. No tool response in tests exceeds 25,000 tokens (Claude Code's default limit, the tightest of the hosts above).
7. No personal data appears in logs (test asserts on log fields).

## Open questions for Taylor

1. Should the default ranking favour in-stock items, or stay purely by relevance?
2. Host on Cloudflare Workers, Fly.io or similar for the demo, once approved?
