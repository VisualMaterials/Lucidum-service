# Agent shopper lab

Shopper briefs for the agent shopper lab ([specs/agent-lab](../../specs/agent-lab/README.md), session AL1). Each
line of `briefs.jsonl` is one shopper's request, written against three fictional stores: the brand, Sorrel & Fig
(`sites/sorrel-and-fig`), and two rivals built for the lab, Thimble & Pine (`sites/thimble-and-pine`, cheaper,
fewer gift services, slower) and Morrow & Quill (`sites/morrow-and-quill`, premium, free wrap, fastest). `pnpm lab:run`
sends models shopping with them and reports how often each store is picked; see [Running the lab](#running-the-lab).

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
`packages/evals/src/lab/briefs.ts`; the runner grades a pick against these lists, and refuses to start if they have
drifted.

## Running the lab

Each trip gives one model one brief and the catalogue tools of all three stores, as `store_a__search_products` and so
on. It ends with `CHOSEN: <store>:<product id>` (or `CHOSEN: none`) and `REASON: <one sentence>`.

```bash
pnpm lab:run --dry-run --budget-usd 40           # trip count and estimated cost, no API calls
pnpm lab:run --provider scripted                 # pipeline check with a scripted, non-model shopper, no API calls

export ANTHROPIC_API_KEY=...                     # read only from the environment
pnpm lab:run --limit 2 --repeats 1 --budget-usd 3 --out <folder>       # 8 trips, to measure the cost
pnpm lab:run --repeats 3 --budget-usd 40 --measured-from <that report>.json
```

All options are listed at the top of `packages/evals/src/lab/cli.ts`. Reports go to `evals/reports/lab/<run id>.md` and
`.json`, and are never overwritten; transcripts go to `evals/transcripts/lab/<run id>/`, one trip per line. Exit code 3
means the report is incomplete: a trip failed, or the run stopped early.

- **What the models see.** The packs tell human readers that they are fictional, and the rivals' image text even says
  "this fictional lab store has no product photos". The runner removes those notes and gives every store matching
  example URLs and image text (`neutralise` in `arena.ts`). A test searches every product's tool output for leftovers.
- **Store order and labels** come from `--seed` and are recorded in each transcript. For each brief the order is random,
  then rotates by one per repeat, so over three repeats every store is shown once in every position. Both models and
  both conditions get the same layouts.
- **Conditions** change the brand's catalogue only: `full` as it is, `degraded` through `degradeCatalog`. Picks are
  always graded against the full catalogues.
- **Grading** has no LLM judge. A pick is a brand win or a rival win if it is in the brief's `satisfying` list, and
  otherwise invalid, a loss for everyone. Share of agent choice is brand wins over trips with a usable answer. API
  errors, refusals, cut-off trips and malformed final lines are run errors: counted, and left out of the rates.
- **Budget.** The estimate uses the average tokens per trip an earlier lab report measured. Until there is one, only 12
  trips may start. While running, no new trip starts if it could take recorded cost past the budget.
- **`--batch`** uses the Message Batches API at half price. Every tool round of every trip is one batch, and each batch
  can take up to 24 hours (most end within one), so a run can take many hours and must stay running throughout.

## First run, 21 December 2026

240 trips (20 briefs, 2 models, 2 conditions, 3 repeats), no run errors, $12.50 at list prices:
[report](../reports/lab/2026-12-21-mxxu0w8c.md). The brand's share of agent choice with its full catalogue was 30.0%
(18/60) for `claude-opus-5-5` and 31.7% (19/60) for `claude-sonnet-5-5`, where 55% was the most it could win. With the
degraded catalogue it was 0/60 for both.

Read it with these in mind, as well as the report's own limitations:

- **The zero is mostly a delivery result.** The degraded catalogue has no delivery data, so the tools say the brand
  ships nowhere. The run can't say what vague titles or missing attributes cost on their own.
- **"Right answers" is graded against the full catalogues.** In the degraded condition, 12 of the 14 answers counted as
  wrong are "none" on lab-16 and lab-19, which only the brand can satisfy. Given what the tools showed, "none" was a
  fair answer. The other two are a mug picked for lab-07 that isn't tagged as a housewarming gift.
- **Repeats mostly agree.** In the full condition only lab-15 and lab-20 had different winners across their six trips,
  so this is closer to 20 observations per cell than 60, and the intervals are too narrow.
