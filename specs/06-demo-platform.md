# Spec 06: demo platform

Project: Agent-ready catalogue server
Status: draft for Taylor's review, 2 Dec 2026. Open questions answered 2 Dec. Nothing built.
Branch: `feat/demo-platform`

## Goal

A public demo that shows the whole capability in one place. Northfield
Outdoor appears as a real-looking, high-end outdoor store with its own website.
The same catalogue is reachable by Claude, ChatGPT and other assistants through
the MCP server. A prospect can browse the shop in a browser, connect their own
assistant, ask it to shop, and follow its "View on store" links to the matching
product pages. It's read-only, has no accounts, and is clearly a fictional
store.

Taylor's decisions, 2 Dec 2026:
- **Brand:** re-skin Northfield as a premium outdoor brand, keeping the 20
  products, so the eval prompts and published results stay valid.
- **AI on the site:** none. Visitors connect their own assistant, so there's
  no API key on the server and no per-visit cost.
- **Images:** AI-generated product shots.
- **Access:** public storefront and public read-only MCP.

## Design direction

**[`docs/design-brief.md`](../docs/design-brief.md) is the design direction
for this build.** Read it in full before writing any code. As the brief itself
says (§0), where it and this spec or `CLAUDE.md` disagree, this spec and
`CLAUDE.md` win. Known differences, settled here:

- **Skills (brief §2).** Third-party skills are instructions from outside
  repos. Each one is installed only with Taylor's approval, recorded in the
  PR. Use only Anthropic's `frontend-design` unless Taylor approves more.
  Nothing is added to the runtime.
- **Frameworks and component libraries (brief §0, §4, §6): this spec allows
  them (Taylor, 2 Dec 2026).** The goal is a storefront that feels as real
  and compelling as the best demo sites, so the build uses the same
  ecosystem they do:
  - **Next.js (App Router) + React + TypeScript:** static export, with every
    page pre-rendered at build time from the catalogue.
  - **Tailwind CSS:** build-time only, no runtime cost.
  - **shadcn/ui and the brief's §6 libraries (21st.dev, Aceternity, Magic
    UI, motion-primitives):** components are copied into the repo as
    source, then re-skinned to `style.md` (brief §1 step 5). Nothing is
    loaded from those sites at runtime.
  - **Motion,** for feedback animation (brief §7).

  Each package gets its one-line justification in the build PR's
  dependency list (CLAUDE.md). The brief's §4 workflow applies from
  "build a design system from this DESIGN.md" onwards.
- **Cart and checkout patterns (brief §5 mobbin, §7 "add to cart").** Out of
  scope. Motion gives feedback on variant, currency and gallery changes
  instead.
- **Fonts and icons** are self-hosted under an open licence (for example
  SIL OFL), with the licence file committed. The brief bans Inter and Lucide
  by default (§3).
- **Prices stay as they are (£7 to £360).** "Premium" has to come from
  restraint, imagery, type and detail (brief §8), not from luxury prices.

## Scope

- **Design process, before any page is built** (brief §1, steps 1–4). Each
  step gets Taylor's reaction before the next:
  1. A blind-spot list: what great e-commerce design does that a default
     build misses. The questions that change the design go to Taylor.
  2. Three concrete references from brief §5, each described in words
     (space, type, contrast).
  3. `docs/style.md`: colours, type scale, spacing, radius, shadows, motion
     rules and a banned list (brief §3). Every page follows it.
  4. 3–4 clearly different directions, for Taylor to choose from, on one
     page (an HTML file or a Next.js page).

  Then build (brief §1, steps 5–8): port patterns and re-skin them to
  `style.md`, screenshot every page, run the de-default loop until it's
  empty, and finish with a critique and accessibility pass. The PR records
  which reference drove each decision.
