# Northfield Outdoor: style guide (direction A, Survey)

Chosen by Taylor on 2 Dec 2026 from [`storefront/directions.html`](storefront/directions.html).
Amended on 3 Dec 2026 for stage 2, the experience layer, from
[`storefront/stage-2-proposal.md`](storefront/stage-2-proposal.md).
This is the design system for spec 06. Every page and component follows it.
The rationale is in [`design-brief.md`](design-brief.md) and
[`storefront/decisions.md`](storefront/decisions.md).

## v2, "Survey, quieter" (7 Dec 2026)

[`specs/storefront-finish/README.md`](../specs/storefront-finish/README.md) §4 replaces the **colour,
type and layout** parts of this guide; the idea, the two registers and the motion rules below still
hold. Where the two disagree, v2 wins. In short:

- **Type:** Newsreader 400 (wordmark, titles, captions; optical size follows font size, instanced to
  one weight in `apps/storefront/src/fonts/`), Archivo 400/500 for UI and body, Archivo Narrow 500 for
  specs and counts. Weights 600 and 800 are retired. Scale (px): 12 · 13 · 15 · 18 · 24 · 32 · 48 · 72.
- **Colour:** `canvas` #FAFAF8 page, `tile` #DADFDA photo tiles, `band` #EEF1EB strip, bands and
  footer, `rule` #D9DED7. Field colours (moss #C8D2C0, fog, peat, glacier) only as full-height panels.
  `water` still means "you can act here".
- **Layout:** full-bleed; text inset 24px (16px under 768px); header 62px (56px).

Contrast, measured for the build (WCAG 2.2 AA; large text needs 3:1):

| Pair | Ratio |
| --- | --- |
| ink on canvas | 15.95:1 |
| ink-2 on canvas / band / tile | 7.52 / 6.89 / 5.82:1 |
| water on canvas / band | 7.95 / 7.29:1 |
| alert on canvas / tile | 6.19 / 4.79:1 |
| ink / ink-2 on field moss (menu) | 10.66 / 5.03:1 |
| inactive menu category (48px) on field moss | 3.95:1 |

## The idea

**The brand as a survey of the hills, and the hills have weather.** Northfield
describes its kit the way an Ordnance Survey sheet describes a fell: precisely
and calmly. On the home page the map comes alive: the contour lines lift off
the paper into a real-time 3D fell and the weather comes in over it. The
product is the thing that cuts through the weather.

- **One memorable element: the contour map.** It's the stage. It lifts into
  terrain on the home page, sets each category's hill, and carries the weather.
  It isn't general decoration.
- **Two registers that never mix:**
  - **The experience is loud:** WebGL terrain, weather, layered imagery and
    the "Try the MCP" film.
  - **The buy path is calm:** price, sizes, stock, delivery and the demo
    notice. Always plain HTML, legible from the first paint, never animated
    beyond the feedback below, and never over moving WebGL or video.

## Colour

Light theme only. The paper is the brand. Everything follows
`prefers-reduced-motion`, and text meets WCAG 2.2 AA. Contrast ratios below
are measured on paper.

| Token | Hex | Use | Contrast |
| --- | --- | --- | --- |
| `paper` | `#EEF1EB` | Page background | n/a |
| `card` | `#F7F8F4` | Raised surfaces: gallery frame, demo notice | n/a |
| `ink` | `#17201C` | Text, primary lines | 14.6:1 |
| `ink-2` | `#4A544F` | Secondary text, captions | 6.9:1 |
| `rule` | `#C9CFC6` | Hairlines, dividers, size borders | decorative |
| `contour` | `#9C6B3C` | Contour lines and large map labels only, **never body text** | 4.0:1 (large text and lines only) |
| `contour-deep` | `#7A512A` | Small contour-coloured text, e.g. grid references | 6.1:1 |
| `water` | `#1F4E8C` | **The one accent:** links, focus rings, the selected size, the demo notice's link | 7.3:1 |
| `moss` | `#2F4A3C` | "In stock" | 8.5:1 |
| `alert` | `#A63A1F` | "Only N left" and "Out of stock" | 5.7:1 |

**Condition palette** (WebGL only, as fog and sky; never UI fills):

| Condition | Fog and horizon | Notes |
| --- | --- | --- |
| Clear | `#EEF1EB` (the paper) | The fell dissolves into the page at its edges |
| Rain | `#C4CCC8` | The sky darkens towards the zenith; the ground is wet |
| Hill fog | `#D8DDD8` | The cloud layer sits below the summit |
| Snow | `#E5E8E4` | Snow above about 350 m, on gentle slopes only |

