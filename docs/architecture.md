# Architecture sketch

Status: sketch, 29 Nov 2026. Only the foundation (spec 01) is built. Every
other box is **planned** and is described from its spec, not from code. Update
this file as specs 02 to 04 land.

```mermaid
flowchart TB
  subgraph hosts["MCP hosts"]
    claude["Claude"]
    chatgpt["ChatGPT"]
  end

  subgraph server["MCP server · PLANNED (spec 02)"]
    transport["Streamable HTTP transport"]
    tools["Tools<br/>search_products · get_product<br/>check_availability · get_shipping_options"]
    guard["Rate limit (token bucket)<br/>auth mode: none | oauth stub<br/>structured logs, no personal data"]
    health["/healthz"]
  end

  subgraph ui["ui:// resources · PLANNED (spec 04)"]
    list["ui://catalog/product-list"]
    card["ui://catalog/product-card"]
  end

  subgraph core["packages/catalog-core"]
    load["loadCatalog() · BUILT"]
    adapters["Feed adapters · PLANNED (spec 02)"]
  end

  contracts["contracts/ + packages/contracts<br/>frozen schemas and types · BUILT"]
  fixture[("fixtures/northfield/catalog.json<br/>fictional store · BUILT")]
  acp[("ACP-style feed file<br/>PLANNED")]
  shopify[("Shopify-style export<br/>PLANNED")]

  subgraph evals["evals · PLANNED (spec 03)"]
    prompts["evals/prompts/*.jsonl"]
    runner["Runner: model API + server attached"]
    reports["evals/reports/&lt;date&gt;-&lt;model&gt;.md / .json"]
  end

  claude --> transport
  chatgpt --> transport
  transport --> guard --> tools
  tools -- "structuredContent +<br/>_meta.ui.resourceUri" --> ui
  tools --> load
  load --> fixture
  adapters --> acp
  adapters --> shopify
  adapters -. "map to CatalogItem" .-> load
  contracts -. "types / schemas" .-> tools
  contracts -. "types" .-> ui
  prompts --> runner --> transport
  runner --> reports
```

## Parts

| Part                  | State   | Source of truth                                    | Notes |
| --------------------- | ------- | -------------------------------------------------- | ----- |
| Contracts             | Built   | `contracts/`, `packages/contracts`                 | Frozen. Tests check the types, the fixture and the schemas agree. |
| Fixture               | Built   | `fixtures/northfield/catalog.json`                 | 20 products for a fictional store. Markets: GB, US, DE, FR, IE. |
| `loadCatalog()`       | Built   | `packages/catalog-core/src/index.ts`               | Reads the native format. Does not validate. |
| Feed adapters         | Planned | [spec 02](../specs/02-server-core.md)              | ACP-style and Shopify-style inputs map to the same `CatalogItem`. |
| MCP server            | Planned | [spec 02](../specs/02-server-core.md)              | Read-only. Exports `createServer(config)` for in-process tests. |
| `ui://` resources     | Planned | [spec 04](../specs/04-ui.md)                       | Render only from `structuredContent`. Image loads are the only network requests. |
| Evals                 | Planned | [spec 03](../specs/03-evals.md)                    | Deterministic tests in CI. Model runs need keys from the environment. |

## Boundaries that hold whatever gets built

These come from the frozen contracts and specs, not from code:

- Every tool is read-only (`readOnlyHint: true`, `destructiveHint: false`).
  There is no write path to a store.
- The UI never converts currency. It shows money exactly as the tool returns it.
- Out-of-stock is a normal result (`available: false`), not an error.
- Eval numbers flow one way, from `evals/reports/` into docs. Docs never
  restate a number that isn't in a report.

## Open decisions (owned elsewhere)

- Ranking: should in-stock items rank higher? (spec 02, question 1)
- Demo hosting target (spec 02, question 2)
- Models and budget for eval runs (spec 03, question 1)
