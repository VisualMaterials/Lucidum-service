# AL1: rival stores and briefs

Status: approved by Taylor, 20 Dec 2026. Part of [the agent shopper lab](README.md).
Branch: `lab/01-rivals-briefs`

## Goal

Create the arena: two fictional rival beauty-and-gift stores and about 20 shopper briefs, with
ground truth across all three stores.

## Scope

- Two new site packs, `sites/<rival-id>/`, using the existing `site.json` schema with
  `"fictional": true` and a flag that keeps them out of the public store list and switcher
  (they serve the lab, not visitors). Names checked against Companies House and the UK IPO
  trade mark search before commit, as for Sorrel & Fig; results recorded in `case-notes.md`.
- 20 to 25 products each, overlapping Sorrel's categories (skincare, bath, candles, gift sets,
  homeware) at comparable GBP prices, with full attributes (`skin_type`, `vegan`,
  `fragrance_free`, `gift_wrap`, `size`), shipping and dispatch data the arrival code reads.
  Each rival has a clear character (e.g. one cheaper with fewer gift services, one premium with
  faster delivery) so wins and losses have explainable causes.
- Images per Taylor's choice 4 (default: simple placeholders).
- `evals/lab/briefs.jsonl`: ~20 briefs. Each has `id`, `text`, `shopper_country`, hard
  `constraints` (`max_price_gbp`, `arrive_by`, `attributes`), `satisfying` (every
  `store:product` that meets the constraints, worked out from the fixtures), and `notes`
  citing fixture facts. At least 3 briefs where only or best a rival satisfies them, and at
  least 2 where nothing satisfies them.
- A script that recomputes `satisfying` from the catalogues and fails if a brief's stored list
  drifts.

## Done criteria

1. `pnpm site:check` passes for both rivals; storefront and switcher unaffected.
2. Every brief's `satisfying` list matches the script; unit test in CI.
3. Name checks recorded.

## Out of scope

The trip runner (AL2); any storefront pages for the rivals beyond what the site pack needs.
