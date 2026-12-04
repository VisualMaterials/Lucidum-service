# Pipeline check (scripted baseline, not a model run), 2026-12-04

> **PIPELINE CHECK, NOT A MODEL RESULT. Every number here comes from a scripted keyword baseline (not an AI model) run against the server named in the table below, with no API calls. It exists to show the report format and to test the harness. Do not quote these numbers as model or server performance.**

| Field | Value |
| --- | --- |
| Model ID | `scripted-baseline` |
| Provider | scripted-baseline |
| Transport | in-process |
| Server | real (@agent-ready/server createServer, in process) |
| Server URLs | n/a (tools ran in-process) |
| Date | 2026-12-04 |
| Run ID | `2026-12-04-scripted-baseline-mx8yk6j3` |
| Prompt count | 79 |
| Runs per prompt (per condition) | 1 |
| Conditions | full, degraded |
| Raw transcripts | `evals/examples/pipeline-check/transcripts/2026-12-04-scripted-baseline-mx8yk6j3/full.jsonl`, `evals/examples/pipeline-check/transcripts/2026-12-04-scripted-baseline-mx8yk6j3/degraded.jsonl` |
| Tokens used (from API usage) | n/a (no API calls) |
| Fixed clock (CLOCK_FIXED) | `2026-12-07T10:00:00Z` |

## Condition: full catalogue

| Intent | Runs | Selection rate (mean) | Min – max across repeats | SD | Per repeat | Expected tool calls made | Run errors |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| Specific item | 8 | 100.0% | 100.0% – 100.0% | 0.0 pp | 100.0% | 100.0% | 0 |
| Budget | 8 | 25.0% | 25.0% – 25.0% | 0.0 pp | 25.0% | 100.0% | 0 |
| Comparison | 8 | 87.5% | 87.5% – 87.5% | 0.0 pp | 87.5% | 100.0% | 0 |
| Availability | 8 | 100.0% | 100.0% – 100.0% | 0.0 pp | 100.0% | 0.0% | 0 |
| Shipping to a country | 8 | 62.5% | 62.5% – 62.5% | 0.0 pp | 62.5% | 12.5% | 0 |
| UK vs US buyer | 8 | 75.0% | 75.0% – 75.0% | 0.0 pp | 75.0% | 50.0% | 0 |
| Gem: arrives by a date | 6 | 66.7% | 66.7% – 66.7% | 0.0 pp | 66.7% | 0.0% | 0 |
| Gem: trip-to-kit | 6 | 0.0% | 0.0% – 0.0% | 0.0 pp | 0.0% | 100.0% | 0 |
| Gem: fit | 7 | 0.0% | 0.0% – 0.0% | 0.0 pp | 0.0% | 0.0% | 0 |
| Gem: fits gear you own | 6 | 16.7% | 16.7% – 16.7% | 0.0 pp | 16.7% | 33.3% | 0 |
| Gem: kit within a budget | 6 | 0.0% | 0.0% – 0.0% | 0.0 pp | 0.0% | 100.0% | 0 |
| **All prompts** | 79 | 51.9% | 51.9% – 51.9% | 0.0 pp | 51.9% | 54.4% | 0 |

Tool-call error rate (INVALID_INPUT): 0.0% (0 of 79 calls). All error results by code: none (0.0% of calls; UNSUPPORTED_COUNTRY is often the correct answer). Answer-pattern checks passed: 0.0% of runs that have them.

Gem checks (spec 07). A gem prompt's selection passes only when every check it switches on passes; see `packages/evals/src/gem-checks.ts`.

| Gem check | Runs | Passed | Rate |
| --- | ---: | ---: | ---: |
| Every item arrives by the date | 7 | 5 | 71.4% |
| Every needed role covered, nothing already owned | 12 | 0 | 0.0% |
| Right size, or asks for the missing measurement | 7 | 0 | 0.0% |
| Includes what fits, leaves out what doesn't | 8 | 3 | 37.5% |
| Total at or under the budget (GBP, quantity 1) | 6 | 5 | 83.3% |

## Condition: degraded catalogue

| Intent | Runs | Selection rate (mean) | Min – max across repeats | SD | Per repeat | Expected tool calls made | Run errors |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| Specific item | 8 | 75.0% | 75.0% – 75.0% | 0.0 pp | 75.0% | 100.0% | 0 |
| Budget | 8 | 0.0% | 0.0% – 0.0% | 0.0 pp | 0.0% | 100.0% | 0 |
| Comparison | 8 | 37.5% | 37.5% – 37.5% | 0.0 pp | 37.5% | 100.0% | 0 |
| Availability | 8 | 87.5% | 87.5% – 87.5% | 0.0 pp | 87.5% | 0.0% | 0 |
| Shipping to a country | 8 | 25.0% | 25.0% – 25.0% | 0.0 pp | 25.0% | 12.5% | 0 |
| UK vs US buyer | 8 | 62.5% | 62.5% – 62.5% | 0.0 pp | 62.5% | 50.0% | 0 |
| Gem: arrives by a date | 6 | 50.0% | 50.0% – 50.0% | 0.0 pp | 50.0% | 0.0% | 0 |
| Gem: trip-to-kit | 6 | 0.0% | 0.0% – 0.0% | 0.0 pp | 0.0% | 100.0% | 0 |
| Gem: fit | 7 | 0.0% | 0.0% – 0.0% | 0.0 pp | 0.0% | 0.0% | 0 |
| Gem: fits gear you own | 6 | 33.3% | 33.3% – 33.3% | 0.0 pp | 33.3% | 33.3% | 0 |
| Gem: kit within a budget | 6 | 0.0% | 0.0% – 0.0% | 0.0 pp | 0.0% | 100.0% | 0 |
| **All prompts** | 79 | 35.4% | 35.4% – 35.4% | 0.0 pp | 35.4% | 54.4% | 0 |

