# @lucidum/contracts

The connector's tool surface: wire names, JSON Schemas for input and output, MCP annotations,
example inputs, and the `ToolHandlers` type the server must implement. Defined by spec 01;
**frozen** from here on (see `CLAUDE.md`): spec 02 implements it and specs 03 (evals) and 04 (UI)
consume it, but none of them edit it. A change needs a PR that says why and a human sign-off.

**Contracts only.** There is no server, transport or business logic here. `stubHandlers`
rejects every call with `NotImplementedError` (`code: "NOT_IMPLEMENTED"`).

| Tool                   | Input                                                                                                               | Output                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `search_products`      | `query?`, `category?`, `min_price?`, `max_price?`, `currency?`, `availability?`, `attributes?`, `limit?`, `cursor?` | `{ items: ProductSummary[], total, next_cursor? }`                                 |
| `get_product`          | `id`                                                                                                                | `{ item: CatalogItem }`                                                            |
| `check_availability`   | `skus[]` (1–20), `quantity?`                                                                                        | `{ results: [{ sku, found, availability?, inventory_qty?, can_fulfil, price? }] }` |
| `get_shipping_options` | `id`, `country` (ISO alpha-2)                                                                                       | `{ id, country, options: ShippingOption[] }`                                       |
| `get_return_policy`    | `id`                                                                                                                | `{ id, returns: ReturnPolicy }`                                                    |
| `list_categories`      | none                                                                                                                | `{ categories: [{ name, item_count }] }`                                           |

All tools are read-only (`readOnlyHint: true`, `openWorldHint: false`). Prices are integer
minor units. Errors use `ToolErrorPayload { code, message }` with codes `NOT_FOUND`,
`INVALID_ARGUMENT`, `UNSUPPORTED_COUNTRY`, `NOT_IMPLEMENTED` and `INTERNAL`, returned in an MCP
result with `isError: true`.

## Using it

```ts
import { toolContracts, type ToolHandlers } from "@lucidum/contracts";

// tools/list
const tools = Object.values(toolContracts).map(
  ({ name, title, description, inputSchema, outputSchema, annotations }) => ({
    name,
    title,
    description,
    inputSchema,
    outputSchema,
    annotations,
  }),
);

// spec 02 implements this; the compiler enforces every tool and every input/output type.
const handlers: ToolHandlers = {/* ... */};
```

## Rules for a contract change (human-approved only)

- Wire names are permanent once shipped. Add a new tool rather than renaming one.
- Every input schema sets `additionalProperties: false`, so unknown arguments are rejected.
- Descriptions are written for model tool selection: say what the tool does, when to use it,
  and which tool to use instead. Tests require 80–600 characters.
- Every tool has at least one example. Examples must validate, and any `id` or `sku` they use
  must exist in the fictional Northfield fixture.
- Adding a tool means adding it to `registry.ts` and `stubs.ts`. A missing stub is a type error.
