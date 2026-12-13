# DC0 spike notes

Date: 12 Dec 2026. Source: `git archive HEAD` of Taylor's local repo (branch `finish/03-product`, commit a2921f4),
built in a Claude cloud container (Node 22.23.5, Next.js 16.4.6, Chrome via Playwright 1.63.0).
Throwaway code only; nothing committed. Moves into the repo as `docs/console/spike-2026-12.md` with DC1.

## A. Storefront under `/s/northfield/` with the strict CSP

Method: `basePath: "/s/northfield"` via an env switch in `next.config.ts`; the export served by the real
`apps/server` `createServer({ site })` behind a 10-line prefix strip; Playwright at 1440 and 390 on home,
`/c/jackets`, `/products/nf-001`, `/search?q=jacket`, `/checkout`.

Findings:
- **CSP holds: 0 violations on all 10 page loads.** `site.ts` hashes inline scripts per built HTML file at
  load, so the prefix doesn't affect it.
- **Next.js scripts and CSS load correctly** under the prefix (`/s/northfield/_next/...`).
- **Images and internal links break.** The storefront uses no `next/link`; it writes root-absolute paths
  by hand, which `basePath` does not rewrite. Every page loaded 6 to 10 photos from `/photos/...`
  (404 under the prefix), and every nav link points at `/c/...`, `/products/...` outside the site.
- Count in `apps/storefront/src`: about 36 root-absolute `href`/image paths in 16 files (most in
  `mega-menu.tsx`, `footer.tsx`, `product-card.tsx`), plus root fetches of `/mcp` (`try-mcp.tsx`),
  `/search-index.json` (`header-bar.tsx`) and `/api/basket` (`checkout.tsx`, `lib/bag.ts`), and
  `productPath()` in `lib/catalog.ts`, which takes the path from the catalogue's absolute `url`.
- Export size 23 MB per site (mostly photos). Build took about 7 s wall clock (cache state not controlled).

Consequence for the plan:
- DC4 needs a small `sitePath()` / `siteFetch()` helper and about 40 mechanical edits in files that
  storefront-finish is editing now. This confirms DC4 must wait until S5 merges.
- Catalogue `url` values become `<origin>/s/<id>/products/<id>` per site pack. Northfield's root copy keeps
  today's URLs, so eval prompts are unaffected.
- Serving sites by subdomain (custom domain) would avoid the path edits entirely. Not needed now; the
  router can accept both later.

## B. When does Claude see a changed tool list?

Method (12-13 Dec 2026, UK time = UTC): a throwaway stateless MCP server on Taylor's Mac (tools `spike_echo`,
`spike_ping`) behind a Cloudflare quick tunnel, added to claude.ai as custom connector "dc0 live". Server
logged every request with its user agent. Stopped early by choice; enough to decide.

| Time (UTC) | Action | Result |
| --- | --- | --- |
| 00:51-00:55 | Connector added, chats opened | Several `tools/list` fetches (UA `Claude-User`, after two `python-httpx` probes at setup). Both tools listed |
| 00:55:43 | `spike_ping` switched off on the server | Server lists only `spike_echo` from now on |
| 00:57 | Same chat, then another chat, asked for tools | Both still list `spike_ping`. No `tools/list` request reached the server after 00:55:08 |
| 00:59 | Fresh page load in Chrome, brand-new chat | Still lists `spike_ping`. No fetch |
| 01:00 | Asked Claude to call `spike_ping` | Server refused ("Unknown tool spike_ping"); straight after, `spike_ping` dropped off Claude's list (a refetch) |

Findings:
- **claude.ai holds the tool list server-side.** A new chat or a page reload does not refresh it.
- **Calling a tool that is gone makes Claude refetch the list** (01:00:14: fresh `tools/list` without `spike_ping`, then the call, refused). Seen once, not repeated. Cache lifetime not measured; preset URLs themselves not tested in Claude yet.
- Tool names follow the connector's name (`mcp__dc0_live__spike_ping`); renaming the connector broke the old names.
- "Refresh tools list" in connector settings and disconnect/reconnect: documented elsewhere (vendor page, 30 Oct 2026),
  **not tested here**. Desktop app, iOS and ChatGPT: **not tested**.

Decision for DC2 (no clicks needed from Taylor during a demo):
- A switched-off tool is hidden from `tools/list` **and** a call to it returns a clear, normal tool error
  ("This store has switched off <capability> for this demo"), which also prompts Claude to refetch.
- **Preset URLs** (`/s/<id>/p/<preset>/mcp`) are built in DC2, not optional: each is a separate connector with a
  fixed tool set, so moving between ladder levels in a demo never depends on a cache.
- The console's Apply summary says the live URL may take a call or a refresh to catch up, and offers the preset URLs.

Cleanup (confirmed 13 Dec, port 4820 free): tunnel and test server stopped; full log and results in `~/dev/Lucidum service/.claude-scratch/dc0/`; `dc0-spike-server.ts` moved out of the repo to `.claude-scratch/dc0/`.
The "dc0 live" connector is still in Taylor's claude.ai and can be removed whenever (it now points at nothing).
