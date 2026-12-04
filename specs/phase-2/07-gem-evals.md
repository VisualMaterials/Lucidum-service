# Phase 2, spec 07: gem evals

Project: Agent-ready catalogue server
Status: approved by Taylor, 3 Dec 2026, with the recommended options. Nothing built yet.
Branch: `phase2/07-evals`

## Goal

Measure whether an assistant using Northfield actually does what the gems
promise: only offers what arrives in time, picks the right size, adds the part
that fits and skips duplicates, builds a complete kit, and stays within budget.
These are behaviour measures on a fictional store, not store KPIs; reports
must say so. They give Agent-Ready its own evidence, which the
[gems doc](https://claude.ai/artifact/W1yZedXLam87yFCM8fCNiF) found no public
source offers.

## Scope

- **New prompt files** in `evals/prompts/`, about 6 prompts each, every prompt
  with a note citing the fixture facts behind its answer:
  - `deadline.jsonl`: "I need it by Friday" style, GB and one non-GB country,
    including one where nothing qualifies.
  - `kit.jsonl`: trip descriptions with people, nights, leave date, and
    sometimes "I already have X".
  - `fit.jsonl`: stated UK size or measurements; includes the Scree Mid "go up"
    case and one where the assistant should ask for a measurement.
  - `compatibility.jsonl`: "I have the Brew stove", "I have a stove that takes
    screw-thread gas".
  - `budget.jsonl` (extends the existing file or a new `kit-budget.jsonl`):
    kit within a stated GBP total.
- **Context the assistant would normally remember** (sizes, owned gear, the
  weather) is written into the prompt text, because API runs have no memory or
  web search. Reports state this limitation.
- **Fixed clock**: runs set `CLOCK_FIXED` (from 02) to one documented instant
  so arrival dates are reproducible. Prompts state the date in words.
- **Grading, deterministic, no LLM judge**. The final line may carry SKUs as
  well as product ids (`RECOMMENDED: NF-005-UK10, nf-017`). New checks:
  - Deadline: every recommended item has an option whose latest arrival is on
    or before the date, computed with 02's function on the fixed clock.
  - Kit: every role listed in the prompt's `expected.roles` is covered; no item
    from a role in `expected.already_owned`.
  - Fit: recommended SKU equals `expected.sku`, or the answer asks for the
    missing measurement where `expected.ask` is true.
  - Compatibility: includes every id in `expected.must_include`, none in
    `expected.must_exclude`.
  - Budget: sum of recommended GBP prices at quantity 1 is at or under the budget.
  - Expected tool calls as today, including the new filters and `recommend_size`.
- **Degraded condition** extended: `degrade.ts` also strips `fit`,
  `compatibility`, `kit_role`, `store.dispatch` and `store.size_charts`, so the
  report shows what the extra data is worth.
- **Regression**: the existing 48 prompts run in the same report, unchanged.
- **Runs**: one real run each on Opus 5.5 and Sonnet 5.5 with 3 repeats,
  within the budget guard. Reports follow the current template and never
  overwrite older reports.

## Out of scope

Multi-turn conversations, LLM judging, ChatGPT runs (`--provider openai` is
still not implemented), store KPI claims.

## Interfaces it depends on

Fixture and contracts from 01. Full runs need 02 and 03 merged; prompts,
graders and degrade changes can be built and unit-tested before that against
the contracts.

## Done criteria

1. Every new grader has unit tests with passing and failing examples.
2. Scripted pipeline check runs end to end on the new prompts.
3. Two real-run reports committed, with limitations (fictional store, stated
   context instead of memory, fixed clock, small sample).
4. README eval table updated only with figures copied from those reports.

## Open questions for Taylor

1. Budget for the real runs, per model, in GBP or USD. The budget guard
   refuses to start above it; a `--dry-run` estimate goes in the PR first.
