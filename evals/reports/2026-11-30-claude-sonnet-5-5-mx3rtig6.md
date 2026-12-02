# Eval report: claude-sonnet-5-5, 2026-11-30

| Field | Value |
| --- | --- |
| Model ID | `claude-sonnet-5-5` |
| Provider | anthropic-local-tools |
| Transport | local-tools |
| Server | real (@agent-ready/server createServer, in process) |
| Server URLs | n/a (tools ran in-process) |
| Date | 2026-11-30 |
| Run ID | `2026-11-30-claude-sonnet-5-5-mx3rtig6` |
| Prompt count | 48 |
| Runs per prompt (per condition) | 3 |
| Conditions | full, degraded |
| Raw transcripts | `evals/transcripts/2026-11-30-claude-sonnet-5-5-mx3rtig6/full.jsonl`, `evals/transcripts/2026-11-30-claude-sonnet-5-5-mx3rtig6/degraded.jsonl` |
| Tokens used (from API usage) | 3646370 in / 234797 out |

## Condition: full catalogue

| Intent | Runs | Selection rate (mean) | Min – max across repeats | SD | Per repeat | Expected tool calls made | Run errors |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| Specific item | 24 | 87.5% | 87.5% – 87.5% | 0.0 pp | 87.5%, 87.5%, 87.5% | 100.0% | 0 |
| Budget | 24 | 87.5% | 75.0% – 100.0% | 12.5 pp | 75.0%, 87.5%, 100.0% | 100.0% | 0 |
| Comparison | 24 | 100.0% | 100.0% – 100.0% | 0.0 pp | 100.0%, 100.0%, 100.0% | 100.0% | 0 |
| Availability | 24 | 100.0% | 100.0% – 100.0% | 0.0 pp | 100.0%, 100.0%, 100.0% | 100.0% | 0 |
| Shipping to a country | 24 | 100.0% | 100.0% – 100.0% | 0.0 pp | 100.0%, 100.0%, 100.0% | 87.5% | 0 |
| UK vs US buyer | 24 | 100.0% | 100.0% – 100.0% | 0.0 pp | 100.0%, 100.0%, 100.0% | 100.0% | 0 |
| **All prompts** | 144 | 95.8% | 93.8% – 97.9% | 2.1 pp | 93.8%, 95.8%, 97.9% | 97.9% | 0 |

Tool-call error rate (INVALID_INPUT): 0.6% (3 of 514 calls). All error results by code: INVALID_INPUT 3, UNSUPPORTED_COUNTRY 27 (5.8% of calls; UNSUPPORTED_COUNTRY is often the correct answer). Answer-pattern checks passed: 95.2% of runs that have them.

## Condition: degraded catalogue

| Intent | Runs | Selection rate (mean) | Min – max across repeats | SD | Per repeat | Expected tool calls made | Run errors |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| Specific item | 24 | 0.0% | 0.0% – 0.0% | 0.0 pp | 0.0%, 0.0%, 0.0% | 100.0% | 0 |
| Budget | 24 | 25.0% | 25.0% – 25.0% | 0.0 pp | 25.0%, 25.0%, 25.0% | 100.0% | 0 |
| Comparison | 24 | 25.0% | 12.5% – 37.5% | 12.5 pp | 25.0%, 37.5%, 12.5% | 100.0% | 0 |
| Availability | 24 | 75.0% | 75.0% – 75.0% | 0.0 pp | 75.0%, 75.0%, 75.0% | 75.0% | 0 |
| Shipping to a country | 24 | 37.5% | 37.5% – 37.5% | 0.0 pp | 37.5%, 37.5%, 37.5% | 87.5% | 0 |
| UK vs US buyer | 24 | 29.2% | 25.0% – 37.5% | 7.2 pp | 25.0%, 25.0%, 37.5% | 100.0% | 0 |
| **All prompts** | 144 | 31.9% | 31.3% – 33.3% | 1.2 pp | 31.3%, 33.3%, 31.3% | 93.8% | 0 |

Tool-call error rate (INVALID_INPUT): 1.3% (18 of 1334 calls). All error results by code: INVALID_INPUT 18, UNSUPPORTED_COUNTRY 264 (21.1% of calls; UNSUPPORTED_COUNTRY is often the correct answer). Answer-pattern checks passed: 81.0% of runs that have them.

## Degraded vs full catalogue

Same prompts, same run count, same model. The degraded catalogue has no attributes or tags, vague titles (`<brand> <category>`) and no shipping data; see `packages/evals/src/degrade.ts`.

| Intent | Full (mean) | Degraded (mean) | Difference |
| --- | ---: | ---: | ---: |
| Specific item | 87.5% | 0.0% | 87.5 pp |
| Budget | 87.5% | 25.0% | 62.5 pp |
| Comparison | 100.0% | 25.0% | 75.0 pp |
| Availability | 100.0% | 75.0% | 25.0 pp |
| Shipping to a country | 100.0% | 37.5% | 62.5 pp |
| UK vs US buyer | 100.0% | 29.2% | 70.8 pp |
| **All prompts** | 95.8% | 31.9% | 63.9 pp |

## Definitions

**Tool-call error rate:** Tool calls that returned INVALID_INPUT (arguments failing the input schema, or an unknown tool or category), divided by all tool calls. Other error codes are counted separately in tool_call_errors_by_code: UNSUPPORTED_COUNTRY is often the correct answer, and NOT_FOUND usually means a guessed id or SKU.

## Limitations

Sample size is small: 48 prompts, 3 run(s) per prompt per condition, so a single prompt moves a per-intent rate by several points. There is one store, and it is fictional; results may not carry over to larger or messier catalogues. Results hold for claude-sonnet-5-5 as served on 2026-11-30; model versions and API behaviour change. Model output varies between runs; the spread columns show how much, and differences smaller than that spread should not be read as real. Selection is graded from the model's own RECOMMENDED line, which checks the product chosen, not the quality of the explanation. The degraded catalogue has no shipping data, so every product looks unshippable. That makes prompts whose correct answer is "nothing ships there" easier in the degraded condition, and can narrow or even reverse the gap on shipping and UK vs US prompts.

## Scope

These evals measure this catalogue server, with the model(s) named above, on a fictional store's 20-product fixture. They make no claim about how ChatGPT shopping, Google AI Mode or any other assistant ranks products, and were not run against any real store.

## Tracing numbers to transcripts

Every run is listed in the `.json` report under `runs`, with its grade and a `transcript_ref` of the form `<file>#L<line>`. Each line of a transcripts file is one complete run: tool calls, arguments, outputs, final answer and API usage.