- **Storefront (`apps/storefront`)**, a Next.js static export built from the
  same catalogue the MCP server uses (`loadCatalog()`, read at build time),
  so the site and the assistant can never disagree. The export is served by
  the existing server from the same origin as `/mcp`. There's no second
  server process.
  - **Pages:** home (brand story, featured collections); a page per
    category (jackets, footwear, bags, camping, accessories); a product page
    for each of the 20 products, at the path the fixture's `url` already uses
    (`/products/<id>`); search; and an "About this demo" page.
  - **Product page:** images, a display-only variant picker, price in the
    visitor's chosen market currency (GB, US, DE, FR, IE; chosen with a
    selector, never by tracking), stock by variant, shipping options and
    costs for the chosen country, returns policy, and attributes (weight,
    waterproof rating, fill and so on).
  - **Search:** runs in the browser, using the same ranking function as
    `search_products` (`apps/server/src/ranking.ts`, which is pure
    TypeScript), over the same catalogue, with the same filters. What a
    shopper finds by typing matches what an assistant finds through the
    tool.
  - **No cart, checkout, account or payment.** Wherever a real store would
    say "Add to bag", a clear notice says this is a demo store.
  - **Premium, original visual design:** typography, spacing and a restrained
    palette. It must not imitate any real brand's name, logo, look or copy.
  - Accessible (WCAG 2.2 AA checked with axe, as in spec 04), responsive
    from 360px, and fast. Pages are pre-rendered, React components hydrate
    only where they're interactive, and there's a stated JavaScript and
    page-weight budget, set in the first build PR.
- **"Connect your assistant" page:**
  - Step-by-step setup for Claude (custom connector, No sign-in), taken from
    `docs/deploy.md` with its sources and checked-on dates.
  - The same for ChatGPT developer mode, marked unverified until it's tested
    (spec 05 rule).
  - The MCP URL with a copy button.
  - Example prompts for each tool, linked to the product pages they should
    lead to.
  - A plain explanation of what the assistant can and can't do (read-only,
    no orders).
- **"How it works" page:** a public version of the explainer, covering the
  request flow, the four tools, the eval headline (only from
  `evals/reports/`, cited by path and date), and the privacy summary.
- **Product imagery:**
  - 2–4 AI-generated studio shots per product, in one consistent art
    direction (background, lighting, angle), for the 20 products.
  - Stored in the repo, optimised (WebP or AVIF plus a fallback, with
    responsive sizes) and served from the same origin.
  - Each image has real alt text, and the site states once that the product
    photography is AI-generated and illustrative.
  - Art direction follows brief §8: one shoot and one look (the same
    backdrop, light direction, lens and crop), a fixed shot list (a hero
    on the backdrop, a detail or texture close-up, an optional in-use
    shot), and no text or logos. Every image is checked against the
    catalogue (colour, product type) before use. The reusable prompt
    block goes in the image PR.
  - **A test batch comes first:** 3 products of different kinds, the
    Fellside Waterproof Jacket (`nf-001`), the Scree Mid Hiking Boot
    (`nf-005`) and the Bothy 2 Tent (`nf-010`), with a hero and a detail
    shot each, plus one in-use shot. Taylor reviews the batch and its cost,
    then sets the budget for the other 17 products. Nothing is generated
    without Taylor's go-ahead.
