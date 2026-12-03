# Architecture

Status: 3 Dec 2026. Specs 01 to 04 are built and merged. The server is live on
Fly.io at `dry-water-8759.fly.dev` and has answered tool calls as a Claude
connector. It has not been tested in ChatGPT. Evals have run on real models
(see the README).

```mermaid
flowchart TB
  subgraph hosts["MCP hosts · Claude connected, ChatGPT not yet tested"]
    claude["Claude (custom connector)"]
    chatgpt["ChatGPT (developer mode)"]
  end

  subgraph server["apps/server"]
    http["Streamable HTTP, stateless<br/>/mcp · /healthz"]
    guard["Auth: none | oauth stub<br/>Rate limit: token bucket per client<br/>JSON-line logs, no personal data"]
    tools["Tools (Ajv-validated input)<br/>search_products · get_product<br/>check_availability · get_shipping_options"]
    res["resources/list · resources/read"]
  end

  subgraph ui["packages/ui"]
    list["ui://catalog/product-list"]
    card["ui://catalog/product-card"]
  end

  subgraph core["packages/catalog-core"]
    load["loadCatalog()"]
    acp["ACP-style adapter"]
    shop["Shopify-style adapter"]
  end

  contracts["contracts/ + packages/contracts<br/>frozen schemas, types, parseToolError()"]
  fixture[("fixtures/northfield<br/>fictional store")]
  samples[("fixtures/samples<br/>ACP feed · Shopify CSV")]

  subgraph evals["packages/evals + evals/"]
    prompts["evals/prompts/*.jsonl"]
    runner["Runner + deterministic grader<br/>budget guard"]
    reports["evals/reports/<br/>(Opus 5.5 and Sonnet 5.5 runs)"]
  end

  claude --> http
  chatgpt --> http
  http --> guard --> tools
  http --> res
  res -- "built HTML" --> ui
  tools -- "_meta.ui.resourceUri" -.-> ui
  tools --> load
  load --> fixture
  acp --> samples
  shop --> samples
  acp -. "CatalogItem" .-> load
  shop -. "CatalogItem" .-> load
  contracts -. "types / schemas" .-> tools
  contracts -. "types" .-> ui
  prompts --> runner
  runner -- "createServer in process (local)<br/>or MCP connector URL" --> tools
  runner --> reports
```

## Parts

| Part              | State   | Where                                                    | Notes |
| ----------------- | ------- | -------------------------------------------------------- | ----- |
| Contracts         | Built   | `contracts/`, `packages/contracts`                       | Frozen. Tests check that the types, fixture and schemas agree. Errors travel as a JSON text block, not `structuredContent` ([why](../contracts/README.md)). |
| Fixture           | Built   | `fixtures/northfield/catalog.json`                       | 20 products for a fictional store. Markets: GB, US, DE, FR, IE. |
| Feed adapters     | Built   | `packages/catalog-core/src/{acp,shopify}.ts`             | Map ACP-style JSONL and Shopify-style CSV to `CatalogItem`. The server picks one with `CATALOG_FORMAT`. |
| MCP server        | Built   | `apps/server`                                            | Read-only. `createServer(config)` for in-process use. Config, log fields and ranking weights are in [its README](../apps/server/README.md). |
| Rate limiting     | Built   | `apps/server/src/rate-limit.ts`                          | One token per `tools/call`. Defaults are demo values, not tuned. Buckets live in memory, per process. |
| Auth              | Stub    | `apps/server/src/auth.ts`                                | `none` by default. `oauth` is an interface with no provider included. |
| `ui://` resources | Built   | `packages/ui`                                            | Render from `structuredContent` only. The only network requests are images. Served by the server through `resources/read`. |
| Evals harness     | Built   | `packages/evals`, `evals/`                               | 48 prompts, full vs degraded catalogue, deterministic grading. Local runs and tests call the real server through `createServer`, in process. |
| Host testing      | Partly  | n/a                                                      | Answered tool calls as a Claude connector on 3 Dec 2026; by-hand run of each tool not recorded yet. Not tested in ChatGPT. Spec 02 and spec 04 done criteria. |
| Hosting           | Live    | `fly.toml`, `Dockerfile`                                 | Fly.io at `dry-water-8759.fly.dev`. Guide in [deploy.md](deploy.md). |
| Real eval run     | Done    | `evals/reports/`                                         | Opus 5.5 (2026-12-02) and Sonnet 5.5 (2026-11-30), 288 runs each, local transport. |

## How a host gets the UI

1. `tools/list` returns each tool's contract unchanged. `search_products` and
   `get_product` carry `_meta.ui.resourceUri`.
2. A host that supports MCP Apps reads that URI with `resources/read`. The
   server returns the self-contained HTML with
   `mimeType: text/html;profile=mcp-app` and the image origins in
   `_meta.ui.csp.resourceDomains`.
3. The host renders the HTML in a sandboxed frame and passes in the tool
   result. The view reads only `structuredContent`.
4. "Check availability" on the card asks the host to call `check_availability`
   on the server. The button is hidden if the host doesn't offer server tools.

## Boundaries

- Every tool is read-only (`readOnlyHint: true`, `destructiveHint: false`).
  There is no write path to a store.
- Money is a decimal string shown exactly as returned. Neither the server nor
  the UI converts currency.
- Out of stock is a normal result (`available: false`), not an error.
- Logs list a fixed set of fields, with no IPs, tokens or tool arguments, and
  a test enforces that list.
- Eval numbers only flow from `evals/reports/` into the docs. The docs never
  state a number that isn't in a report.

## Open decisions (owned elsewhere)

- Ranking: should in-stock items rank higher? (spec 02, question 1)
- Demo hosting target (spec 02, question 2)
- Models and budget for eval runs (spec 03, question 1)
- OpenAI runs in v1? (spec 03, question 2)