**The MCP film** is the one dark surface: `#0F1512` with paper-coloured type,
request light `#8FB4FF` and answer light `#E6B98A`. It's a projection screen,
not a second theme.

Accent discipline: `water` means "you can act here". It's never used for
decoration, headings or backgrounds.

## Type

Two cuts of one family, both under the SIL Open Font License and
self-hosted (WOFF2 subsets, with the licence file committed):

- **Archivo:** headlines (800, tracking −0.03em, line-height 0.98), UI
  and body (400 and 600).
- **Archivo Narrow:** specs, grid references, prices in tables and
  captions (500 and 600). It carries the "map margin" voice.

The scale is a perfect fourth (×1.333) from 16px, in px:
13 · 16 · 21 · 28 · 38 · 50 · 67.

| Role | Size and weight |
| --- | --- |
| Display (home hero) | 67, Archivo 800 (down to 40 on a phone) |
| Page title (category, product) | 38–50, Archivo 800 |
| Section heading | 28, Archivo 800 |
| Product name in lists | 21, Archivo 600 |
| Body | 16–17, Archivo 400, line-height 1.55, at most 70 characters a line |
| Spec rows, captions | 13–16, Archivo Narrow 500 |

Labels are in sentence case. Numbers in spec tables use tabular figures.

## Layout and space

- The spacing unit is 4px, and spacing steps through 4, 8, 12, 16, 24, 32,
  48, 64, 96 and 128.
- The page grid is 12 columns, 1240px maximum, with gutters of
  max(5vw, 16px) and a 24px gap between columns.
- Text and figures align left. Nothing is centred except single icons.
- **Map-margin layout:** facts and specs sit in a narrow column of hairline
  rows beside the main content, like the key on a map sheet.
- Product photos are always **4:5**, on the `card` frame, with no border.
- Radius is **0** on frames, panels and photos. It's a printed sheet. The
  only rounding is a 2px radius on focus rings and form controls, for
  comfort.
- There are no drop shadows. Depth comes from the `card` and `paper`
  contrast and from hairlines.
- Mobile first. Every control is at least 44px. The product page's price,
  sizes and notice stack above the specs on a phone, within thumb reach.

### The store comes first

- **The real header, always:** categories, search, market and "Try the MCP"
  stay fixed and working over every set piece.
- **Products within one scroll** of the home hero. Every set piece has a way
  out (category links, search) and no scroll trap.
- **Category pages** keep the grid in the first screen; any 3D header is at
  most 45% of the viewport and never pinned.
- **Product pages: the buy column is untouched** by the experience layer.

## Components (patterns ported, re-skinned to this file)

- **Header:** wordmark on the left, then Jackets, Footwear, Packs, Camping
  and Accessories, then search, the market selector and "Try the MCP", a
  solid `ink` button with a small signal mark. There's no cart icon.
- **Try the MCP:** the full-screen film (see Motion), then "Use it in your
  assistant": a first message built from the question, and buttons that copy
  what's needed and open the documented Claude or ChatGPT page in a new tab.
  Then "See a real call": the exact tool call and the answer. It calls the live
  server when the site and server share an origin. No AI runs on the page.
- **Product list:** a ruled table-like grid, not cards. Each item has the
  4:5 image, then the name (21, 600), the price in `price_from`, and the
  stock in words.
- **Size selector:** square, 44px, with a 1px `rule` border. Selected is a
  2px `water` border. Out of stock is struck through with `ink-2`, stays
  selectable, and says "Out of stock in M" underneath. Nothing is hidden.
- **Stock:** "In stock" in `moss`, "Only 2 left" in `alert` (at 3 or fewer)
  and "Out of stock" in `alert`. Always in words, always per size.
- **The demo notice (map key):** a `card` panel with a 1.5px `ink` frame and a
  small survey-mark icon, where "Add to bag" would be:

  > **This is a demo store, so nothing is for sale.**
  > Ask your assistant about this jacket: sizes, stock and delivery to you.

  The second line links to Connect your assistant. It's the most considered
  component on the page, not an error.
- **Spec table:** hairline rows in Archivo Narrow, with the label on the left
  and the value on the right. Values come only from catalogue `attributes`.