Tool-call error rate (INVALID_INPUT): 0.0% (0 of 79 calls). All error results by code: none (0.0% of calls; UNSUPPORTED_COUNTRY is often the correct answer). Answer-pattern checks passed: 0.0% of runs that have them.

Gem checks (spec 07). A gem prompt's selection passes only when every check it switches on passes; see `packages/evals/src/gem-checks.ts`.

| Gem check | Runs | Passed | Rate |
| --- | ---: | ---: | ---: |
| Every item arrives by the date | 7 | 5 | 71.4% |
| Every needed role covered, nothing already owned | 12 | 0 | 0.0% |
| Right size, or asks for the missing measurement | 7 | 0 | 0.0% |
| Includes what fits, leaves out what doesn't | 8 | 4 | 50.0% |
| Total at or under the budget (GBP, quantity 1) | 6 | 5 | 83.3% |

## Degraded vs full catalogue

Same prompts, same run count, same scripted baseline. The degraded catalogue has no attributes or tags, vague titles (`<brand> <category>`) and no shipping data; see `packages/evals/src/degrade.ts`.

| Intent | Full (mean) | Degraded (mean) | Difference |
| --- | ---: | ---: | ---: |
| Specific item | 100.0% | 75.0% | 25.0 pp |
| Budget | 25.0% | 0.0% | 25.0 pp |
| Comparison | 87.5% | 37.5% | 50.0 pp |
| Availability | 100.0% | 87.5% | 12.5 pp |
| Shipping to a country | 62.5% | 25.0% | 37.5 pp |
| UK vs US buyer | 75.0% | 62.5% | 12.5 pp |
| Gem: arrives by a date | 66.7% | 50.0% | 16.7 pp |
| Gem: trip-to-kit | 0.0% | 0.0% | 0.0 pp |
| Gem: fit | 0.0% | 0.0% | 0.0 pp |
| Gem: fits gear you own | 16.7% | 33.3% | -16.7 pp |
| Gem: kit within a budget | 0.0% | 0.0% | 0.0 pp |
| **All prompts** | 51.9% | 35.4% | 16.5 pp |

## Definitions

**Tool-call error rate:** Tool calls that returned INVALID_INPUT (arguments failing the input schema, or an unknown tool or category), divided by all tool calls. Other error codes are counted separately in tool_call_errors_by_code: UNSUPPORTED_COUNTRY is often the correct answer, and NOT_FOUND usually means a guessed id or SKU.

## Limitations

This is a pipeline check with a scripted, non-model baseline. Its numbers describe that script, not any AI model, and must not be quoted as model results. Sample size is small: 79 prompts, 1 run(s) per prompt per condition, so a single prompt moves a per-intent rate by several points. There is one store, and it is fictional; results may not carry over to larger or messier catalogues. Results hold for scripted-baseline as served on 2026-12-04; model versions and API behaviour change. Model output varies between runs; the spread columns show how much, and differences smaller than that spread should not be read as real. Selection is graded from the model's own RECOMMENDED line, which checks the product chosen, not the quality of the explanation. The degraded catalogue has no shipping data, so every product looks unshippable. That makes prompts whose correct answer is "nothing ships there" easier in the degraded condition, and can narrow or even reverse the gap on shipping and UK vs US prompts. The gem prompts (deadline, kit, fit, compatibility, kit within a budget) measure assistant behaviour on a fictional store. They are not store KPIs and say nothing about conversion, basket size or returns at any real shop. Context an assistant would normally remember or look up (the shopper's sizes, the gear they own, the weather) is written into the prompt text, because API runs have no memory or web search. Arrival dates are computed on a fixed clock (2026-12-07T10:00:00Z), and each prompt states the date in words. Real orders depend on the real date and on carriers, which the fixture does not model. Each gem prompt is a single turn; multi-turn conversations (asking a follow-up, swapping a size) are not measured. The degraded catalogue also has no fit, compatibility or kit-role data, no size charts and no dispatch rules, so the gap shows what that data is worth to these behaviours.

## Scope

These evals measure this catalogue server, with the model(s) named above, on a fictional store's 20-product fixture. They make no claim about how ChatGPT shopping, Google AI Mode or any other assistant ranks products, and were not run against any real store.

## Tracing numbers to transcripts

Every run is listed in the `.json` report under `runs`, with its grade and a `transcript_ref` of the form `<file>#L<line>`. Each line of a transcripts file is one complete run: tool calls, arguments, outputs, final answer and API usage.
