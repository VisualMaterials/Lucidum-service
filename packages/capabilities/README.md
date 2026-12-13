# @agent-ready/capabilities

The capability registry and site packs for the demo console
([specs/demo-console](../../specs/demo-console/README.md), DC1).

- `src/registry.ts`: `CAPABILITIES`, one entry per thing the console can switch for a site: what it
  provides (tools, prompts, resources, skills, store surfaces), its ladder level, dependencies, the data
  it needs, and the spec that built it.
- `src/resolve.ts`: `resolve(switches, catalog)` returns what is on, why everything else is off, and
  the flattened tools/prompts/resources/skills to serve. `PRESETS` are the ladder rungs L1 to L5.
- `src/site.ts`: loads and checks `sites/<id>/site.json` (schema: `contracts/site.schema.json`).
  `pnpm site:check [id]` runs the checks.

Nothing here serves requests. DC2 wires `resolve()` into the server.

## Adding a capability

1. Add an entry to `CAPABILITIES` with its `provides`, `dependsOn` and `requiresData`.
2. If it adds a tool, prompt, resource or skill to the server, `apps/server/test/capabilities.test.ts`
   fails until exactly one capability provides it.
3. Add a test in `test/registry.test.ts` for its dependency and data rules.

## Adding a site

Write `sites/<id>/site.json` (see `sites/northfield/`), then `pnpm site:check <id>`. Every site is
fictional and gets its own spec in `specs/sites/<id>.md` before it is built.
