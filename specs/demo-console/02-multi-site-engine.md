# DC2: multi-site engine with live capability switches

Parent: [README.md](README.md) (approved 12 Dec 2026), sections 3 and 7
Branch: `console/02-engine`. Depends on: DC1 merged, DC0 findings.

## Goal

One process serves every site pack under `/s/<id>/`, each with its own switches applied on the next
request, while the root URLs serve Northfield exactly as today.

## Scope

1. **Site loading.** `SITES_DIR` (default `sites/`) is read at start. For each pack, build a
   `createServer()` with that pack's catalogue, accounts, prompts and skills. Fail fast with the
   `site:check` errors if a pack is invalid.
2. **Routing** in `apps/server/src/main.ts` (or a new `router.ts`):
   - `/s/<id>/mcp`, `/s/<id>/api/basket`, `/s/<id>/capabilities.json`, `/s/<id>/...` storefront.
   - `/mcp`, `/api/basket`, `/healthz`, `/` and other root paths: Northfield, unchanged.
   - Unknown `<id>`: 404 JSON like today's `NOT_FOUND`.
   - Preset URLs (required, per DC0): `/s/<id>/p/<preset>/mcp` serves that preset's switches regardless
     of live state.
3. **Capability filter** inside `createServer`: a new optional `capabilities: () => EffectiveSet`
   option, read on each `tools/list`, `tools/call`, `prompts/*`, `resources/*` and skills request.
   Absent: everything on (today's behaviour). Switched-off tools are not listed, and a call to one
   returns a normal tool error naming the switched-off capability (DC0: a refused call makes Claude refetch). "Data quality: degraded" swaps in `degradeCatalog()` output (move
   it from `packages/evals` into `catalog-core`, keeping the evals import working).
4. **Switch state store**: `CONSOLE_STATE_PATH` (default `/data/console-state.json`). JSON keyed by site,
   overrides only. Writes go to a temp file then rename. Each change appends a line to
   `console-changes.jsonl` (time, site, before, after). No visitor data.
5. **Admin API** on `ADMIN_PORT` (default 8081), bound to the Fly private address (`fly-local-6pn`) in
   production and `127.0.0.1` locally, **never on the public port**:
   - `GET /admin/api/sites`, `GET /admin/api/sites/<id>` (pack facts, effective switches, reasons)
   - `PUT /admin/api/sites/<id>/switches` (validated against the registry, returns the summary of what
     Claude and the store will gain or lose), `POST .../reset`, `POST .../preset/<name>`
   - `GET /admin/api/changes?site=<id>`
   - JSON only, `Origin` must be the console's own, body size limit as `/api/basket`.
6. **Per-site isolation**: rate-limit buckets keyed by site plus client; basket handle payload gains
   `site`, and a handle from another site is refused (a new handle prefix `nfb2` keeps old `nfb1`
   handles valid for Northfield); log lines gain `site`.
7. **Fly config** (`fly.toml`): `[mounts]` for `/data` and the internal service on 8081 with no public
   handler. **The volume is created and deployed only with Taylor's go-ahead.** Without
   `CONSOLE_STATE_PATH` writable, the server runs with pack defaults and the admin API reports read-only.
8. **Docs**: `docs/deploy.md` gains the volume, the admin port and `fly proxy 8081`.

## Out of scope

The console UI (DC3), the storefront reading `capabilities.json` (DC4), new sites.

## Key tests

- Root `/mcp` `tools/list`, `prompts/list`, `resources/list` are identical to `main` for Northfield's
  default switches (snapshot).
- A switched-off tool is absent from `tools/list` and refused on `tools/call`, on the next request,
  no restart.
- Dependencies resolve (basket tools off removes the basket view).
- Degraded data quality: `get_product` returns the degraded item.
- A Northfield basket handle is refused under another site id (two-site test fixture).
- The admin API is unreachable on the public port (HTTP test) and refuses a foreign `Origin`.
- Atomic write: a crash mid-write leaves the old state readable (test with a failing rename).
- All existing tests and the 48 + gem eval prompts pass at the root URL (deterministic).

## Done

CLAUDE.md rules; security review (the `security-review` skill plus a human read) attached to the PR,
because this adds an admin surface.
