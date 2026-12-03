# Contracts (frozen)

These JSON Schemas are the interface between the server (spec 02), evals (03),
UI (04) and docs (05). Per `CLAUDE.md` they are frozen: if one must change,
stop and say so in your PR. Do not edit them yourself.

| File                  | What it defines                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------ |
| `catalog.schema.json` | Native catalogue format: store, markets, `CatalogItem`, variants, prices, shipping.        |
| `tools/<name>.json`   | One MCP tool each: `name`, `title`, `annotations`, `_meta`, `inputSchema`, `outputSchema`. |
| `error.schema.json`   | The JSON in the single text content block of a tool result with `isError: true`.           |
| `demo-accounts.schema.json` | Fictional shoppers, saved sizes and past orders for the phase 2 demo sign-in.         |

TypeScript mirrors live in `packages/contracts` (`@agent-ready/contracts`). Browser code
imports `@agent-ready/contracts/browser`: the same types and helpers without the
schema loaders, which need Node.
`packages/contracts/test/contracts.test.ts` checks that the types, the fixture
and the schemas agree.

## Decisions baked in

- **Money is a decimal string** (`"49.00"`) with a currency code, so hosts and
  the UI show it exactly as returned. No floats, no client-side conversion.
- **Prices per currency.** Each variant carries a GBP, USD and EUR price. The
  shopper's currency comes from `store.markets` for their `ship_to_country`.
- **Errors travel as text, not `structuredContent`.** A result with
  `isError: true` has no `structuredContent` and exactly one text content
  block whose text is `JSON.stringify(ToolError)`. Read it with
  `parseToolError()` from `@agent-ready/contracts`. Changed on 29 Nov 2026
  with Taylor's approval: the MCP TypeScript SDK client and MCP Inspector check
  `structuredContent` against the tool's `outputSchema` even on errors, so
  errors in `structuredContent` were rejected as invalid output.
- **Out of stock is an answer, not an error.** `check_availability` returns
  `available: false` with `reason: OUT_OF_STOCK | INSUFFICIENT_STOCK`.
  Errors are for bad input, unknown IDs/SKUs, unsupported countries, rate
  limits and auth.
- **A country not listed in a product's `shipping` is not shipped to.** Asking
  for it returns `UNSUPPORTED_COUNTRY`.
- **Catalogue tools are read-only; basket and account tools write to demo state
  only.** The four catalogue tools stay `readOnlyHint: true`. Phase 2 adds
  basket tools (a signed handle, no database) and account tools for fictional
  demo shoppers. Only `update_basket_line` is `destructiveHint: true`, because
  quantity 0 removes a line. Nothing takes payment. Changed on 3 Dec 2026 with
  Taylor's approval (phase 2, spec 01).
- **Planned tools are contracts first.** `tools/` holds nine phase 2 tools that
  no server registers yet. `PLANNED_TOOL_NAMES` lists them and
  `loadPlannedToolDefinitions()` loads them; specs 03 to 05 move each into
  `TOOL_NAMES` when they implement it.
- **New fields are optional.** `kit_role`, `fit`, `compatibility`,
  `store.dispatch`, `store.size_charts`, search `delivery` and shipping
  `estimated_arrival`/`order_within` are optional, so phase 1 catalogues and
  outputs still validate.
- **Date-times are a pattern, not `format`.** ISO 8601 with an offset is
  checked with a regular expression, so validators need no format plugin.
- **Tool schemas are self-contained.** Shared types are copied into each file's
  `$defs` so a client never has to resolve an external `$ref`.
