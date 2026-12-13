# Demo console: one engine, many example sites, capabilities you can switch

Project: Agent-ready catalogue server (repo `VisualMaterials/lucidum-service`, local `~/dev/Lucidum service/Lucidum-service`)
Status: **approved by Taylor, 12 Dec 2026, with every recommended option in section 10.** Session specs: [DC0](00-spike.md), [DC1](01-registry-and-packs.md), [DC2](02-multi-site-engine.md), [DC3](03-console-ui.md). DC4 and DC5 specs are written once storefront-finish S5 has merged.

---

## 1. What this is, in one paragraph

A private operator console where Taylor picks an example site (Northfield first, more to come), sees
what that site's MCP server and storefront offer today, and turns capabilities on and off: the MCP
tools, the guided prompts and skill, the in-chat views, sign-in, the basket handoff, and the store
surfaces that show them. Every example site runs on the same engine and is created the same way, so
each one becomes a case study of how a capability applies to a vertical: "here is deadline-aware
shopping in outdoor kit, here it is in beauty gifting". Switching a capability changes what Claude and
ChatGPT see at that site's connector URL and what the site shows, live, during a call.

## 2. What exists today (checked in the repo on 12 Dec 2026)

These facts drive the design. File paths are in the repo.

- **One process serves one store.** `apps/server/src/config.ts` loads one catalogue from env
  (`CATALOG_PATH`, `CATALOG_FORMAT` = native, ACP JSONL or Shopify CSV). `createServer(config)` in
  `server.ts` already takes the catalogue, auth mode, `ui` (or `false`), `elicitation`, basket and site
  settings as options, so the engine is close to multi-site already: it needs one server per site,
  not a rewrite.
- **One deploy.** Fly app `dry-water-8759` serves the storefront's static export, `/mcp`, `/healthz`
  and `/api/basket` from one origin. Scale to zero, one `shared-cpu-1x` machine, no volume.
- **Capabilities on main today:** 4 catalogue tools, `recommend_size`, 5 basket tools, 3 account tools
  (served only with `AUTH_MODE=demo`), 3 prompts (`plan_trip_kit`, `check_my_fit`, `compare_with`),
  1 skill (`northfield-fitting`), `ui://` views (product list, product card, compare, basket).
  Delivery dates and compatibility (phase-2 spec 02) live inside existing tools as fields and filters.
- **A data-quality switch already exists:** `packages/evals/src/degrade.ts` derives a "degraded"
  catalogue (no attributes, vague titles, no shipping, no fit or size charts). The evals compare full
  vs degraded. This makes a strong console toggle: flip it and watch the assistant get worse.
- **The storefront is Northfield-shaped.** It is a Next.js static export built from `loadCatalog()` at
  build time. Outdoor-specific parts are hard-coded: `CATEGORY_ORDER` (jackets, footwear...), the
  editorial image map, the 3D fell hero, and about 41 mentions of "Northfield" in `apps/storefront/src`.
- **Contracts are mostly vertical-neutral.** `CatalogItem.attributes` is a free string map, `category`
  is a free string. Outdoor or apparel-specific parts: the `KitRole` enum, `fit` (slim/regular/relaxed)
  and the `Currency` enum (GBP, USD, EUR). Prompts and the skill name Northfield.
- **Storefront finish is in flight** in another thread: branches `finish/01-system`, `02-grid`,
  `03-product`, `06-images` are local on Taylor's Mac, not pushed; S4 (home) and S5 (assistant
  surfaces) not built. This spec must not touch `apps/storefront` until those merge (section 9).

## 3. Architecture

### 3.1 Recommendation: one engine, one deploy, many sites

```
                       dry-water-8759.fly.dev  (one Fly app)
  ┌───────────────────────────────────────────────────────────────────────┐
  │ public port 8080                                                     │
  │   /mcp, /                     -> Northfield (unchanged, back-compat) │
  │   /s/northfield/{mcp,…}       -> site "northfield"                   │
  │   /s/<site>/mcp               -> that site's MCP server              │
  │   /s/<site>/                  -> that site's storefront export       │
  │   /s/<site>/capabilities.json -> what is on, for the storefront      │
  │                                                                      │
  │ private port 8081 (Fly private network only, never public)           │
  │   /console  + /admin/api      -> the operator console                │
  │                                                                      │
  │ Site registry: sites/<id>/site.json + catalogue + photos (in repo)   │
  │ Live switches: /data/console-state.json on a Fly volume              │
  └───────────────────────────────────────────────────────────────────────┘
```

