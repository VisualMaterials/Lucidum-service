# Spec: bring the Northfield storefront to real e-commerce finish

Status: **approved 7 Dec 2026; all five §9 decisions taken (see §9). Build starts at S1.**
Scope: `apps/storefront` (Next.js static export). The three.js fell hero stays (PR 27, live as Fly v7).
Companion file: [`image-prompts.md`](image-prompts.md), the shot list and the ChatGPT/Gemini prompts.

Ground rules carried over from the project: real facts only, every price, size, stock level and delivery
time comes from the catalogue, AI-generated images are labelled as illustrative, no cookies or trackers,
and nothing is published without Taylor's go-ahead. The reference store is **inspiration for structure and
restraint only**: none of its branding, copy, imagery, wordmark, arrow glyph or colours is reused.

---

## 1. The verdict in one paragraph

The reference store feels real because of three things, and none of them is the code: **photography
covers every product and most of the page**, **the type is quiet so the photos can be loud**, and
**every retail component a shopper expects is there and boringly correct** (announcement strip, mega
menu, product carousels, filter and sort, sticky buy box, details band, "more from" carousel, a
designed 404). Northfield today has a strong hero and a careful buy path, but 17 of its 20 products show
"Photography to come", its headlines are set like a startup landing page (Archivo 800 at 38 to 67px), the
layout sits in a 1240px column with wide margins, and most of those retail components don't exist. So the
gear change is: **(1) shoot the whole range, (2) a design system v2 that is quieter and full-bleed,
(3) build the missing components, (4) put the assistant capabilities inside those components** so the
store reads as a working case study, not a demo with a banner.

---

## 2. Teardown of the reference (outsidersstore.com, viewed 7 Dec 2026, desktop 1440px)

Measured with the browser's computed styles unless marked *observed* (seen in screenshots) or
*inferred*. Mobile was not checked: the browser window would not resize in this session, so every
mobile note below is **unverified**.

### 2.1 Type
- **One sans for everything functional:** Libre Franklin. Body and UI 15px / 21px line-height, weight
  400, colour `#333333`. Product card text 13px, weight 400. No bold anywhere in the shop grid.
- **One serif for voice:** Eczar 400, used for the product title on the product page (18px), the
  details headings ("Product details", "Features", 18px) and the pop-up heading. The wordmark is also a
  serif (*observed*).
- **No display sizes in the shop.** The largest text in the commerce areas is 18px. Scale comes from
  photography, not type. Headlines only appear as artwork inside campaign images.
- Letter-spacing normal, sentence case, no uppercase labels except the cookie button.

### 2.2 Colour
- Page white `#FFFFFF`, text `#333333`, product image tiles on a flat light grey (`#F4F4F4` on the
  details band; the product photos carry a matching grey backdrop, *observed*).
- Primary button: filled `#333333` with white text ("Add to Bag"); secondary: white with a 1px `#333` border.
- **Colour appears in big fields, not in UI**: the mega menu is a full-height sage green panel
  (*observed*); campaign photography supplies everything else. One dark green `rgb(10,87,56)` appears in
  the sign-up button.

### 2.3 Layout and grid
- **Full-bleed.** Collection grid: 4 columns at 352.5px in a 1440px window, so **10px gutters and no
  outer margin**. Images touch the window edges.
- Product card: image 345×504 in the home carousel (about 2:3 portrait), then three 13px lines: brand,
  "Name - Colour", price. A small text badge sits top-left on the image ("Restock").
- Header 62px tall: hamburger and five text links on the left, wordmark centred, a search field with an
  underline plus account and bag icons on the right. Transparent over the hero, white once scrolled
  (*observed*).
