# Eval report: claude-opus-5-5, 2026-11-29

| Field | Value |
| --- | --- |
| Model ID | `claude-opus-5-5` |
| Provider | anthropic-local-tools |
| Transport | local-tools |
| Server | real (@agent-ready/server createServer, in process) |
| Server URLs | n/a (tools ran in-process) |
| Date | 2026-11-29 |
| Run ID | `2026-11-29-claude-opus-5-5-mx2fvanc` |
| Prompt count | 48 |
| Runs per prompt (per condition) | 3 |
| Conditions | full, degraded |
| Raw transcripts | `evals/transcripts/2026-11-29-claude-opus-5-5-mx2fvanc/full.jsonl`, `evals/transcripts/2026-11-29-claude-opus-5-5-mx2fvanc/degraded.jsonl` |
| Tokens used (from API usage) | 2304255 in / 156773 out |

## Condition: full catalogue

| Intent | Runs | Selection rate (mean) | Min – max across repeats | SD | Per repeat | Expected tool calls made | Run errors |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| Specific item | 24 | 91.7% | 87.5% – 100.0% | 7.2 pp | 100.0%, 87.5%, 87.5% | 100.0% | 0 |
| Budget | 24 | 100.0% | 100.0% – 100.0% | 0.0 pp | 100.0%, 100.0%, 100.0% | 100.0% | 0 |
| Comparison | 24 | 100.0% | 100.0% – 100.0% | 0.0 pp | 100.0%, 100.0%, 100.0% | 100.0% | 0 |
| Availability | 24 | 100.0% | 100.0% – 100.0% | 0.0 pp | 100.0%, 100.0%, 100.0% | 70.8% | 0 |
| Shipping to a country | 24 | 100.0% | 100.0% – 100.0% | 0.0 pp | 100.0%, 100.0%, 100.0% | 91.7% | 0 |
| UK vs US buyer | 24 | 100.0% | 100.0% – 100.0% | 0.0 pp | 100.0%, 100.0%, 100.0% | 100.0% | 0 |
| **All prompts** | 144 | 98.6% | 97.9% – 100.0% | 1.2 pp | 100.0%, 97.9%, 97.9% | 93.8% | 0 |

Tool-call error rate (INVALID_INPUT): 0.8% (4 of 480 calls). All error results by code: INVALID_INPUT 4, UNSUPPORTED_COUNTRY 20 (5.0% of calls; UNSUPPORTED_COUNTRY is often the correct answer). Answer-pattern checks passed: 100.0% of runs that have them.

## Condition: degraded catalogue

| Intent | Runs | Selection rate (mean) | Min – max across repeats | SD | Per repeat | Expected tool calls made | Run errors |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| Specific item | 24 | 0.0% | 0.0% – 0.0% | 0.0 pp | 0.0%, 0.0%, 0.0% | 50.0% | 17 |
| Budget | 24 | 12.5% | 12.5% – 12.5% | 0.0 pp | 12.5%, 12.5%, 12.5% | 58.3% | 14 |
| Comparison | 24 | 0.0% | 0.0% – 0.0% | 0.0 pp | 0.0%, 0.0%, 0.0% | 50.0% | 16 |
| Availability | 24 | 33.3% | 25.0% – 37.5% | 7.2 pp | 37.5%, 25.0%, 37.5% | 37.5% | 13 |
| Shipping to a country | 24 | 12.5% | 12.5% – 12.5% | 0.0 pp | 12.5%, 12.5%, 12.5% | 33.3% | 17 |
| UK vs US buyer | 24 | 8.3% | 0.0% – 25.0% | 14.4 pp | 25.0%, 0.0%, 0.0% | 50.0% | 17 |
| **All prompts** | 144 | 11.1% | 8.3% – 14.6% | 3.2 pp | 14.6%, 8.3%, 10.4% | 46.5% | 94 |

Tool-call error rate (INVALID_INPUT): 0.4% (2 of 544 calls). All error results by code: INVALID_INPUT 2, NOT_FOUND 3, UNSUPPORTED_COUNTRY 109 (21.0% of calls; UNSUPPORTED_COUNTRY is often the correct answer). Answer-pattern checks passed: 42.9% of runs that have them.

## Degraded vs full catalogue

Same prompts, same run count, same model. The degraded catalogue has no attributes or tags, vague titles (`<brand> <category>`) and no shipping data; see `packages/evals/src/degrade.ts`.

| Intent | Full (mean) | Degraded (mean) | Difference |
| --- | ---: | ---: | ---: |
| Specific item | 91.7% | 0.0% | 91.7 pp |
| Budget | 100.0% | 12.5% | 87.5 pp |
| Comparison | 100.0% | 0.0% | 100.0 pp |
| Availability | 100.0% | 33.3% | 66.7 pp |
| Shipping to a country | 100.0% | 12.5% | 87.5 pp |
| UK vs US buyer | 100.0% | 8.3% | 91.7 pp |
| **All prompts** | 98.6% | 11.1% | 87.5 pp |

## Definitions

**Tool-call error rate:** Tool calls that returned INVALID_INPUT (arguments failing the input schema, or an unknown tool or category), divided by all tool calls. Other error codes are counted separately in tool_call_errors_by_code: UNSUPPORTED_COUNTRY is often the correct answer, and NOT_FOUND usually means a guessed id or SKU.

## Limitations

Sample size is small: 48 prompts, 3 run(s) per prompt per condition, so a single prompt moves a per-intent rate by several points. There is one store, and it is fictional; results may not carry over to larger or messier catalogues. Results hold for claude-opus-5-5 as served on 2026-11-29; model versions and API behaviour change. Model output varies between runs; the spread columns show how much, and differences smaller than that spread should not be read as real. Selection is graded from the model's own RECOMMENDED line, which checks the product chosen, not the quality of the explanation. The degraded catalogue has no shipping data, so every product looks unshippable. That makes prompts whose correct answer is "nothing ships there" easier in the degraded condition, and can narrow or even reverse the gap on shipping and UK vs US prompts.

## Scope

These evals measure this catalogue server, with the model(s) named above, on a fictional store's 20-product fixture. They make no claim about how ChatGPT shopping, Google AI Mode or any other assistant ranks products, and were not run against any real store.

## Tracing numbers to transcripts

Every run is listed in the `.json` report under `runs`, with its grade and a `transcript_ref` of the form `<file>#L<line>`. Each line of a transcripts file is one complete run: tool calls, arguments, outputs, final answer and API usage.
