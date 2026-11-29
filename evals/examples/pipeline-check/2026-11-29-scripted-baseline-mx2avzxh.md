# Pipeline check (scripted stub, not a model run), 2026-11-29

> **PIPELINE CHECK, NOT A MODEL RESULT. Every number here comes from a scripted keyword baseline (not an AI model) run against the evals' stub server, with no API calls. It exists to show the report format and to test the harness. Do not quote these numbers as model or server performance.**

| Field | Value |
| --- | --- |
| Model ID | `scripted-baseline` |
| Provider | scripted-baseline |
| Transport | in-process |
| Server | stub (packages/evals/src/stub-server.ts) |
| Server URLs | n/a (tools ran in-process) |
| Date | 2026-11-29 |
| Run ID | `2026-11-29-scripted-baseline-mx2avzxh` |
| Prompt count | 48 |
| Runs per prompt (per condition) | 1 |
| Conditions | full, degraded |
| Raw transcripts | `evals/examples/pipeline-check/transcripts/2026-11-29-scripted-baseline-mx2avzxh/full.jsonl`, `evals/examples/pipeline-check/transcripts/2026-11-29-scripted-baseline-mx2avzxh/degraded.jsonl` |
| Tokens used (from API usage) | n/a (no API calls) |

## Condition: full catalogue

| Intent | Runs | Selection rate (mean) | Min – max across repeats | SD | Per repeat | Expected tool calls made | Run errors |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| Specific item | 8 | 100.0% | 100.0% – 100.0% | 0.0 pp | 100.0% | 100.0% | 0 |
| Budget | 8 | 37.5% | 37.5% – 37.5% | 0.0 pp | 37.5% | 100.0% | 0 |
| Comparison | 8 | 62.5% | 62.5% – 62.5% | 0.0 pp | 62.5% | 100.0% | 0 |
| Availability | 8 | 100.0% | 100.0% – 100.0% | 0.0 pp | 100.0% | 0.0% | 0 |
| Shipping to a country | 8 | 50.0% | 50.0% – 50.0% | 0.0 pp | 50.0% | 12.5% | 0 |
| UK vs US buyer | 8 | 75.0% | 75.0% – 75.0% | 0.0 pp | 75.0% | 50.0% | 0 |
| **All prompts** | 48 | 70.8% | 70.8% – 70.8% | 0.0 pp | 70.8% | 60.4% | 0 |

Tool-call error rate (INVALID_INPUT): 0.0% (0 of 48 calls). All error results by code: none (0.0% of calls; UNSUPPORTED_COUNTRY is often the correct answer). Answer-pattern checks passed: 0.0% of runs that have them.

## Condition: degraded catalogue

| Intent | Runs | Selection rate (mean) | Min – max across repeats | SD | Per repeat | Expected tool calls made | Run errors |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| Specific item | 8 | 87.5% | 87.5% – 87.5% | 0.0 pp | 87.5% | 100.0% | 0 |
| Budget | 8 | 12.5% | 12.5% – 12.5% | 0.0 pp | 12.5% | 100.0% | 0 |
| Comparison | 8 | 25.0% | 25.0% – 25.0% | 0.0 pp | 25.0% | 100.0% | 0 |
| Availability | 8 | 75.0% | 75.0% – 75.0% | 0.0 pp | 75.0% | 0.0% | 0 |
| Shipping to a country | 8 | 25.0% | 25.0% – 25.0% | 0.0 pp | 25.0% | 12.5% | 0 |
| UK vs US buyer | 8 | 37.5% | 37.5% – 37.5% | 0.0 pp | 37.5% | 50.0% | 0 |
| **All prompts** | 48 | 43.8% | 43.8% – 43.8% | 0.0 pp | 43.8% | 60.4% | 0 |

Tool-call error rate (INVALID_INPUT): 0.0% (0 of 48 calls). All error results by code: none (0.0% of calls; UNSUPPORTED_COUNTRY is often the correct answer). Answer-pattern checks passed: 0.0% of runs that have them.

## Degraded vs full catalogue

Same prompts, same run count, same scripted baseline. The degraded catalogue has no attributes or tags, vague titles (`<brand> <category>`) and no shipping data; see `packages/evals/src/degrade.ts`.

| Intent | Full (mean) | Degraded (mean) | Difference |
| --- | ---: | ---: | ---: |
| Specific item | 100.0% | 87.5% | 12.5 pp |
| Budget | 37.5% | 12.5% | 25.0 pp |
| Comparison | 62.5% | 25.0% | 37.5 pp |
| Availability | 100.0% | 75.0% | 25.0 pp |
| Shipping to a country | 50.0% | 25.0% | 25.0 pp |
| UK vs US buyer | 75.0% | 37.5% | 37.5 pp |
| **All prompts** | 70.8% | 43.8% | 27.1 pp |

## Definitions

**Tool-call error rate:** Tool calls that returned INVALID_INPUT (arguments failing the input schema, or an unknown tool or category), divided by all tool calls. Other error codes are counted separately in tool_call_errors_by_code: UNSUPPORTED_COUNTRY is often the correct answer, and NOT_FOUND usually means a guessed id or SKU.

## Limitations

This is a pipeline check with a scripted, non-model baseline. Its numbers describe that script, not any AI model, and must not be quoted as model results. Sample size is small: 48 prompts, 1 run(s) per prompt per condition, so a single prompt moves a per-intent rate by several points. There is one store, and it is fictional; results may not carry over to larger or messier catalogues. Results hold for scripted-baseline as served on 2026-11-29; model versions and API behaviour change. Model output varies between runs; the spread columns show how much, and differences smaller than that spread should not be read as real. Selection is graded from the model's own RECOMMENDED line, which checks the product chosen, not the quality of the explanation. The degraded catalogue has no shipping data, so every product looks unshippable. That makes prompts whose correct answer is "nothing ships there" easier in the degraded condition, and can narrow or even reverse the gap on shipping and UK vs US prompts. Tools were served by the eval harness's stub, not by the spec 02 server, so ranking and errors are the stub's.

## Scope

These evals measure this catalogue server, with the model(s) named above, on a fictional store's 20-product fixture. They make no claim about how ChatGPT shopping, Google AI Mode or any other assistant ranks products, and were not run against any real store.

## Tracing numbers to transcripts

Every run is listed in the `.json` report under `runs`, with its grade and a `transcript_ref` of the form `<file>#L<line>`. Each line of a transcripts file is one complete run: tool calls, arguments, outputs, final answer and API usage.