- Section rhythm on the home page (11,880px tall in total), in order:
  1. Full-bleed campaign hero (768px) with a small brand lock-up top-left, a handwritten quote and a
     "Shop Now" link with a long arrow bottom-left.
  2. A one-line announcement row (seasonal returns notice), label left, sentence right.
  3. Three equal image tiles (Winter outerwear, Gift guide, a single product) with a caption bottom-left.
  4. A brand line in small type, right-aligned.
  5. A horizontally scrolling lookbook of people photographed head to toe on a grey studio sweep, one
     brand name under each (about 6,000px of scroll).
  6. "New Arrivals" product carousel with "Shop The Latest →" on the right.
  7. Two-up: a flat-lay of shoes from above and a cropped portrait, each captioned.
  8. Journal: a two-thirds image and a one-third image, each with a title and "Read →".
  9. A full-bleed landscape film or image with a short paragraph over it.
  10. Footer: wordmark, newsletter field with an underline, phone number, three columns of links,
      payment marks, socials, copyright.
- **Captions sit bottom-left on the image, 13 to 15px, no overlay box.** Links are words plus a long
  thin arrow, never buttons.

### 2.4 Collection page
- About 100px of white space, then a toolbar row: collection name left; Filter, Sort and two grid-density
  toggles right. No banner, no description.
- 4-up grid, 10px gutters, grey image tiles. Hovering a tile did **not** swap the image in our check
  (*observed*), so there's no hover-image pattern to copy; we add one anyway (§5.3).
- Sort options: featured, most relevant, best selling, A–Z, Z–A, price both ways, date both ways.

### 2.5 Product page
- **Left 60%: a two-column grid of large images** (front, back, then detail crops), edge to edge with
  thin gutters, about 8 images. **Right 40%: a sticky buy panel, vertically centred**, holding: brand
  link, serif title (18px), SKU, a two-line description with "Read more", a size select, and a joined
  pair of a price box and a filled "Add to Bag" button. A "Notify when available" button replaces it when
  out of stock.
- Below the gallery: a grey band per section ("Product details", "Features"), serif heading on the left,
  a hairline-ruled list on the right.
- Then "More from [brand]" as a product carousel with "Shop [brand] →".

### 2.6 Other patterns worth noting
- **Mega menu:** full-height colour panel sliding over the left half, link list on the left and one
  editorial image card with a caption.
- **404:** a full-screen editorial photograph, not an error message.
- **Cart:** a slide-out "push cart" with items, a shipping section and a footer (*inferred* from section
  names; not opened, to avoid adding to a real basket).
- **What we won't copy:** the cookie consent wall and the email capture modal (Northfield sets no
  cookies and collects no emails: that is itself a design point), the third-party review widget.

---

## 3. Gap analysis: Northfield today vs. the bar

Checked on the live site at 1440px on 7 Dec 2026.

| Area | Northfield now | The bar | Size of gap |
| --- | --- | --- | --- |
| **Product photography** | 3 of 20 products shot (nf-001, nf-005, nf-010); 17 show a T-shirt icon and "Photography to come", including in the "More jackets" list | Every product has 4 to 8 consistent shots | **Largest gap.** Nothing else matters as much |
| Editorial imagery | One landscape (Bothy 2 in-use) and the 3D hero; category pages use contour-line SVG headers | Campaign hero, category tiles, lookbook, flat-lays, journal images, full-bleed landscape | Large |
| People | None, by an art-direction rule (no people) | People carry about half of the reference home page | Decided 7 Dec 2026: fictional AI models, labelled illustrative (§9, Q1) |
| Type | Archivo 800, tracking −0.03em, 38–67px headings everywhere; reads as a SaaS landing page | Small, regular-weight UI type; a serif for voice; no display sizes in the shop | Large, cheap to fix |
| Layout | 1240px centred column with ~5vw margins; images inside the column | Full-bleed, 10px gutters, images to the edge | Large, cheap to fix |
| Colour | Tinted paper `#EEF1EB` page with `#DADFDA` photo tiles: low contrast between page and tile | White page, light grey tiles, colour only in big fields | Medium |
| Header | Logo left, category links, search, market select, a dark "Try the MCP" button | Nav left, centred wordmark, search field, account, bag | Medium. Basket and sign-in exist on the server (specs 04, 05) but have no presence in the header |
| Home sections | Hero → "Photographed this season" → one scene → "The range" list → assistant box | 9 to 10 distinct sections with carousels and image tiles | Large |
| Collection | Contour header, 4-up grid, no toolbar | Toolbar with count, filter, sort, density | Medium |
| Product page | One large image + 3 thumbs; buy box; spec table; returns; "More jackets" as a text list | Image grid, sticky buy box, details band, carousel | Medium |
| States | Good: low stock, out of stock and sizes are designed | Plus "notify me", delivery promise, restock badge | Small, and Northfield can beat the reference here with real data (§6) |
| 404, empty search | Plain | Editorial | Small |
| Footer | Clean, 4 columns | Similar | Small |