- **Site router.** At start the server reads every site pack (section 5) and builds one
  `createServer()` per site, keyed by id. Requests under `/s/<id>/` go to that site's server. The
  existing root URLs keep serving Northfield exactly as today, so any connector already pointing at
  `/mcp` keeps working.
- **Capability filter.** Each per-site server lists and serves only the tools, prompts, resources and
  skills whose capability is on. A call to a switched-off tool gets the normal "unknown tool" error.
  The filter reads the live switch state on every `tools/list` and `tools/call`, so a change applies
  on the next request with no restart.
- **Live switch state** sits in one JSON file on a Fly volume, written atomically, with an append-only
  change log beside it (time, site, what changed). The repo holds each site's defaults; the volume
  holds the overrides. "Reset site" drops the overrides.
- **Storefront gating.** Each site's storefront is still a static export (built with a Next.js
  `basePath` of `/s/<id>`). Surfaces that show a capability (Find my size, delivery promise, Ask panel,
  bag handoff, account) read `/s/<id>/capabilities.json` on load and hide themselves when it is off.
  Same origin, so the strict CSP is unchanged.
- **Per-site isolation inside one process:** separate rate-limit buckets, basket handles signed with
  the site id inside the payload (a Northfield basket can't be used on another site), separate demo
  accounts, separate log field `site`.

### 3.2 The alternative: one Fly app per site

Each site is its own Fly app with its own env, and the console calls the Fly Machines API to change
env and restart. Stronger isolation and a clean hostname per site, but every switch is a restart
(seconds of downtime, cold start in front of a prospect), N apps to keep patched, and the console
needs a Fly API token. **Not recommended** for a demo whose point is switching things live. It stays
the right shape for a real client deployment later.

### 3.3 URL shape

Path-based (`/s/<id>/`) works on the current `fly.dev` hostname today. Subdomains
(`northfield.<domain>`) read better in a pitch but need a custom domain: Fly supports wildcard
certificates validated by DNS ([Fly custom domains](https://fly.io/docs/networking/custom-domains-with-fly/),
[Simon Willison, wildcard DNS and SSL on Fly](https://til.simonwillison.net/fly/wildcard-dns-ssl)).
Recommendation: paths now, a subdomain alias when a domain is bought. The router accepts both.

### 3.4 A real constraint: Claude may not see a change until the connector refreshes

Switching a tool off changes the server's `tools/list`, but hosts cache that list:

- A Claude issue reports the claude.ai desktop and iOS apps cache `tools/list` from when the connector
  was added; claude.ai web and Claude Code fetch it fresh per conversation
  ([anthropics/claude-code #38324](https://github.com/anthropics/claude-code/issues/38324), filed
  around March 2026; open or closed state not shown).
- A vendor help page dated 30 Oct 2026 says Claude now has **Settings > Connectors > ⋮ > Refresh tools
  list**, with disconnect and reconnect as the fallback
  ([Wheelhouse help](https://help.usewheelhouse.com/en/articles/15908885-refreshing-your-claude-connector-to-get-new-tools)).
- **Unverified for our server and for ChatGPT.** The first build session tests it (DC0).

**Tested 13 Dec 2026 ([DC0 notes](dc0-spike-notes.md)):** claude.ai holds the list server-side; a new
chat or a reload doesn't refresh it; a refused call does. Design response: a switched-off tool is hidden
and also refuses calls with a clear message, and **preset URLs** (`/s/<id>/p/<preset>/mcp`, one connector
per ladder level, fixed tool sets) are part of DC2, so a demo never depends on a refresh.

## 4. Capability registry

A new package, `packages/capabilities`, holds one typed list. Each entry:

| Field | Meaning |
| --- | --- |
| `id` | e.g. `delivery-dates`, `size-advice`, `basket-handoff` |
| `name`, `oneLiner` | Plain words for the console: what a shopper notices |
| `level` | Rung on the dynamism ladder (1 Readable to 7 Operator, from the 3 Dec research doc) |
| `kind` | tools, prompt, skill, view, auth, data, storefront surface |
| `provides` | The tool, prompt, resource, skill names and store surfaces it switches |
| `dependsOn` | Other capabilities it needs (basket view needs basket tools; account tools need sign-in) |
| `requiresData` | Checks on the site's catalogue, e.g. size advice needs `store.size_charts` and `fit` on items |
| `status` | built, planned (shown greyed with its spec), not-for-this-vertical |
| `evals` | Eval prompt files that measure it, and the latest report path, if any |

**Initial entries, from what is on main today:**

| Capability | Level | Switches | Needs data |
| --- | --- | --- | --- |
| Catalogue search and product detail | 1 | `search_products`, `get_product` | (always on: the floor) |
| Stock and shipping | 1 | `check_availability`, `get_shipping_options` | shipping on items |
| Data quality: full or degraded | 1 | serves `degradeCatalog()` output when "degraded" | none |
| In-chat views | 2 | `ui://` product list, product card, compare | images |
| Guided prompts | 3 | the site's prompts (Northfield: 3) | per prompt |
| Skill | 3 | the site's skill (Northfield: `northfield-fitting`) | per skill |
| Size advice | 3 | `recommend_size`; store "Find my size" | size charts, `fit` |
| Sign-in and account | 4 | `AUTH_MODE=demo`, 3 account tools; store account page | demo accounts |
| Basket and checkout handoff | 5 | 5 basket tools, basket view; store bag handoff | none |
| Proactive (Events, tasks) | 6 | planned | |
| Operator agent | 7 | planned | |

**Granularity.** Delivery dates (`arrive_by`, `estimated_arrival`) and compatibility (`compatible_with`)
are fields inside frozen tool contracts. Switching them separately means serving a reduced schema,
which is a contract change. Recommendation: phase 1 switches whole tools, prompts, views and data
quality only; field-level switches wait for an approved contract spec (decision 5).

## 5. A site pack: how every site is made the same way

```
sites/<id>/
  site.json          id, name, vertical, markets, theme tokens, copy, default capabilities, presets
  catalog.json       native catalogue (or feed + store sidecar, via the existing ACP / Shopify adapters)
  demo-accounts.json fictional shoppers, if sign-in is used
  prompts.json       the site's guided prompts (moved out of code)
  skills/<name>/SKILL.md
  photos/            framed WebP sets, same pipeline as storefront-finish S6
  case-notes.md      per capability: how it applies to this vertical (feeds the console and pitches)
```

- **Northfield's pack points at the existing fixture** (`fixtures/northfield/`), so the eval prompts
  and published reports stay valid. Nothing moves.
- **`pnpm site:new <id> --template <vertical>`** scaffolds a pack from a template, and
  **`pnpm site:check <id>`** validates it: catalogue against `contracts/catalog.schema.json`, every
  default capability's `requiresData`, every image present with alt text, no real brand names in the
  copy list, the "fictional" label in the store name.
- **Creating a site is a repo change, not a console button**, because each one needs Taylor to approve
  its spec, copy and images (image budget) before it goes public. The console's "New site" shows the
  command, the checklist and the site's spec status. A one-click "open a PR" can come later.
- **Every new site gets its own spec** in `/specs/sites/<id>.md` (project rule), covering catalogue,
  images, vertical-specific capabilities and any contract change.

**Storefront templating** (DC5, after storefront-finish lands): theme tokens and copy come from
`site.json`; category order, editorial map and hero come from the pack; the fell hero stays
Northfield's, other sites get an image or video hero. The design system v2 from storefront-finish is
the base every site is re-skinned from.

## 6. Console UX

Principle: **a control room, not an admin panel.** One screen answers "which site, what's on, what does
the assistant see right now". The console has its own quiet neutral look, so the store is the colourful
thing on screen.

```
┌─────────────┬────────────────────────────────────────────────────────────────────┐
│ SITES       │ Northfield Outdoor · outdoor kit          [Open store ↗] [Copy MCP] │
│ ● Northfield│ Preset: [ L5 Transactional ▾ ]     2 changes not applied  [Apply]  │
│ ○ (beauty)  ├────────────────────────────────────────────────────────────────────┤
│ + New site  │ Capabilities | Preview | Scenes | Across sites | Site              │
│             │                                                                    │
│             │ 1 READABLE                                                         │
│             │  [on] Catalogue search            always on                        │
│             │  [on] Stock and shipping          In Claude · On the store         │
│             │  [full|degraded] Data quality     eval: 2026-12-02 report ↗        │
│             │ 2 VISUAL                                                           │
│             │  [on] In-chat views               product list, card, compare      │
│             │ 3 GUIDED                                                           │
│             │  [off] Size advice   needs: size charts ✓  fit ✓                    │
│             │ 4 PERSONAL                                                         │
│             │  [off] Sign-in and account                                         │
│             │ 5 TRANSACTIONAL                                                    │
│             │  [on] Basket and checkout handoff                                  │
│             │ 6–7  planned (greyed, links to spec)                               │
└─────────────┴────────────────────────────────────────────────────────────────────┘
```

- **Left rail:** sites as small cards (name, vertical, live dot), `⌘K` to jump between sites, "New site".
- **Header:** open the store, copy the site's MCP URL, preset picker, pending changes and Apply.
  Changes are staged, then applied together with a one-line summary: "Claude will gain 5 tools
  (basket), the store will show the bag handoff. Refresh the connector in the Claude apps."
- **Capabilities** (default tab): rows grouped by ladder level. Each row: switch, name, one line on
  what the shopper notices, chips for where it shows (In Claude, In ChatGPT (unverified), On the store),
  and why it can't be switched when data is missing ("needs size charts"). Dependencies switch together
  with a note.
- **Preview:** the store in a frame on the left; on the right, "what the assistant sees", read live
  from the site's own `/mcp` (`tools/list`, prompts, resources), plus a "Try a call" box that runs a
  tool with sample arguments and renders the result in its `ui://` view (reusing
  `packages/ui/src/preview/host.ts`).
- **Scenes:** per site, named demo scripts: a preset, the prompts to paste into Claude (copy buttons),
  and which capability each beat shows. Northfield's first scene is the phase-2 Cairngorms script.
- **Across sites:** a matrix, capabilities down, sites across; each cell on, off or n/a, linking to the
  site's case note. This is the "same capability, different vertical" view for pitches.
- **Site:** pack facts (items, markets, images, spec link), health, last deploy, change log, Reset.

**Presets** are the ladder rungs (L1 Readable, L2 Visual, L3 Guided, L4 Personal, L5 Transactional),
each a stored set of switches, plus custom ones Taylor saves. One click moves a whole site between rungs.

Accessibility and quality bar as the storefront: keyboard path for everything, WCAG 2.2 AA, axe clean.

## 7. Access and security

- **Recommended: the console is not on the public internet.** It listens on a private port reachable
  only over Fly's private network. Taylor opens it with `fly proxy 8081` and uses `localhost:8081` on
  his Mac, which is where demos are screen-shared from. No login page to attack, no password to leak.
- Alternative: a public `/console` with a login (passkey or a single strong password in a Fly secret,
  HttpOnly signed cookie, CSRF tokens, rate limit). Only worth it if he needs the console from another
  device.
- The admin API changes switch state only. It can't edit catalogues, run shell, or deploy.
- Public endpoints keep today's posture: strict CSP, no cookies on the store, privacy-safe logs.
- The change log records what changed and when, never who visited.
- Adding the volume (`fly volumes create`) and the first deploy are production changes: each waits for
  Taylor's go-ahead, as now.

## 8. Candidate verticals for the next example sites

All fictional and labelled so, like Northfield. Names to be chosen later and checked against UK
Companies House and the UK trade mark register before use. Which capability shape each adds:

| Vertical | Why it is useful to Agent-Ready | Gems it shows in a new way | New data or contracts |
| --- | --- | --- | --- |
| **Beauty and skincare** | Matches the current outreach (Manchester and London beauty brands, plan of 7 Dec) | Shade match (fit, re-cast), routine compatibility ("goes with what you own"), gift by a date | Shade, skin type, ingredient attributes fit the free `attributes` map; a shade-match tool would be a new contract. Product claims need care (no medical claims) |
| **Fashion apparel** | Also matches the outreach | Fit from sizes you wear, exchanges, outfit pairing | Mostly fits today's contracts (`fit`, size charts); overlaps Northfield most, so teaches least new |
| **Software (SaaS)** | Shows the "software" half of Agent-Ready, not just shops | Plan comparison, price calculator, trial sign-up handoff, account actions (levels 4, 5 and 7) | Not a product catalogue: needs its own engine shape and contracts. The biggest build |
| **Home and furniture** | Strong deadline and "will it fit" stories | Fits my room (dimensions), delivery slots, assembly add-ons | Dimensions fit `attributes`; delivery slots would be a new contract |
| **Food and drink gifting** | Clear deadline story (gift by Friday) | Dietary filters, gift deadlines, subscriptions | Allergen data is high-stakes even when fictional; would need strong labelling |

**Recommendation:** Beauty first (matches the outreach, reuses deadline, compare and basket, adds a
new fit shape), then Software as the second, to prove the engine isn't shop-only. Fashion can follow
cheaply once the template exists. Judgment, not measured.

## 9. Build sessions (one branch and one spec each, after approval)

| Session | Branch | Depends on | Output |
| --- | --- | --- | --- |
| DC0 Spike | `console/00-spike` | none | Tested and dated: does Claude (web, desktop) and ChatGPT pick up a changed `tools/list` on our server, and how. Next.js `basePath` export works with the current CSP hashing. A short note, no product code |
| DC1 Registry and packs | `console/01-registry` | DC0 | `packages/capabilities`, `site.json` schema, Northfield pack pointing at the fixture, `site:check`. No behaviour change |
| DC2 Multi-site engine | `console/02-engine` | DC1 | Site router, per-site servers, capability filter, switch state on the volume, admin API on the private port, `/s/<id>/capabilities.json`. Root URLs unchanged (test) |
| DC3 Console UI | `console/03-ui` | DC1 (mock API), then DC2 | `apps/console`: rail, header, Capabilities, Preview, Scenes, Across sites, Site; screenshots at 1440 and 390 |
| DC4 Store gating | `console/04-store-gating` | DC2 and storefront-finish S5 merged | Store surfaces hide or show from `capabilities.json`; per-site `basePath` build |
| DC5 Site template | `console/05-template` | DC4 and storefront-finish complete | Theme and copy from `site.json`, `site:new`, Northfield de-hard-coded with no visual change (screenshot diff) |
| Site 2 | `sites/<id>` | DC5 and its own approved spec | The first new vertical |

DC1 and DC2 touch `apps/server` and new packages only, so they can start while storefront-finish
continues. Nothing touches `apps/storefront` before S5 merges.

**Done for every session:** CLAUDE.md rules; lint, typecheck, tests pass; the existing 48 eval prompts
and the phase-2 gem prompts still pass for Northfield at the root URL; no contract change without a
stop-and-ask.

**Key tests:** a switched-off tool is absent from `tools/list` and refused on `tools/call`; dependency
rules hold; root `/mcp` responses are byte-identical to today for Northfield's default preset; a basket
handle from one site is refused on another; the admin API is unreachable on the public port.

## 10. Decisions for Taylor (with recommendations)

1. **Architecture.** One engine and one deploy serving many sites (recommended), or one Fly app per site.
2. **URLs.** `/s/<site>/` paths on the current fly.dev host now, subdomains when a domain is bought
   (recommended), or buy a domain first.
3. **Console access.** Private, through `fly proxy` from your Mac (recommended), or public with a login.
4. **Live switching.** Switch state on a Fly volume, applied without restart (recommended), or switches
   as env vars applied by redeploy. The volume ties the app to one machine and region, which is fine for
   a demo.
5. **Switch granularity.** Whole tools, prompts, views and data quality in phase 1 (recommended), or
   field-level switches (delivery dates, compatibility) now, which means a contract change.
6. **Next verticals.** Beauty first, then Software (recommended); or pick from section 8.
7. **Root URL.** Keep `/mcp` and `/` as Northfield, unchanged (recommended), or move everything under `/s/`.
8. **Order.** Start DC0 to DC3 now, store gating and templating after storefront-finish lands
   (recommended), or wait for storefront-finish before any console work.

## 11. Sources

- Repo, read 12 Dec 2026: `apps/server/src/{config,server}.ts`, `packages/contracts/src/browser.ts`,
  `contracts/catalog.schema.json`, `packages/evals/src/degrade.ts`, `apps/storefront/src/lib/{catalog,chrome}.ts`,
  `specs/06-demo-platform.md`, `specs/phase-2/README.md`, `specs/storefront-finish/README.md`, `fly.toml`.
- Project research: "How far an MCP server can go" (3 Dec 2026, ladder levels), "E-commerce gems" (3 Dec 2026).
- [anthropics/claude-code #38324](https://github.com/anthropics/claude-code/issues/38324): Claude apps cache `tools/list`.
- [Wheelhouse help, 30 Oct 2026](https://help.usewheelhouse.com/en/articles/15908885-refreshing-your-claude-connector-to-get-new-tools): "Refresh tools list" in Claude connector settings.
- [Fly.io custom domains](https://fly.io/docs/networking/custom-domains-with-fly/) and [wildcard DNS and SSL on Fly](https://til.simonwillison.net/fly/wildcard-dns-ssl).
