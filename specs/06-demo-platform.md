# Spec 06: demo platform

Project: Agent-ready catalogue server
Status: draft for Taylor's review, 2 Dec 2026. Nothing built.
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

## Scope

- **Storefront (`apps/storefront`)**, server-rendered HTML from the same
  catalogue the MCP server uses (`loadCatalog()`), so the site and the
  assistant can never disagree.
  - **Pages:** home (brand story, featured collections); a page per
    category (jackets, footwear, bags, camping, accessories); a product page
    for each of the 20 products, at the path the fixture's `url` already uses
    (`/products/<id>`); search; and an "About this demo" page.
  - **Product page:** images, a display-only variant picker, price in the
    visitor's chosen market currency (GB, US, DE, FR, IE; chosen with a
    selector, never by tracking), stock by variant, shipping options and
    costs for the chosen country, returns policy, and attributes (weight,
    waterproof rating, fill and so on).
  - **Search:** uses the same ranking function as `search_products`
    (`apps/server/src/ranking.ts`), with the same filters. What a shopper
    finds by typing matches what an assistant finds through the tool.
  - **No cart, checkout, account or payment.** Wherever a real store would
    say "Add to bag", a clear notice says this is a demo store.
  - **Premium, original visual design:** typography, spacing and a restrained
    palette. It must not imitate any real brand's name, logo, look or copy.
  - Accessible (WCAG 2.2 AA checked with axe, as in spec 04), responsive
    from 360px, and fast: no client-side framework, with JavaScript only
    where it earns its place (the variant picker, the currency selector).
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
  - Generation is a separate, budgeted step that Taylor approves before any
    credits are spent.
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
    - `Content-Security-Policy` (`default-src 'self'`, no inline scripts, no
      framing);
    - `Strict-Transport-Security`;
    - `X-Content-Type-Options: nosniff`;
    - `Referrer-Policy: strict-origin-when-cross-origin`;
    - `Permissions-Policy` with everything off.
  - All catalogue text is escaped on output; a test feeds hostile catalogue
    values through every template.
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

## Open questions for Taylor

1. **Brand name:** keep "Northfield Outdoor", or a new premium name? A new
   name means updating the eval prompts that say "Northfield", with a rerun
   only if wording changes affect results.
2. **Price positioning:** today's GBP prices run from £7 to £360. Keep them
   (results stay valid), or raise them to premium levels (budget prompts and
   results would need redoing)?
3. **Image budget and tool:** about 40–80 images. Which generator and what
   spend limit? The images must be original, with no real brands or logos.
4. **Custom domain** later, for example `northfield-demo.<your domain>`, or
   keep `dry-water-8759.fly.dev`?