Where Northfield is **already ahead** and should keep its lead: the buy path is plain HTML and calm;
stock and delivery are stated precisely per country; the demo notice is honest; there are no cookies or
trackers; the 3D hero is genuinely distinctive.

---

## 4. Design system v2 ("Survey, quieter")

Replaces the type and layout parts of `docs/style.md`; the idea (a survey of the hills, with weather)
and the calm buy path stay. Values marked *tune* get final numbers in the prototype step (§8, step 0).

### 4.1 Type
- **Newsreader** (Production Type, SIL OFL, available on Fontsource as `@fontsource/newsreader`;
  self-host the WOFF2 like Archivo) for the wordmark, product titles, section titles and editorial
  captions. Weight 400 only, optical size "Display" above 32px. This is the voice.
- **Archivo** stays for UI and body, but at **400 and 500 only**. Weight 800 is retired from the shop
  (kept only if the hero headline needs it, decided in the prototype).
- **Archivo Narrow** stays for spec tables, grid references, SKU and prices in tables.
- Scale (px): **12 · 13 · 15 · 18 · 24 · 32 · 48 · 72**. Shop UI lives at 13 and 15. Product title on
  the product page: Newsreader 32 (desktop) / 24 (mobile). The home hero headline: Newsreader 72, line
  height 1.0, tracking −0.01em (*tune*).
- Sentence case everywhere. Small caps or uppercase only for the 12px badge ("Low stock", "Only 2 left").

### 4.2 Colour
| Token | Value | Use |
| --- | --- | --- |
| `canvas` | `#FAFAF8` (*tune*) | Page background: near-white so the photo tiles read as objects |
| `tile` | `#DADFDA` | Product image tiles; equals the measured shoot backdrop, so frames are seamless |
| `band` | `#EEF1EB` | The old paper colour, now used for detail bands and the announcement strip |
| `ink` | `#17201C` | Text, primary button fill |
| `ink-2` | `#4A544F` | Secondary text |
| `rule` | `#D9DED7` (*tune*) | Hairlines |
| `water` | `#1F4E8C` | Links, focus, selected size: "you can act here" (unchanged rule) |
| `moss` / `alert` | unchanged | Stock states |
| Fields | moss `#C8D2C0`, fog `#D8DDD8`, peat `#3B3027`, glacier `#C9D7DB` (*tune*) | Full-height mega-menu panels and one colour band per page, never UI fills |
| Film | `#0F1512` | The assistant set piece (unchanged) |

Contrast is re-measured on `canvas` in the build; all text stays at WCAG 2.2 AA.

### 4.3 Grid and spacing
- **Full-bleed 12-column grid, 10px gutters, 0 outer margin for imagery**; text blocks get a 24px
  (mobile 16px) inset so they never touch the edge.
- Product grid: 4-up desktop, 3-up from 1024px, 2-up mobile, with a density toggle (2-up "large" on
  desktop).
