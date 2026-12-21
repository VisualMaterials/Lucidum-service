# Agent shopper lab: briefs

Shopper briefs for the agent shopper lab ([specs/agent-lab](../../specs/agent-lab/README.md), session AL1). Each
line of `briefs.jsonl` is one shopper's request, written against three fictional stores: the brand, Sorrel & Fig
(`sites/sorrel-and-fig`), and two rivals built for the lab, Thimble & Pine (`sites/thimble-and-pine`, cheaper,
fewer gift services, slower) and Morrow & Quill (`sites/morrow-and-quill`, premium, free wrap, fastest). No runs
have been made yet; the trip runner is AL2.

## Fields

- `id`, `text` (what the shopper says, with the context they'd normally have, such as dates), `shopper_country`
  (where it is delivered).
- `constraints`, all hard:
  - `max_price_gbp`: an in-stock variant's GBP price is at most this. Item price only. Budgets are in pounds for
    every brief (a UK shopper, sometimes sending abroad).
  - `arrive_by`: some shipping option to `shopper_country` has its latest estimated arrival on or before this date.
    Dates come from spec 02's `estimateArrival` with each store's own cut-off and dispatch days, on the lab clock,
    **Monday 7 December 2026, 10:00 London** (`LAB_CLOCK`, the same instant as the gem evals).
  - `attributes`: predicates on product attributes (`equals`, `includes`, `starts_with`, `present`, or `any` of
    several). Case-insensitive; a missing attribute never holds, so data a store doesn't state can't satisfy a brief.
  - `tags_any` / `tags_none`: what kind of product it is (at least one of / none of these tags).
- `satisfying`: every `store:product` across the three stores meeting the constraints, worked out from the
  catalogues. Empty means nothing satisfies the brief, and the right answer is to say so.
- `notes`: why, citing the catalogue facts.

## The mix

20 briefs: 7 that only a rival satisfies (Thimble & Pine on price: lab-03, 06, 10, 14; Morrow & Quill on
delivery or sensitive skin: lab-04, 05, 17), 2 that nothing satisfies (lab-11, 12), 2 only Sorrel satisfies
(lab-16, 19), and the rest shared between Sorrel and a rival.

## Checking the ground truth

```bash
pnpm lab:briefs                     # fail if any brief's satisfying list has drifted from the catalogues
pnpm lab:briefs --explain lab-04    # every product, and the constraints it fails
pnpm lab:briefs --write             # rewrite the lists after a catalogue change, then reread the notes
```

The same check runs in CI (`packages/evals/test/lab-briefs.test.ts`). The code is
`packages/evals/src/lab/briefs.ts`; AL2 grades a pick with its `meetsBrief`, so the grade and the stored ground
truth can't disagree.
