# Northfield Outdoor: style guide (direction A, Survey)

Chosen by Taylor on 2 Dec 2026 from [`storefront/directions.html`](storefront/directions.html).
This is the design system for spec 06. Every page and component follows it.
The rationale is in [`design-brief.md`](design-brief.md) and
[`storefront/decisions.md`](storefront/decisions.md).

## The idea

**The brand as a survey of the hills.** Northfield gear is described the way an
Ordnance Survey sheet describes a fell: precisely, calmly, with the detail
that matters set in the margins. The luxury is in the precision. There are no
superlatives, just exact figures and well-made objects shown properly.

- **One memorable element:** the contour map. It sits behind the home hero and
  each category hero, generated from a seed so every page has its own hill,
  and it appears as a faint watermark on product pages. It's used nowhere
  else, so it stays special.
- **Everything else is quiet:** hairline rules, aligned columns and generous
  margins, so the product photography carries the page.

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

## Components (patterns ported, re-skinned to this file)

- **Header:** wordmark on the left, then Jackets, Footwear, Bags, Camping
  and Accessories, then search, the currency selector and "Ask your
  assistant", in `water`. There's no cart icon.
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

## Motion

Motion is feedback only, except for one orchestrated moment.

- **The one moment:** on home and category heroes, the contour lines draw
  in once (about 900ms, ease-out, staggered by line). They don't loop or
  replay.
- **Feedback:**
  - choosing a size moves the selected border (120ms) and updates the stock
    line with a 150ms cross-fade;
  - changing the currency cross-fades the prices (150ms);
  - the gallery cross-fades its images (200ms).
- No fade-up on scroll, no parallax, no hover lifts.
- `prefers-reduced-motion: reduce` turns every animation off, and the
  contours appear fully drawn.
- No layout shift: images have fixed dimensions, and fonts use
  `font-display: swap` with matched fallback metrics.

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
- Gradient heroes, glassmorphism, glowing blobs, scroll-shader backgrounds.
- Identical rounded card grids. A hero with a headline and two buttons.
- One radius and one soft shadow on everything. Any drop shadow.
- Centred layouts with even spacing everywhere.
- The accent used as decoration, or a second accent colour.
- ALL-CAPS labels, an eyebrow label above every heading, "01 / 02 / 03"
  numbering (except a real sequence, such as the connect steps), meta joined
  with " · ", "→" on links and buttons, a highlighted word in a headline.
- Fade-up-on-scroll on every section.
- Cream with a serif and terracotta. Near-black with an acid accent.
- Any product data written into a template instead of read from the
  catalogue.
