# Store switcher on the demo stores

Parent: [README.md](README.md). Asked for by Taylor, 15 Dec 2026: "a switcher on the websites" to move between
the two example stores, and "it needs to be subtle".
Branch: `stores/demo-switch`. Small: one component per store app, no server change.

## What a visitor sees

Revised 15 Dec 2026 after Taylor's review: not a dark bar, but a small light notch with some transparency
that opens out only when the mouse reaches the top of the page.

- At rest: a small translucent white tab hanging from the top centre, reading "Demo ⌄". It takes no room in
  the page (fixed position) and sits over the store's own top line.
- Mouse at the very top edge (an 8px strip), keyboard focus, or a tap on a phone: it opens out to
  "Demo store · Northfield Outdoor ⌄".
- Clicking it opens a small light menu:

```
 Northfield Outdoor ✓     Outdoor kit
 Sorrel & Fig             Beauty, gifts and home
```

Picking the other store goes to its home page (`/` for Northfield, `/s/sorrel-and-fig/` for Sorrel & Fig).
The notch is the same on both stores, in neutral light greys rather than either store's colours, so it reads
as the demo's frame, not part of a shop.

## Design

- `apps/storefront/src/components/demo-switch.tsx` and `apps/boutique/src/components/demo-switch.tsx`:
  a native `<details>`/`<summary>` menu, so it works with no JavaScript and with the keyboard (Enter or Space
  opens it, Tab moves through the links). Links are plain same-origin `<a href>`s written as site-absolute
  paths, so the boutique's `basePath` does not rewrite them.
- The list of stores is a two-entry constant in each app (name, vertical, path). A third site adds one line.
- Styles in `apps/storefront/src/styles/chrome.css` and `apps/boutique/src/styles/globals.css`; no inline
  styles (the store CSP forbids them).
- Northfield: one element above `<AnnouncementStrip>` in `layout.tsx`. Sorrel & Fig: above `.announce` in
  `header.tsx`. Both are `position: fixed`, so the place in the markup only sets the tab order (first).
- The summary carries an `aria-label` ("Demo store: <name>. Switch store"), since its visible text changes
  with hover.
- Not dismissible: it is the way between the stores.

## Out of scope

The console and showcase (they have their own switcher), any server change, storefront-finish S5 files other
than `layout.tsx` (one line).

## Tests

- Both stores' built pages contain the switcher with links to both store home pages, the current store
  marked `aria-current="page"`.
- The existing storefront and boutique tests, CSP checks (no inline style) and lint pass.
- Screenshots at 1440 and 390 of both stores, menu closed and open.
