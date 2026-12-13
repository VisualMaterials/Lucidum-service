# DC1: capability registry and site packs

Parent: [README.md](README.md) (approved 12 Dec 2026), sections 4 and 5
Branch: `console/01-registry`. Depends on: DC0 note. **No behaviour change** to the server or the store.

## Goal

Describe, in typed data, every capability and every site, so DC2 can serve from it and DC3 can show it.

## Scope

1. **`packages/capabilities`** (new, no runtime dependencies):
   - `Capability` type with the fields in README section 4 (`id`, `name`, `oneLiner`, `level`,
     `kind`, `provides`, `dependsOn`, `requiresData`, `status`, `evals`).
   - `CAPABILITIES`: the README table's entries, with `provides` naming real tool, prompt, resource and
     skill names. A test checks every tool in `TOOL_NAMES`, every prompt, every `ui://` resource and
     every skill is provided by exactly one capability (nothing unswitchable by accident), and that
     `search_products` and `get_product` sit in the always-on floor.
   - `requiresData` as pure functions over a `Catalog` returning `{ ok } | { ok: false, reason }`
     (e.g. "no size charts"). Tested against the full and degraded Northfield catalogues.
   - `resolve(switches, site)`: applies `dependsOn` (switching off basket tools also turns off the
     basket view; account tools need sign-in) and returns the effective set plus reasons.
   - `PRESETS`: L1 Readable to L5 Transactional as switch sets.
2. **`contracts/site.schema.json`** (new file; no existing contract changes): `id` (slug), `name`
   (must contain "fictional" or carry `fictional: true`), `vertical`, `markets`, `theme` (colour and
   font tokens), `copy`, `catalog` (`{ format, path, storePath? }`), `accounts?`, `prompts`, `skills`,
   `defaults` (switches), `presets?`, `caseNotes?`.
3. **`sites/northfield/site.json`** pointing at `fixtures/northfield/catalog.json` and
   `demo-accounts.json`. Nothing moves. Prompts and the skill stay in code for now; the pack names them.
   Defaults equal what the deployed server serves today.
4. **`pnpm site:check <id>`**: schema, catalogue loads through the existing loaders, every default
   capability's `requiresData` passes, every product image in the pack's manifest exists with alt
   text. Exit non-zero with a readable list.
5. **`packages/capabilities` README**: how to add a capability (one entry plus a test).

## Out of scope

Serving anything, the console UI, the storefront, new sites, field-level switches (README decision 5).

## Done

Lint, typecheck, tests pass. `pnpm site:check northfield` passes. The existing eval and server tests
are untouched and green. PR lists the capability table as built.