- Vertical rhythm: sections separated by 96px desktop / 64px mobile; inside a section, 16 / 24 / 40.
- Image ratios: products **4:5** (keeps the existing shoot; the reference's 2:3 is not worth a re-crop),
  editorial tiles 4:5 and 3:2, full-bleed bands 16:9 desktop / 4:5 mobile with art-directed crops.

### 4.4 Components (new or rebuilt)
Every component below ships with its empty, loading, error and reduced-motion states designed.

1. **Announcement strip**: 36px, `band` colour, one line of real fact (e.g. the next-day UK delivery
   cut-off from the catalogue's shipping data) and one link. Dismissible for the session.
2. **Header**: 62px. Left: menu button plus Jackets · Footwear · Packs · Camping · Accessories. Centre:
   the Newsreader wordmark with the survey mark. Right: a search field with an underline, **Ask** (opens
   the assistant panel, replaces the dark "Try the MCP" button), Account, Bag with a count. Transparent
   over the fell hero, `canvas` with a hairline once scrolled. Market selector moves to the footer and
   the account menu.
3. **Mega menu**: full-height field-colour panel; link list left (sub-categories from the catalogue,
   "All jackets", counts); one editorial image card right with a caption. Keyboard and screen-reader
   complete.
4. **Search overlay**: opens from the header field; instant results from the same ranking as
   `search_products`; shows 4 product cards, category matches, and "Ask your assistant instead" with
   the query prefilled (§6).
5. **Product card**: 4:5 tile; hover or focus shows the second angle (crossfade 200ms; none under
   reduced motion); 12px badge top-left from real stock ("Only 2 left", "Out of stock"); below, three
   13px lines: category, name, price + stock dot. The whole card is one link.
6. **Product carousel**: scroll-snap rail, 4.3 cards visible on desktop (the cut-off card signals
   scroll), previous/next buttons, a "See all" text link with our own arrow glyph (a contour-style tick,
   not the reference's long arrow).
7. **Image tile with caption**: caption bottom-left in Newsreader 18 on the image, white or ink by a
   per-image setting; no overlay box; a 6% gradient only if contrast needs it.
8. **Editorial split**: two-thirds + one-third images with title and "Read" link under each.
9. **Full-bleed band**: image or 8s video loop (muted, poster frame, paused off-screen), a short
   paragraph bottom-left.
10. **Collection toolbar**: name and count left; Filter, Sort, density right. Filter is a right drawer:
    size, price, in stock in your country, delivered by a date (real: `arrive_by` from spec 02), weight.
11. **Product gallery**: two-column image grid on desktop (hero, second angle, detail, in-use, on-body),
    swipe carousel with a counter on mobile. Click opens a full-screen zoom.
12. **Sticky buy panel**: vertically centred in the right 40%: category link, Newsreader title, SKU,
    price, two-line description with "Read more", size buttons (kept: buttons beat a select for
    thumbs and show stock at a glance), stock line, delivery promise (§6), **Add to bag** (see §9, Q2)
    plus the assistant entry, and returns in one line.
13. **Details band**: `band` background; Newsreader heading left; hairline-ruled rows right for
    Specification (from attributes), Features (from description and tags), Delivery and Returns.
14. **Bag drawer**: slides from the right; lines, quantity, delivery options for the selected country,
    the demo notice, "Continue in your assistant" and "Checkout" (the existing checkout page).
15. **Footer**: wordmark and one-line truth ("A fictional store, built to show how a catalogue is
    shopped by AI assistants"), market selector, link columns, "No cookies. No trackers." as a stated
    feature, the illustrative-images note.
16. **404 and no results**: a full-bleed landscape with one line and a search field.

### 4.5 Motion
Feedback only in the buy path (size select, add to bag, drawer). The experience layer (fell hero,
assistant film) is unchanged. Page transitions: View Transitions API for card → product image where
supported, instant otherwise. Everything honours `prefers-reduced-motion`.

---

## 5. Page by page

### 5.1 Home (top to bottom)
1. Announcement strip.
2. **Fell hero** (unchanged engine). The overlay chrome is restyled to v2: Newsreader headline, the
   featured product card in v2 card style, the conditions switcher kept.
3. **Three category tiles**: Jackets, Footwear, Camping (editorial images E3–E5).
4. **"New this season" carousel**: all 20 products once shot.
5. **Lookbook rail "Worn on the fell"**: six full-length studio portraits (Q1 decided yes) each linking
   to the product worn; otherwise six product-in-landscape images.
6. **The assistant band** (dark film colour, full-bleed): "Shop this store from your assistant." The
   existing Try-MCP film plays here, with three real example prompts as cards (§6.1).
7. **Two-up**: footwear and accessories flat-lay (E7) + a packs image (E8).
8. **Field notes (journal)**: two-thirds "How this store talks to assistants" (links How it works) +
   one-third "Packing for a wet weekend" (a real `plan_trip_kit` run, §6).
9. **Full-bleed band**: hill-fog landscape loop with a line about delivery and returns.
10. Footer.

### 5.2 Category
Toolbar, then the grid; one full-width editorial tile after row 2 linking to a field note or the
assistant ("Not sure which shell? Ask what fits a wet weekend under £150"). The contour header retires.

### 5.3 Product
Gallery left, sticky buy panel right, details band, "Goes with" carousel (from the item's `compatibility`
data, the same data behind the `compatible_with` filter from spec 02), "More jackets" carousel, recently viewed (session storage only).

### 5.4 Search, Connect, How it works, Checkout, Account
- Search: the overlay plus a full results page with the same toolbar as category.
- Connect and How it works: restyled to v2 as journal pages (Newsreader titles, full-bleed images, the
  diagram). Eval figures quoted only from `evals/reports/`, with path and date.
- Checkout: the existing page restyled as a proper order summary (lines, delivery, totals), with a clear
  line that the basket was built by the assistant and that no payment is taken.
- **Account (new page)**: sign in with a fictional demo account (spec 05), then orders, saved sizes and
  the exchange flow, each showing "Your assistant sees this too".

---

## 6. Where the MCP and AI capabilities live in the store

The principle: **every assistant capability appears at the exact point in the shop where a shopper
would want it, as a normal retail component, with a quiet "same data your assistant uses" line.** No AI
runs on the page. Each surface either computes its answer at build from the real tools (as
`lib/mcp-demos.ts` already does) or calls the live server on the deployed origin, and offers to continue
in Claude or ChatGPT with the prompt prefilled.

| # | Surface | Where | Tool(s) it shows | Real or simulated |
| --- | --- | --- | --- | --- |
| 6.1 | **Ask panel** (header "Ask") | Every page | The Try-MCP film, then three prompts tied to the current page | The film is a replay of a real recorded call; "See a real call" hits the live server |
| 6.2 | **Delivery promise** | Buy panel, bag drawer | `get_shipping_options` + the spec 02 arrival estimate: "Order today, arrives Wed 9 Dec – Thu 10 Dec to the UK" | Real data, computed in the browser from the catalogue |
| 6.3 | **Find my size** | Buy panel, next to sizes | `recommend_size` (and `get_my_sizes` when signed in) | Real tool call to the live server |
| 6.4 | **Goes with what you own** | Product page "Goes with" | The item's `compatibility` data and the `compatible_with` search filter (e.g. stove and canister thread); the `compare_with` prompt for "how is this different from…" | Real data |
| 6.5 | **Delivered by** filter | Collection and search filter drawer | `search_products` with `arrive_by` | Real, same ranking as the tool |
| 6.6 | **Ask instead** | Search overlay and no-results | `search_products` with the typed query, shown as the tool call it would make | Real; opens Claude or ChatGPT with the prompt |
| 6.7 | **Plan a trip kit** | Field note on the home page; Camping category tile | `plan_trip_kit` prompt; the article is one real recorded run | Recorded from the live server, dated |
| 6.8 | **Basket handoff** | Bag drawer, checkout | `create_basket`, `add_to_basket`, `start_checkout` | Real: checkout already reads the assistant's basket |
| 6.9 | **Your account** | Account page | `get_my_orders`, `get_my_sizes`, `request_exchange` | Real against fictional demo accounts; the exchange is simulated, as it is in the server |
| 6.10 | **Agent-ready mark** | Footer and How it works | Links the case study and eval reports | Facts only from `evals/reports/` |

ChatGPT is labelled **unverified** in every surface until it's tested (phase 2 README, choice 6).

---

## 7. Imagery

Full list and prompts in [`image-prompts.md`](image-prompts.md). Summary:

- **Product studio set:** 17 products × hero, second angle, detail = **51 images**, plus 2
  regenerated details (nf-001, nf-010) = **53**. Same shoot block as the existing three so the range
  reads as one shoot.
- **On-body (approved 7 Dec 2026):** 8 full-length studio portraits for the lookbook and the clothing product
  pages.
- **Editorial:** 12 images (category tiles, flat-lays, journal, full-bleed bands, mega-menu cards, 404).
- **Video (optional, later):** 2 loops (fog band, rain on a shell). Not needed for the first build.

Taylor generates in ChatGPT or Gemini; the build session runs every image through the existing framing
script and the anatomy and consistency checks in `docs/storefront/art-direction.md` before use.

---

## 8. Build plan

**Step 0: design prototype (no production code).** One static HTML file with the v2 tokens and three
screens at 1440px and 390px: home (top half), category, product. Rendered with Playwright to
screenshots, which go to Taylor before any real build. Uses existing photos plus grey placeholders.
Taylor asked for screenshots of the design as it develops: each session below also posts before/after
screenshots at both widths.

Then, one branch and one spec each:

| Session | Branch | Depends on | Output |
| --- | --- | --- | --- |
| S1 Design system v2 | `finish/01-system` | Step 0 approved | Tokens, fonts, grid, header, mega menu, footer, announcement strip, 404 |
| S2 Shop grid | `finish/02-grid` | S1 | Product card, carousel, category page, toolbar, filter drawer, search overlay and page |
| S3 Product page | `finish/03-product` | S1 | Gallery, sticky buy panel, details band, carousels, delivery promise, size finder |
| S4 Home | `finish/04-home` | S1, S2 | All home sections, hero chrome restyle |
| S5 Assistant surfaces | `finish/05-assistant` | S2, S3 | Ask panel, bag drawer and handoff, account page, field note |
| S6 Imagery | `finish/06-images` | Taylor's images | Framing, WebP sets, alt text, manifest; swaps placeholders |

S2, S3 and S5 can run in parallel after S1. S6 can land at any point once images exist.

**Acceptance for every session:** the de-default loop from the brief (§1.7) until empty; WCAG 2.2 AA;
full keyboard path; strict CSP still passes; the hostile-data test passes; no product data hard-coded;
LCP under 2.5s on a throttled 4G profile for home, category and product; screenshots at 1440 and 390.

---

## 9. Decisions for Taylor

1. **People in the photography? DECIDED 7 Dec 2026: yes, fictional AI-generated models, labelled illustrative.** The reference leans on people for about half its home page. The
   current art direction says no people. Recommendation: **yes, fictional AI-generated models in a
   studio lookbook and on-body product shots**, labelled illustrative like the rest, no likeness of any
   real person. Without it, the store will look like a catalogue, not a shop.
2. **"Add to bag" on the site? DECIDED 7 Dec 2026: yes, writing to the shared demo basket.** The brief's read-only rule is replaced. Recommendation was: **yes**: it writes to the same demo basket the
   assistant uses (spec 04), so a shopper can start a basket on the site and finish it in Claude, or the
   reverse. Still no payment, still the demo notice. This is the strongest single proof that the site and
   the assistant share one store. It changes the "read-only shop" rule in the brief, so it's your call.
3. **Typeface pairing: DECIDED 7 Dec 2026: Newsreader + Archivo.**
4. **Video loops: DECIDED 7 Dec 2026: later.** The full-bleed band is built video-ready with stills.
5. **Step 0 prototype or straight to S1: DECIDED 7 Dec 2026: straight to S1.** The *tune* values are settled in the app, with screenshots at 1440 and 390 as each section lands.

## 10. Sources
- Reference: https://www.outsidersstore.com, home, `/collections/mens-outerwear` and one product page,
  viewed 7 Dec 2026; measurements from the browser's computed styles.
- Live Northfield: https://dry-water-8759.fly.dev, viewed 7 Dec 2026.
- Repo: `apps/storefront`, `docs/style.md`, `docs/storefront/art-direction.md`, `storefront-design-brief.md`.
- Newsreader licence and package: https://fontsource.org/fonts/newsreader/about ,
  https://github.com/productiontype/Newsreader (OFL, checked 7 Dec 2026).
