# Spec 01: foundation (as built)

Status: written after the fact to record the scaffold the other specs build on.
Specs 02 to 05 refer to "01"; this is it.

## What exists

- pnpm workspace (`packages/*`, `apps/*`), TypeScript strict, Biome for lint
  and format, Vitest for tests, GitHub Actions CI running
  `pnpm lint && pnpm typecheck && pnpm test`.
- `/contracts`: frozen JSON Schemas for the catalogue and the four tools. See
  `contracts/README.md` for the decisions baked in.
- `packages/contracts`: TypeScript types mirroring the schemas, `TOOL_NAMES`,
  `UI_RESOURCE_URIS`, and loaders for the raw schemas.
- `packages/catalog-core`: re-exports `CatalogItem` and related types,
  `loadCatalog(path?)`, and `NORTHFIELD_FIXTURE_PATH`. Feed adapters (ACP,
  Shopify) are spec 02's job.
- `fixtures/northfield/catalog.json`: 20 products for **Northfield Outdoor, a
  fictional store**. Includes fully out-of-stock products, partly
  out-of-stock variants, items that do not ship to the US, and one item that
  ships to GB only.

## Dependencies

| Package          | Why                                                                     |
| ---------------- | ----------------------------------------------------------------------- |
| `typescript`     | Typecheck.                                                              |
| `vitest`         | Test runner; native TS and ESM, no build step.                          |
| `@biomejs/biome` | Lint and format in one tool instead of ESLint + Prettier + plugins.     |
| `ajv`            | Validates fixture and outputs against the frozen JSON Schemas in tests. |
| `@types/node`    | Node built-in types.                                                    |

## Known gaps, for a human

- Fixture `image_url` values point at `northfield.example`, a reserved domain
  that never resolves. Spec 04 needs real or locally served placeholder images.
- Fixture prices are made up for a fictional store. USD and EUR prices are
  derived from GBP by a fixed multiplier in the generator, not real rates.
