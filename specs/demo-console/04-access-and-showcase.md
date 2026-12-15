# Console access and public showcase (DC6, DC7)

Parent: [README.md](README.md) (approved 12 Dec 2026). This spec changes README decision 3 ("console
private, through `fly proxy`") if Taylor approves it.
Status: **approved by Taylor, 15 Dec 2026 10:53, with the recommended options in section 6, plus a site switcher
between Northfield and Sorrel & Fig on the showcase (decision 7 changed).** Decision 9 set to an email link, address to be supplied (section 6).
Nothing here is built or deployed.
Session numbers DC6 and DC7 are used because DC4 (store gating) and DC5 (site template) are already
reserved in the parent spec.

---

## 1. What this is

Two things, built separately:

1. **DC6, signed-in console.** The operator console Taylor uses today through `fly proxy 8081`,
   reachable from any browser at a public address, behind a sign-in only Taylor can pass.
2. **DC7, public showcase.** A read-only version of the console that anyone can open: the example
   sites, the capability ladder, what Claude sees at each level, and the preset connector URLs to try
   it themselves. Switches can't change anything live. It doubles as a sales page for Agent-Ready.

Why the console is private today: its switches change what every visitor and every Claude connector
sees at the live URLs, and it has no sign-in. Both parts below keep that rule: **only a signed-in
Taylor can change live state**, and the public showcase has no route that writes anything.

## 2. What exists today (read 15 Dec 2026 from branch `deploy/2026-12-13`, the live deploy)

- `apps/server/src/main.ts` starts the public server on 8080 and, unless `ADMIN_PORT=off`, the admin
  server on `ADMIN_PORT` (8081) bound to `ADMIN_HOST` (`fly-local-6pn` on Fly, `127.0.0.1` locally).
- `fly.toml` has no service for 8081, so Fly's proxy never routes public traffic to it. Switch state is
  at `/data/console-state.json` on volume `console_data` (lhr).
- `apps/server/src/admin.ts`: the admin API. Reads: `registry`, `sites`, `sites/<id>`, showcase images,
  `inspect`, `changes`. Writes: `PUT switches`, `POST reset`, `POST preset/<id>`. Also `POST preview`
  (computes a summary, applies nothing) and `POST try` (runs **any** tool of the site, including basket
  tools that create state). CSRF guard: the `Origin` header must equal `http://<host>` or an allowed
  origin. No authentication: the network is the guard.
- `apps/server/src/console-ui.ts` serves three static files (`/console/`, `console.css`, `console.js`)
  with a strict CSP (`script-src 'self'`, `frame-ancestors 'none'`). `console.js` (about 1,000 lines,
  vanilla JS) calls `/admin/api/...` with relative paths.
- The public host already sets cookies for demo shopper sign-in (`demo-auth.ts`, `cookieKeys`), so it is
  not a cookie-free origin.

## 3. DC6: the signed-in console

### 3.1 Sign-in options (checked 15 Dec 2026)

| Option | Taylor's setup clicks | Each visit | Notes |
| --- | --- | --- | --- |
| **A. One password** (hash in a Fly secret) | None: generated and set for him, he saves it once when the browser offers | Autofill, then 30 days signed in | No third party. Brute force handled by rate limit and lockout (3.3). Built from `node:crypto` (scrypt), no new dependency |
| **B. Sign in with Google**, only his address allowed | About 10 to 15 in Google Cloud console: project, consent screen, OAuth client, redirect URL. Can't be done from the CLI for him (unverified that an API route exists for creating an OAuth web client; assume not) | One click | Google's help page says an app asking only `openid`, `email`, `profile` has no 7-day expiry and no warning screen even in Testing status ([Google, Manage App Audience](https://support.google.com/cloud/answer/15549945?hl=en)). Adds an OIDC client library or about 150 lines of code |
| **C. Passkey** | One registration on first visit (with a one-time setup code) | Touch ID | Tied to the hostname: moving to a custom domain later means registering again. Adds `@simplewebauthn/server` |
| **D. Cloudflare Access** in front | Domain moved to Cloudflare plus Zero Trust setup | One click | Cloudflare's docs list "an active domain on Cloudflare" as a prerequisite ([Cloudflare, self-hosted public app](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/)). No domain is bought yet, so not possible now |

**Fly itself:** I found no built-in sign-in or identity-aware proxy for ordinary Fly web apps in Fly's
docs or community forum (searched 15 Dec 2026; Fly's MCP access-control "reverse proxy" page is a
"Coming soon" stub). Treat as **unverified absence**: the sign-in lives in our server.

**Recommendation: A, a password, now.** It is the fewest clicks for Taylor (zero setup, autofill
after), has no third-party dependency, and fits a one-user console. Build the sign-in behind a small
interface so B (Google) can be added later without touching the console if a second person ever needs
access. (Decision 1.)

### 3.2 Address

| Option | Address | Trade-off |
| --- | --- | --- |
| **A. Same app, public port** (recommended) | `https://dry-water-8759.fly.dev/console/` | No new Fly resources or cost. Shares a hostname with the store and demo sign-in, so cookie isolation relies on a `__Host-` cookie and the strict CSPs on both sides |
| B. Second Fly app as a signed-in proxy to `:8081` over the private network | `https://<new-app>.fly.dev/console/` | Own origin. A second app to deploy and patch; whether its requests wake a stopped `dry-water-8759` machine over `.internal` or Flycast is **unverified** (Fly documents Flycast for private apps: [Fly, private apps with Flycast](https://fly.io/docs/blueprints/private-applications-flycast/)) |
| C. Custom domain | `https://console.<domain>` | Cleanest. Needs a domain bought and a Fly certificate (`fly certs add`); certificate pricing not checked |

**Recommendation: A now, C when a domain is bought** (same code, one env change). (Decision 2.)

### 3.3 Design

- **Routes on the public port (8080), only when `CONSOLE_PUBLIC=on`:**
  - `GET /console/sign-in` page, `POST /console/sign-in`, `POST /console/sign-out`.
  - `/console/*` (the existing UI files) and `/admin/api/*`: the same handlers as the private port,
    wrapped in `requireSession`. No session: UI paths redirect to sign-in, API paths return `401` JSON.
- **The private port stays** exactly as today, so `fly proxy 8081` keeps working as a break-glass
  route if the password is lost or sign-in breaks. (Decision 4.)
- **Password:** `CONSOLE_PASSWORD_HASH` Fly secret, scrypt with a random salt (format
  `scrypt$N$r$p$salt$hash`). A helper `pnpm console:password` generates a 24-character random password,
  prints the hash, and never writes the password to disk or logs. Compare with `timingSafeEqual`.
- **Session:** cookie `__Host-console_session` (`Secure`, `HttpOnly`, `SameSite=Strict`, `Path=/`, no
  `Domain`), value is an HMAC-SHA256-signed `{issued, expires, v}` with key `CONSOLE_SESSION_KEY` (Fly
  secret, 32 random bytes). Lifetime 30 days (decision 3). Rotating `CONSOLE_SESSION_KEY` signs out
  every session. No server-side session store needed.
- **Brute force:** 5 failed attempts per client IP per 15 minutes, and a global back-off after 20
  failures per hour (each further attempt waits longer, capped at 1 minute). Counters in memory only.
  The failure message never says which part was wrong (there is only one part).
- **CSRF:** `SameSite=Strict` plus the existing `Origin` check, fixed to compare against the public
  `https://` origin (`PUBLIC_URL`) on the public port: today's `http://<host>` comparison would refuse
  every browser call behind Fly's TLS. Sign-in form posts also check `Origin`.
- **Headers on every console response:** today's CSP, `Cache-Control: no-store` for API responses,
  `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`.
- **Change log** gains `via: "private" | "signed-in"` on each line. Still no IPs or visitor data. Sign-in
  successes and failures are logged as counts with a time, no IP.
- **Console UI:** a "Sign out" item in the header menu, and a quiet "Signed in" line. Nothing else
  changes.
- **`fly.toml`:** `CONSOLE_PUBLIC = "on"` in `[env]`. Secrets set with `fly secrets set` (not in the repo).

### 3.4 Taylor's steps

Done for him through Remote Control on his Mac, each with his go-ahead as a production change:
`pnpm console:password`, `fly secrets set CONSOLE_PASSWORD_HASH=... CONSOLE_SESSION_KEY=...`, deploy.
His part: approve, open the URL once, let the browser save the password. (Whether the password can be
put straight into his macOS Keychain so Safari autofills it without him typing is **unverified**; if it
works, that saves the one paste.)

### 3.5 Key tests

- Public port without `CONSOLE_PUBLIC`: `/console/` and `/admin/api/*` are 404, as today.
- With it, unauthenticated: UI redirects to sign-in, every `/admin/api` route returns 401, including
  writes (table-driven over every route in `admin.ts`, so a new route without the guard fails the test).
- Wrong password 5 times: the 6th is refused with 429 even with the right password; recovers after the
  window.
- Cookie has `__Host-` prefix, `Secure`, `HttpOnly`, `SameSite=Strict`; tampered or expired cookie is
  refused; a key rotation signs everyone out.
- A write with a foreign `Origin` is refused even with a valid cookie.
- Private port behaviour is byte-identical to today (existing admin tests unchanged).
- Root `/mcp` and storefront responses unchanged (existing snapshots).

## 4. DC7: the public showcase

### 4.1 What a prospect sees

At `https://dry-water-8759.fly.dev/showcase/` (decision 8):

1. **A subtle site switcher** (Taylor, 15 Dec: "it needs to be subtle"): the current site's name in the
   top bar with a small chevron, styled like the bar's other text, no thumbnails, no big tabs. Click or
   tap opens a small menu listing the two sites (name and vertical, one line each); Escape or a click
   outside closes it. It does not compete with the content. Keyboard reachable, labelled "Switch site",
   with the choice in the URL (`/showcase/#sorrel-and-fig`) so a link opens on the right site. Switching
   keeps the chosen level, so a prospect can compare the same rung across two verticals. Same control
   on phones (the menu fits 390px). The signed-in console uses the same control in its header.
2. **A short header**: what Agent-Ready does in one sentence, and one call to action (decision 9). Copy
   drafted in the PR and approved by Taylor before it goes live. Facts only: no invented metrics,
   clients or results. Every example site carries its "fictional store" label.
3. **The console view, read-only:** site rail, the level picker (L1 Readable to L5 Transactional),
   capability rows with "where you'll see it" strips and showcase shots, "what Claude sees" at the
   chosen level, Scenes with copyable prompts, and Across sites.
4. **"Try it in Claude"**: the preset connector URL for the chosen level and site, with a copy button
   and a two-line how-to. Preset URLs serve fixed tool sets (DC0, DC2), so a prospect's connector is
   never affected by Taylor's live switches, and nothing a prospect does affects his demos.
5. **Switches you can play with, locally (decision 5):** moving the level picker or a switch shows what
   Claude and the store would gain or lose, using the pure `preview` computation, labelled "Preview only:
   this doesn't change the live store." Nothing is stored.

What it never shows: Apply, Reset, the change log, live overrides, the current live switch state.

### 4.2 Design

- **A separate public API**, `apps/server/src/showcase.ts`, mounted at `/api/showcase/` on the public
  port, built from read-only functions only. It does not call or wrap the admin handler, so no admin
  route can leak through by mistake.
  - `GET registry`, `GET sites` (pack facts, presets, preset URLs, scenes, showcase map; **no**
    `overrides`, `switches` or live `effective`), `GET sites/<id>/showcase/<cap>/<n>` (images).
  - `GET sites/<id>/inspect?preset=<l1-l5>`: preset required; the live state is never inspected.
  - `POST sites/<id>/preview`: pure computation from a preset or a switch set; applies nothing.
  - `POST sites/<id>/try` (decision 6): runs a tool **at a preset**, only from an allowlist of
    read-only tools: `search_products`, `get_product`, `check_availability`, `get_shipping_options`,
    `recommend_size`. Basket and account tools are refused. Its own rate limit bucket (10 per minute
    per client).
  - Every other method or path: 404. JSON only, body limit as `/api/basket`.
- **UI:** the same `console.js` with a `mode: "showcase"` set by the page, served at `/showcase/` with
  the console's strict CSP (`frame-ancestors 'none'`). Showcase mode hides Apply, Reset, the change log
  and Sign out, points the API base at `/api/showcase`, and adds the header from 4.1. One code base, so
  the showcase stays in step with the console.
- **Sites shown:** an allowlist in env, `SHOWCASE_SITES`, set to `northfield,sorrel-and-fig` (Taylor, 15 Dec).
  Flag: Sorrel & Fig's UK trade mark check is still open (Companies House was clear). Its store is
  already public at `/s/sorrel-and-fig/`, so the showcase adds little new exposure, but the check should
  be finished before the showcase is promoted to prospects.
- **Search engines:** indexable only once Taylor approves the copy (`SHOWCASE_INDEX=on`); until then
  `noindex`.
- **Privacy:** no cookies, no analytics, no third-party requests (decision 10). Fly's request logs stay
  as today. Nothing to put in a cookie banner.

### 4.3 Key tests

- Every write route from `admin.ts` is absent under `/api/showcase/` (table-driven 404).
- Responses never contain the live `overrides`, `switches` or `effective` keys, even after a switch
  is changed through the admin API (test changes live state, then reads the showcase).
- `inspect` without `preset` is 400; with `preset=l3` it matches the `/p/l3/mcp` `tools/list`.
- `try` with a basket or account tool is 403; with `search_products` at `l1` it returns results.
- `preview` changes nothing on disk (state file checksum before and after).
- The site switcher changes site, keeps the level, updates the URL hash, and a hash link opens on that
  site; keyboard and screen reader labels pass axe.
- Showcase mode screenshots at 1440 and 390, dark and light; axe clean (WCAG 2.2 AA).
- A Playwright run with no console session cookie reaches every showcase tab and never gets a 401.

## 5. Sessions

| Session | Branch | Depends on | Output |
| --- | --- | --- | --- |
| DC6 Signed-in console | `console/06-access` | main (DC1-3 merged or stacked on `console/03-ui`) | Sign-in, session, guard on the public port, `console:password`, tests, `docs/deploy.md` section |
| DC7 Public showcase | `console/07-showcase` | DC6 (shares the public mounting and the `Origin` fix) | `showcase.ts`, showcase mode in `console.js`, header copy draft, screenshots |

Neither touches `apps/storefront`, so neither waits for storefront-finish. Each PR gets the
`security-review` skill's output attached, since both add public surface. Deploys wait for Taylor's
go-ahead, as now.

**Done for both:** CLAUDE.md rules; lint, typecheck, tests pass; the 48 eval prompts and gem prompts
still pass at the root URL; screenshots posted to Taylor; no manual test steps for Taylor (Playwright
covers the sign-in and showcase flows).

## 6. Decisions for Taylor (with recommendations)

1. **Sign-in method.** A password, generated and set for you, saved by your browser (recommended), or
   Sign in with Google (about 10 to 15 setup clicks in Google Cloud), or a passkey.
2. **Console address.** `dry-water-8759.fly.dev/console/` now, `console.<domain>` once a domain is
   bought (recommended), or a second Fly app, or wait for a domain.
3. **How long you stay signed in.** 30 days (recommended), or 12 hours.
4. **Keep `fly proxy 8081` working** as a back door if sign-in breaks (recommended), or close the
   private port.
5. **Showcase switches.** Prospects can move switches and the level picker to preview what changes,
   nothing applied (recommended), or fully locked.
6. **"Try a call" on the showcase.** Read-only catalogue tools at a preset, rate limited (recommended),
   or no live calls at all.
7. **Sites on the showcase.** Decided 15 Dec: both, with a site switcher (section 4.1). Trade mark check
   for Sorrel & Fig to finish before promoting it.
8. **Showcase address.** `/showcase/` on the current host (recommended); the root `/` stays the
   Northfield store.
9. **Call to action.** Decided 15 Dec ("go with your recommendations"): an email link. The address comes
   from `SHOWCASE_CONTACT` (a `mailto:` or `https:` link) so no address is in the repo; until it is set
   the button is hidden. Taylor to choose which address to make public before the showcase is promoted.
10. **Analytics.** None (recommended: no cookies, no banner), or cookieless page counts from Fly's logs
    later.
11. **Order.** DC6 first, then DC7 (recommended), or the showcase first.

## 7. Sources

- Repo, branch `deploy/2026-12-13` read 15 Dec 2026: `fly.toml`, `apps/server/src/{main,admin,console-ui,demo-auth,sites}.ts`,
  `apps/console/public/console.js`, `docs/deploy.md`.
- [Google Cloud help, Manage App Audience](https://support.google.com/cloud/answer/15549945?hl=en): Testing status limits and the
  `openid`/`email`/`profile` exception.
- [Cloudflare, publish a self-hosted application](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/):
  active Cloudflare domain required.
- [Fly, private applications with Flycast](https://fly.io/docs/blueprints/private-applications-flycast/);
  [Fly MCP access control, reverse proxy](https://docs.fly.io/model-context-protocol/access-control/reverse-proxy) ("Coming soon" stub, 15 Dec 2026).
- [DC0 spike notes](dc0-spike-notes.md): Claude caches tool lists; preset URLs avoid it.
