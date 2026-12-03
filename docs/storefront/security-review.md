# Security review: spec 06 storefront and demo (PR #16)

**Reviewed:** 3 December 2026, with the `security-review` skill, over the full
diff of `claude/parallel-session-setup-d8tat8` against `main` (118 files).
**Result:** no high- or medium-confidence vulnerabilities. Three hardening
notes, below. **A human read of this report is still required** (spec 06,
done criterion 11): see the last section.

## The security gate, item by item

| Spec 06 requirement | Status | Evidence |
| --- | --- | --- |
| No Next.js server runtime in production | Done | `output: "export"`; the image runs only `apps/server`. CI's `image` job fails if `next`, `react` or `three` are installed in it. |
| Production image holds no dev dependencies | Done | Runtime stage installs `--prod --filter "@agent-ready/server..."`. CI inspects the built image for dev and front-end toolchain packages. |
| Install scripts only for listed packages | Done | `pnpm-workspace.yaml`: `onlyBuiltDependencies: []`, `esbuild` reviewed and ignored, `strictDepBuilds: true` (a new install script fails `pnpm install`). |
| CI fails on high or critical advisories | Done | `pnpm audit --audit-level high` in CI. No known vulnerabilities on 3 Dec 2026. |
| Zero CSP violations and zero requests to other origins, every page type | Done | `apps/storefront/test/site.test.ts`: home, category, product (with and without photography), search, connect, how it works, 404, and Try the MCP opened, answered and closed. |
| Header test on every route | Done | `site.test.ts` fetches every built file and page, a 404 and `/healthz`; `apps/server/test/site.test.ts` covers `/mcp`. |
| Hostile catalogue test | Done | `apps/storefront/test/hostile.test.ts` builds the real site from injected values in every free-text field; nothing is emitted as markup or executes. |
| CSP with build-time hashes, never `'unsafe-inline'` | Done | `apps/server/src/site.ts` hashes each page's inline scripts at startup; a build with inline style attributes is refused. |
| No cookies, no third-party scripts, fonts or images | Done | No `set-cookie` on any route (tested); fonts self-hosted; zero foreign requests (tested). |
| Search input length-limited like the tool | Done | `search-client.tsx`: 200 characters, the `search_products` `query` limit. |
| Rate limiting on storefront requests | Done | Separate token bucket on the same per-client key (`SITE_RATE_LIMIT`), tested. |
| Privacy-safe logs, no query strings | Done | Logged path is a served file or `other`; tested with an email address in the query. |
| Privacy policy covers the site | Draft updated | `docs/privacy-policy-draft.md`; bracketed items still need the owner. |

## What the review checked

- **Path traversal and file read (`site.ts`):** files are indexed once at
  startup into a `Map` of known URL paths, dotfiles skipped, only allowlisted
  types kept. Each request is an exact lookup; the filesystem is never touched
  per request. `..`, `%2e%2e` and NUL bytes miss and get the 404 page.
- **XSS:** pages are pre-rendered, so no request input reaches the HTML. The
  storefront has no `dangerouslySetInnerHTML`, `innerHTML`, `eval` or
  `new Function`. Tool JSON in the panel is rendered as React text.
- **URL parameters:** `?m=` is validated against the market list; `?q=` only
  fills a controlled input; product links are always pathnames.
- **Headers and logging:** headers are constants; no request data reaches a
  header or the log.
- **Image and CI:** the image runs as `node`; secrets, `.git`, `docs` and the
  prototype are outside the build context. CI runs on `pull_request` (not
  `pull_request_target`), uses no secrets and interpolates no event data.

## Hardening notes (not vulnerabilities)

1. **`COPY . .` in both image stages.** An untracked secret file that no
   `.dockerignore` pattern matches would be copied into the image. Build from
   a clean checkout (CI and Fly do).
2. **`.json` and `.txt` are servable types.** Only Next's own payloads and
   build data are in the export today; anything placed in `out/` would be
   public.
3. **Framing and CORP headers now apply to `/mcp`.** MCP clients call it
   server to server, so this is extra hardening with no functional effect.

## Human read

- [ ] Read by **[name]** on **[date]**. Findings accepted as above, or
      comments: ______
