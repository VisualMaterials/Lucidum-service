# Lucidum service — agent-ready catalogue server

An MCP connector that lets AI agents search a store's catalogue and check stock, shipping and
returns. This repository is at **bootstrap stage (spec 01)**: shared types, demo data, tool
contracts with stub handlers, tooling and CI. No server, UI or evals are built yet.

> **All demo data is fictional.** "Northfield Outdoor Supply" is an invented store. Every
> brand, product, price, stock level and URL in `fixtures/` is generated and uses the reserved
> `.example` domain. No real brand, store or client data belongs in this repository.

## Quick start

Requires Node.js 22.12+ and pnpm 10 (`corepack enable` picks up the pinned version).

```sh
pnpm install
pnpm test    # unit, contract and hook tests
pnpm check   # lint, format check, typecheck, tests, fixture validation (what CI runs)
```

| Command                  | What it does                                                            |
| ------------------------ | ----------------------------------------------------------------------- |
| `pnpm lint`              | ESLint (flat config, typescript-eslint)                                 |
| `pnpm format`            | Prettier write (`format:check` to verify)                               |
| `pnpm typecheck`         | `tsc --noEmit` across all packages                                      |
| `pnpm test`              | Vitest                                                                  |
| `pnpm fixtures:generate` | Regenerate `fixtures/northfield/catalog.json` (`--seed <int>`)          |
| `pnpm fixtures:validate` | Validate fixtures against the JSON Schema (`[path ...]`; exit 1 if bad) |
| `pnpm schema:generate`   | Regenerate `packages/catalog-core/schema/catalog.schema.json`           |

Generation is seeded and reproducible: the same seed gives a byte-identical file, and tests
fail if the committed fixture or schema drifts from the generator.

## Folder ownership

Each folder is owned by one spec. Work for a spec stays inside its folders. Touching another
spec's folder needs that owner's agreement and must be listed under "Out of scope touched" in
the PR.

| Folder                                                  | Owner   | Contents                                                                                                                                                                   |
| ------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/catalog-core/`                                | 01 → 02 | `CatalogItem` types and JSON Schema, `loadCatalog()`, fixture generator. 02 adds feed loaders.                                                                             |
| `contracts/`                                            | 01      | Tool names, input/output schemas, `ToolHandlers` type, stub handlers. **Frozen** (see `CLAUDE.md`): 02 implements, 03 and 04 consume; changes need human sign-off in a PR. |
| `packages/server/`                                      | 02      | MCP server, transport, real handlers (not started)                                                                                                                         |
| `packages/ui/`                                          | 04      | MCP App resources (not started)                                                                                                                                            |
| `evals/`                                                | 03      | Selection and tool-use evals (not started)                                                                                                                                 |
| `docs/`                                                 | 05      | Public docs and submission packs (not started)                                                                                                                             |
| `fixtures/`                                             | 01      | Fictional demo data only                                                                                                                                                   |
| repo root, `.github/`, `.claude/`, `scripts/`, `tests/` | 01      | Tooling, CI, hooks                                                                                                                                                         |

## Shared contract

From `@lucidum/catalog-core` (source of truth: `packages/catalog-core/src/schema.ts`):

```
CatalogItem    { id, title, description, brand, category, url, images[],
                 variants: Variant[], shipping: ShippingOption[], returns: ReturnPolicy, updated_at }
Variant        { sku, attributes{name: value}, price: Money,
                 availability: in_stock|out_of_stock|preorder, inventory_qty }
ShippingOption { id, label, countries[], price: Money, min_days, max_days }
ReturnPolicy   { days, free_returns, url }
Money          { amount, currency }  // amount: integer minor units (1999 = 19.99); currency: GBP|USD
```

- `loadCatalog(source)` returns `Promise<CatalogItem[]>`. It validates the file and throws
  `CatalogValidationError` if it is invalid.
- Fixture path: `fixtures/northfield/catalog.json` (`NORTHFIELD_FIXTURE_PATH`).

From `@lucidum/contracts`: six read-only tools (`search_products`, `get_product`,
`check_availability`, `get_shipping_options`, `get_return_policy`, `list_categories`). See
[`contracts/README.md`](contracts/README.md).

## Claude Code hooks

`.claude/settings.json` wires three hooks. The scripts live in `.claude/hooks/` and are tested
in `tests/hooks.test.ts`.

- **PreToolUse guard** blocks reading or writing `.env` / `.env.*` files (templates such as
  `.env.example` are allowed) and destructive shell commands: force push, remote branch
  deletion, `reset --hard`, `clean -f`, recursive `rm` outside build output, disk and device
  writes, destructive SQL, piping downloads into a shell, and publishing. It fails closed on
  malformed input. It matches on the whole command string, so a heredoc that merely
  _mentions_ one of these is blocked too; use the Write tool for such text.
- **PostToolUse format and lint** runs Prettier, then `eslint --fix`, on each edited file and
  reports any remaining lint errors back to Claude.
- **Stop** runs `pnpm typecheck` and `pnpm test` and blocks finishing if either fails. It is
  guarded by `stop_hook_active`, so it blocks at most once per stop attempt.

## Licence

Not chosen yet; see [`LICENSE`](LICENSE). The repository stays private until approved.