- **Catalogue changes (a fixture change, not a contract change):**
  - `image_url` and `url` point at the deployed origin, replacing
    `northfield.example`.
  - The store name and copy move to the premium brand.
  - Prices, stock, shipping and product ids are unchanged, so eval
    expectations hold. Any change to these is a separate, declared decision,
    followed by a regrade.
  - The MCP UI resources' CSP image domains then pick up the new origin
    automatically (`imageOrigins`, PR #9).
- **One deployment:** the storefront, `/mcp` and `/healthz` are served from
  the same Fly app, so every "View on store" link resolves.
- **Security, for a public read-only demo:**
  - No cookies and no sessions. The currency and country choice lives in the
    URL. No analytics or third-party scripts, fonts or images.
  - Strict response headers on every page:
    - `Content-Security-Policy` (`default-src 'self'`, no framing). Scripts
      come only from the same origin. Next.js's inline bootstrap scripts are
      allowed by their hashes, computed at build time, never by
      `'unsafe-inline'`;
    - `Strict-Transport-Security`;
    - `X-Content-Type-Options: nosniff`;
    - `Referrer-Policy: strict-origin-when-cross-origin`;
    - `Permissions-Policy` with everything off.
  - All catalogue text is escaped on output, which React does by default.
    `dangerouslySetInnerHTML` is banned outside the CSP-hashed bootstrap
    scripts. A test feeds hostile catalogue values through every page.
  - Search input is length-limited and validated like the tool inputs.
  - Rate limiting is extended to storefront requests, using the per-client
    key from PR #14. Static assets get long cache lifetimes.
  - Request logs use the same privacy-safe fields as the MCP server, with no
    query strings or search text. The privacy policy draft is updated to
    cover the site.
  - A dependency audit runs in CI. The production image stays production-only
    (PR #14).

## Out of scope

- Any live AI on the site, a chat panel, or an API key on the server.
- Cart, checkout, payments, accounts, wishlists, reviews or newsletters.
- A real brand, real products, or anything that could pass for a real
  shop's offer. Every page carries a demo notice.
- A custom domain (an option for later; see open questions).
- ChatGPT app directory submission (spec 05's ChatGPT pack).
- Changing prices, stock or the product line-up (see Catalogue changes).

## Interfaces it depends on

- From 01/02: `loadCatalog()`, the `CatalogItem` types, the ranking function
  and filters, `createServer()`, the rate limiter and client key, and the log
  format.
- From 04: the `ui://` resources keep working, and gain real images.
- From 03: the eval prompts and results; reran only if the catalogue's
  selection-relevant data changes.
- Provides to 05: real product URLs, real images for the directory
  screenshots, and a public documentation and privacy URL on the site.

## Done criteria

1. Every product page, category page and search result renders from the
   catalogue, and a test checks each of the 20 product URLs returns 200.
2. Site search and `search_products` return the same top results for the
   eval prompts' queries (test).
3. In Claude, connected by URL, a "View on store" link from each tool result
   opens the matching product page (checked by hand, date recorded).
4. axe reports no serious or critical issues on the home, category, product,
   search and connect pages.
5. A test asserts the security headers on every route. No page makes a
   request to another origin (browser test).
6. The hostile-catalogue test shows no unescaped output.
7. Images: 20 products × 2–4 shots, with alt text, optimised, and with total
   page weight under a stated budget (set in the PR).
8. The eval suite still passes against the updated fixture (deterministic
   tests). If the selection-relevant data changed, the results are regraded
   and the README numbers updated from the new reports.
9. The privacy policy draft and `docs/deploy.md` are updated for the site.
10. `docs/style.md` exists, the chosen direction is recorded, and each page's
    PR lists the de-default loop's findings and the critique-pass changes
    (brief §1, steps 7–8). No item from the banned list (brief §3) appears.
11. **Security gate, blocking deployment:**
    - No Next.js server runtime in production (static export only).
    - The production image contains no dev dependencies.
    - Package install scripts are allowed only for listed packages
      (pnpm `onlyBuiltDependencies`).
    - CI fails on high or critical advisories (`pnpm audit`).
    - A browser test records zero CSP violations and zero requests to
      other origins on every page type.
    - The header test covers every route.
    - A security review of the full change (the `security-review` skill
      plus a human read of the findings) is attached to the PR, with every
      finding fixed or explained.

## Decisions on the open questions (Taylor, 2 Dec 2026)

1. **Brand name:** keep "Northfield Outdoor". The eval prompts and
   results are unchanged.
2. **Prices:** keep the current prices. The eval results stay valid, and
   the premium feel comes from the design (see Design direction).
3. **Images:** a 3-product test batch first (see Product imagery), then
   Taylor sets the budget for the rest.
4. **Domain:** keep `dry-water-8759.fly.dev` for now.

## Open questions for Taylor

1. **Image generator:** which tool, and the spend limit for the test
   batch? Nothing is generated until this is answered.
2. **Skills:** besides Anthropic's `frontend-design`, should any skill
   from brief §2 be installed? (Each one is an outside repo's
   instructions.)
