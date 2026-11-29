# Eval report: ‹MODEL ID›, ‹YYYY-MM-DD›

> **TEMPLATE. NO RESULTS.** Every `‹…›` is a placeholder. Real reports are
> written by `pnpm evals:run` as `<run id>.md` and `.json` next to this
> file, and every number in them comes from the transcripts they link to. Do
> not fill this template in by hand.

| Field | Value |
| --- | --- |
| Model ID | `‹model id, e.g. as passed to --model›` |
| Provider | ‹anthropic-mcp / anthropic-local-tools› |
| Transport | ‹mcp-connector / local-tools› |
| Server | ‹what served the tools› |
| Server URLs | full: `‹url›`, degraded: `‹url›` |
| Date | ‹YYYY-MM-DD› |
| Run ID | `‹run id›` |
| Prompt count | ‹n› |
| Runs per prompt (per condition) | ‹N, default 5› |
| Conditions | full, degraded |
| Raw transcripts | `evals/transcripts/‹run id›/full.jsonl`, `…/degraded.jsonl` |
| Tokens used (from API usage) | ‹in› in / ‹out› out |

## Condition: full catalogue

| Intent | Runs | Selection rate (mean) | Min – max across repeats | SD | Per repeat | Expected tool calls made | Run errors |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| Specific item | ‹›  | ‹›% | ‹›% – ‹›% | ‹› pp | ‹r1›, ‹r2›, … | ‹›% | ‹› |
| Budget | ‹› | ‹›% | ‹›% – ‹›% | ‹› pp | … | ‹›% | ‹› |
| Comparison | ‹› | ‹›% | ‹›% – ‹›% | ‹› pp | … | ‹›% | ‹› |
| Availability | ‹› | ‹›% | ‹›% – ‹›% | ‹› pp | … | ‹›% | ‹› |
| Shipping to a country | ‹› | ‹›% | ‹›% – ‹›% | ‹› pp | … | ‹›% | ‹› |
| UK vs US buyer | ‹› | ‹›% | ‹›% – ‹›% | ‹› pp | … | ‹›% | ‹› |
| **All prompts** | ‹› | ‹›% | ‹›% – ‹›% | ‹› pp | … | ‹›% | ‹› |

Tool-call error rate (INVALID_INPUT): ‹›% (‹n› of ‹calls› calls). All error results by code: ‹CODE n, …›.

## Condition: degraded catalogue

‹Same table as above, for the degraded catalogue.›

## Degraded vs full catalogue

Same prompts, same run count, same model. The degraded catalogue has no
attributes or tags, vague titles (`<brand> <category>`) and no shipping data;
see `packages/evals/src/degrade.ts`.

| Intent | Full (mean) | Degraded (mean) | Difference |
| --- | ---: | ---: | ---: |
| ‹intent› | ‹›% | ‹›% | ‹› pp |

## Definitions

**Tool-call error rate:** calls that returned INVALID_INPUT, divided by all tool
calls. Other codes are counted separately (UNSUPPORTED_COUNTRY is often correct).

## Limitations

‹Generated: sample size, single fictional store, model version and date,
run-to-run variance, what the RECOMMENDED-line grading does and does not
check, and whether the stub or the spec 02 server served the tools.›

## Scope

These evals measure this catalogue server, with the model(s) named above, on a
fictional store's 20-product fixture. They make no claim about how ChatGPT
shopping, Google AI Mode or any other assistant ranks products, and were not
run against any real store.

## Tracing numbers to transcripts

Every run is listed in the `.json` report under `runs`, with its grade and a
`transcript_ref` of the form `<file>#L<line>`.
