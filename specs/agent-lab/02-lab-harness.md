# AL2: lab harness, grading and first run

Status: approved by Taylor, 20 Dec 2026. Part of [the agent shopper lab](README.md).
Branch: `lab/02-harness`. Needs AL1 merged.

## Goal

Run trips across three stores, grade them deterministically, and produce the first share of
agent choice report on Claude Opus 5.5 and Sonnet 5.5.

## Scope

- `packages/evals/src/lab/`: a trip runner reusing the existing provider interface, repeat and
  concurrency handling, transcripts and budget guard. New pieces:
  - Store set: loads N catalogues (site packs, with a condition transform such as `degrade`
    applied to the brand only) and serves each store's catalogue tools in-process under a
    per-trip shuffled label (`store_a__...`). A "store" is an interface that yields a catalogue,
    so a live feed can be added later.
  - Lab system prompt: neutral shopper's assistant; final `CHOSEN:` and `REASON:` lines.
  - Seeded randomisation of store order and labels, recorded per trip.
- Grading (no LLM): parse `CHOSEN`; valid if it is in the brief's `satisfying` list; brand win,
  rival win, none, or invalid. Malformed final line counts as a run error, reported.
- Report `evals/reports/lab/<date>-<run-id>.md` and `.json`: share of agent choice per model,
  brief and condition with 95% Wilson intervals; valid choice rate; winners per brief; share by
  shown position; verbatim reasons grouped by brief and winner; tokens and cost from API usage;
  limitations paragraph (fictional stores, API not consumer apps, our system prompt, small
  sample, fixed clock).
- CLI: `pnpm lab:run --models ... --conditions full,degraded --repeats 3 --budget-usd N
  [--dry-run] [--batch]`. `--batch` uses the Message Batches API.
- First real run within Taylor's budget (choice 3), on both Claude models. Never overwrites
  older reports.

## Done criteria

1. Unit tests for parsing, grading, Wilson intervals and shuffling (seeded, reproducible).
2. Scripted-provider end-to-end run in CI, no API keys.
3. `--dry-run` prints trip count and estimated cost from measured output per turn.
4. One real report committed; every figure traceable to a transcript.

## Out of scope

Non-Claude providers (AL3), console (AL4), LLM tagging of reasons.
