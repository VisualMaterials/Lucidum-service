# DC3: the console UI

Parent: [README.md](README.md) (approved 12 Dec 2026), section 6
Branch: `console/03-ui`. Depends on: DC1 merged. Builds against a mock admin API first, then DC2's real one.

## Goal

A clean, quiet control room: pick a site, see what's on, switch capabilities, see what the assistant
sees, run a scene.

## Scope

1. **`apps/console`**: Next.js static export (same toolchain as the storefront, no new framework),
   served by the server on the admin port only (DC2), at `/console`.
2. **Layout** as README section 6: site rail, header (open store, copy MCP URL, preset picker, pending
   changes, Apply), tabs Capabilities, Preview, Scenes, Across sites, Site.
3. **Capabilities**: grouped by ladder level; switch, name, one-liner, chips (In Claude, In ChatGPT
   (unverified), On the store), dependency and missing-data reasons; planned rungs greyed with a link
   to their spec. Changes staged; Apply shows the API's summary and the refresh hint from DC0.
4. **Preview**: the store in a frame (same origin through the proxy, or a link out if framing is
   refused by the store's CSP; do not loosen the store's CSP to allow it without a decision); "what
   the assistant sees" read live from the site's `/mcp` (`tools/list`, `prompts/list`,
   `resources/list`); "Try a call" running a tool with sample arguments and rendering its `ui://` view
   through `packages/ui/src/preview/host.ts`.
5. **Scenes**: from `site.json` `scenes`: preset, ordered beats (prompt to paste with a copy button, the
   capability it shows). Northfield ships one: the phase-2 Cairngorms script.
6. **Across sites**: matrix of capabilities by sites; cells on, off, n/a (with reason); links to case
   notes.
7. **Site**: pack facts, spec link, health (`/healthz`), change log, Reset (confirm step).
8. **Design**: own neutral tokens (not the store's), Archivo for UI text (already licensed in the repo
   via storefront-finish S1, or the system font stack if that hasn't merged), one accent colour,
   dense but calm. `⌘K` site switcher. Light theme first.
9. **Quality bar**: keyboard path for everything, WCAG 2.2 AA (axe clean), screenshots at 1440 and
   390 posted to Taylor as the work develops (his standing ask), de-default loop from the design brief.

## Out of scope

Creating sites from the UI (shows the `site:new` command and checklist only), editing catalogues,
deploys, login (the console is private, README decision 3).

## Done

CLAUDE.md rules; Playwright test drives: switch a site, turn basket off, Apply, see the tools drop out
of "what the assistant sees". Screenshots of every tab at both widths in the PR.
