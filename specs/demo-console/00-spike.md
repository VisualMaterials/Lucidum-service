# DC0: spike, two unknowns before the build

Parent: [README.md](README.md) (approved 12 Dec 2026)
Branch: `console/00-spike`. Output is a dated note, `docs/console/spike-2026-12.md`, plus throwaway code
that is not merged.

## Goal

Answer the two questions the architecture depends on, with evidence, before DC1 and DC2 start.

## A. Does a per-site storefront export work under `/s/<id>/` with the strict CSP?

1. Build the current storefront with a Next.js `basePath: "/s/northfield"` (env switch in
   `next.config.ts`, spike only).
2. Serve it with `apps/server` mounted under that prefix (a minimal prefix strip in front of
   `loadSite`, spike only).
3. Check with Playwright at 1440 and 390: home, a category, a product, search, checkout.
   - Every asset and link resolves under the prefix. No request leaves the prefix except `/mcp` and
     `/api/basket` (which later move under the prefix too).
   - Zero CSP violations. `site.ts` hashes inline scripts from each built HTML file at load, so this is
     expected to hold. Confirm it.
   - Absolute product URLs in the catalogue (`url`) still point at `/products/<id>`: record which
     components read `item.url` and would need the prefix.
4. Record build time per site and output size, to judge how many sites one image can carry.

## B. When does Claude (and ChatGPT) see a changed tool list?

Needs a public HTTPS endpoint, so **it waits for Taylor's go-ahead** (nothing goes public without it).
Proposed: a separate, temporary Fly app (`agent-ready-spike-<random>`, scale to zero) running the spike
build, deleted after the test. Alternative: a tunnel from Taylor's Mac.

Test server: one `/mcp` with a debug switch that adds or removes one harmless tool (`spike_ping`).

| # | Client | Steps | Record |
| --- | --- | --- | --- |
| 1 | claude.ai web | Add connector, start chat, list tools. Switch the tool off. Same chat, then new chat | When `spike_ping` disappears |
| 2 | Claude desktop (Mac) | Same, then Settings > Connectors > ⋮ > Refresh tools list, then disconnect and reconnect | Which step picks it up |
| 3 | Claude iOS, if to hand | Same as 2 | Same |
| 4 | ChatGPT developer mode | Same as 1 | Mark unverified if it can't be tested |
| 5 | Any of the above | Two connectors on two URLs (`/p/l1/mcp`, `/p/l5/mcp`) | That preset URLs work side by side without refresh |

Also send `notifications/tools/list_changed` where the transport allows (the server is stateless, so it
probably can't), and note whether any client acts on it.

Every result is dated, with client version where shown. Screenshots go in the note.

## Done

- The note answers A and B with evidence and recommends: live switches only, or live switches plus
  preset URLs (README section 3.4).
- The temporary app, if made, is destroyed and that is recorded.
- README section 3.4 updated with the findings.