- **Delivery:** the options and costs for the selected country, from the
  catalogue `shipping` data. If the product doesn't ship there, the page
  says so plainly and lists the countries it does ship to.
- **Search:** says "Same results your assistant sees" in `ink-2`. With no
  results, it suggests the five categories and an example query.
- **Icons:** a small custom set drawn as map symbols (survey mark, contour,
  path, shelter and so on). No Lucide, no emoji.

## Motion and the experience layer

**Weather is the motion system.** The conditions are Clear, Rain, Hill fog and
Snow. Each sets fog density and colour, valley mist, the cloud layer, cloud
shadows, precipitation, wet or snow-covered ground and the light. Changing
condition eases every value over about 1.5 s (exponential approach, never a
cut).

**Set pieces:**

1. **The fell hero (home).** The contours draw in from the valley up (1.1 s),
   then the map lifts into a 3D fell (2.5 s, ease-in-out cubic) as the camera
   tilts from plan view to oblique. The headline, the range key and the lead
   product (a map inset with a leader line to the summit) are HTML over it.
   The forecast brings rain in with the scroll, or by itself after a few
   seconds. A Conditions control (a real button group with `aria-pressed`)
   lets the visitor choose. The section is pinned for at most 1.5 screens on
   desktop and not pinned on phones.
2. **Try the MCP (everywhere).** A full-screen film in four captioned scenes on
   one master timeline: every position, scale and opacity is a pure function
   of time, so it pauses, scrubs and captures exactly. One idea on screen at a
   time; captions in plain words; the question, the tool call and the products
   are real.
3. **Later stages:** seeded fells for category headers, layered product heroes
   ("See it in conditions"), cross-document View Transitions and sound (off by
   default). Each needs its own review before it ships.

**Feedback motion is unchanged:** the size border (120 ms), the stock line
cross-fade (150 ms), the currency cross-fade (150 ms) and the gallery
cross-fade (200 ms).

**Timing tokens:**

| Token | Value |
| --- | --- |
| `instant` | 120 ms |
| `quick` | 150–200 ms |
| `move` | 240 ms, cubic-bezier(.2, .7, .2, 1) |
| `weather` | about 1.5 s, exponential |
| `arrival` | under 3.5 s in total |

**Rules:**

- **Text is never drawn in a canvas.** Headlines, captions, prices and labels
  are HTML over it.
- **The page works as plain HTML first.** three.js loads in its own chunk after
  the page is interactive and never blocks navigation, search or the size
  selector.
- **WebGL pauses** when off-screen, in a background tab, or while another
  scene (the MCP film) is open. If frames run long it lowers its resolution.
- **`prefers-reduced-motion: reduce`** gets a designed still: the fell fully
  lifted, no particles or camera moves, and the film's scenes as stills you
  step through.
- **No WebGL** falls back to the stage 1 SVG contours.
- No layout shift: images have fixed dimensions, and fonts use
  `font-display: swap`.

## Writing

The voice is calm, exact and British English. It states facts, never hype.

- Headlines say something true about the conditions or the use: "Made for the
  wet side of the hill." No "Elevate your adventure".
- Prices are shown exactly as the catalogue gives them, e.g. `140.00 GBP`.
- Out of stock: "Out of stock in M. S and L are in stock." Not "Sorry!".
- Every page carries the demo notice. The footer says once: "Northfield
  Outdoor is a fictional store. Product photography is AI-generated and
  illustrative."

## Banned (brief §3 and the frontend-design skill)

- Inter, Lucide, emoji used as icons.
- Gradient heroes, glassmorphism, glowing blobs. Gradients exist only as light inside WebGL scenes and the film's stage.
- Identical rounded card grids. A hero with a headline and two buttons.
- One radius and one soft shadow on everything. Any drop shadow.
- Centred layouts with even spacing everywhere.
- The accent used as decoration, or a second accent colour.
- ALL-CAPS labels, an eyebrow label above every heading, "01 / 02 / 03"
  numbering (except a real sequence, such as the connect steps), meta joined
  with " · ", "→" on links and buttons, a highlighted word in a headline.
- Fade-up-on-scroll on every section. Scroll-jacking. Parallax outside a set piece.
- Motion of any kind in the buy column beyond the feedback above.
- Text drawn in a canvas. Sound that plays without a choice.
- People in imagery (product-only photography). Provider logos inside our own animation.
- Cream with a serif and terracotta. Near-black with an acid accent.
- Any product data written into a template instead of read from the
  catalogue.
