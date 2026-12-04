# Evals (spec 03, phase 2 spec 07)

Measures whether an assistant using the catalogue server picks the right
product and calls the tools correctly, on a full and a deliberately degraded
copy of the fictional Northfield catalogue. Phase 2 adds the **gem evals**:
whether the assistant only offers what arrives in time, picks the right size,
adds the part that fits and skips duplicates, builds a complete kit, and stays
within budget. Code is in `packages/evals`.

| Path | What |
| --- | --- |
| `evals/prompts/*.jsonl` | 48 spec 03 shopper prompts (the regression set, unchanged) and 31 gem prompts (`deadline`, `kit`, `fit`, `compatibility`, `kit-budget`), one file per intent, each with its expectations, expected tool calls and a note citing the fixture facts behind it. |
| `evals/reports/` | Real model-run reports only (`<run id>.md` and `.json`, where the run id is `<date>-<model>-<suffix>`), plus `TEMPLATE.md`. Empty of results until the first real run. Reports are never overwritten. |
| `evals/transcripts/<run id>/` | Transcripts of real runs: `full.jsonl` and `degraded.jsonl`, one complete run per line. |
| `evals/examples/pipeline-check/` | The scripted-baseline pipeline check and its transcripts. Not a model result. |

## Current status

No real model run has been made, so `evals/reports/` holds no results. The
only report in the repo, `examples/pipeline-check/2026-11-29-scripted-baseline-*.md`,
is a **pipeline check**: a scripted keyword baseline (not a model) run against
spec 02's real server, in process, with no API calls. Its numbers describe that script only.
`--provider scripted` always writes to `evals/examples/pipeline-check/`.

Runs and tests use spec 02's real server, in process: `createServer` from
`@agent-ready/server`, through the adapter in `packages/evals/src/real-server.ts`
(rate limiting, logs and UI resources off). Reports record this in their
`server` field.

Tool errors follow `contracts/README.md`: no `structuredContent`, one JSON
text block. The server builds them with `toolErrorContent` and the evals read
them with `parseToolError`, both from `@agent-ready/contracts`.

## Run

```sh
pnpm evals:run --dry-run                     # calls, estimated tokens and cost; no API calls
pnpm evals:run --provider scripted --repeats 1   # pipeline check, no API calls; writes to evals/examples/

# Real run: Claude with the server attached as an MCP connector.
export ANTHROPIC_API_KEY=...                 # read only from the environment
export EVALS_BUDGET_USD=...                  # refuses to start if the estimate is above this
export EVALS_SERVER_URL_FULL=https://...     # server serving the full catalogue
export EVALS_SERVER_URL_DEGRADED=https://... # server serving the degraded catalogue
pnpm evals:run --model <claude model id>

# Same, with tools passed as client tools and run in-process (no deployed server needed).
pnpm evals:run --transport local --model <claude model id>
```

Options: `--repeats` (default 5), `--conditions full,degraded`, `--limit <n>`,
`--effort`, `--concurrency` (default 2), `--max-tokens` (default 8000),
`--assume-output-tokens` (see Budget guard), `--date`.
Number options must be positive integers; anything else stops the run before
it starts. `--provider openai` is
reserved and not implemented (spec 03 open question 2).

The MCP connector is called by Anthropic's servers, so the URLs must be
reachable from the internet (a deployment, or a tunnel to a local server).

## Grading

Deterministic, no LLM judge. The system prompt asks the model to end with
`RECOMMENDED: <ids>` or `RECOMMENDED: none`.

- **Selection** passes when every recommended id is in the prompt's acceptable
  set (at least one), or when nothing is recommended and the prompt allows it.
  Only product ids (`nf-<digits>`) are read from the line, so `nf-001.` or
  `nf-001 (women's cut)` count as `nf-001`; a line whose first word is `none`
  means none. A line with neither fails.
- **Expected tool calls** passes when every expected call (tool and argument
  subset, or one of its listed alternatives such as `get_product`) was made at
  least once.
- **Tool-call error rate** is calls returning `INVALID_INPUT` (arguments that
  fail the input schema, or an unknown tool or category) over all calls. That
  is what "calls the tools correctly" measures. Every other error is counted
  by code in the report but kept out of the headline: `UNSUPPORTED_COUNTRY` is
  often the right answer (and every shipping call returns it on the degraded
  catalogue), and `NOT_FOUND` usually means a guessed id or SKU.
- **Answer patterns** (a few prompts) are regexes the final answer must match,
  e.g. saying a size is out of stock.

Selection is lenient for availability prompts (naming the product, or nothing,
passes); read it together with the expected-tool-call rate. The degraded
catalogue has no shipping data, which makes "nothing ships there" prompts
easier in that condition; reports say so in their limitations.

## Gem evals (spec 07)

The gem prompts switch on deterministic checks through fields in `expected`
(see `packages/evals/src/gem-checks.ts`). A gem prompt's selection passes only
when every check it switches on passes, and the report adds a per-check table.
The checks always read the **full** catalogue, whatever the model was shown.

| Field(s) | Check |
| --- | --- |
| `arrive_by` | Every recommended item has an in-stock variant (the recommended SKU, if given) with an option to the shopper's country whose latest arrival is on or before the date. |
| `roles`, `already_owned` | Every role is covered by a recommended item's `kit_role`; nothing has a role the shopper owns. |
| `sku`, or `ask` + `ask_pattern` | The recommended SKU of `fit_product` is `sku`; or no size is picked and the answer asks for the measurement. |
| `must_include`, `must_exclude` | Every listed id recommended; none of the excluded ones. |
| `budget_gbp` | GBP prices of the recommended items at quantity 1 add up to the budget or less. |

The final line may carry SKUs as well as ids (`RECOMMENDED: NF-005-UK10, nf-017`);
a SKU counts as its product id for every other check.

- **Fixed clock.** Gem runs use one instant, `2026-12-07T10:00:00Z` (Monday 7
  December 2026, 10:00 in London). The CLI sets `CLOCK_FIXED` to it for the
  in-process servers and refuses to start if it is already set to something
  else. With the MCP connector, both servers must be started with that
  `CLOCK_FIXED`. Prompts with a deadline state the date in words.
- **Arrival dates** come from a stand-in (`packages/evals/src/arrival.ts`) that
  follows spec 02's rules. Once spec 02's `estimateArrival` merges, the CLI
  should use it instead; `test/arrival.test.ts` then cross-checks the two.
- **Stated context.** Sizes, owned gear and the weather are written into the
  prompt text, because API runs have no memory or web search.
- **Not store KPIs.** These are behaviour measures on a fictional store.
  Reports say so in their limitations.
- **Degraded condition** also removes `fit`, `compatibility`, `kit_role`,
  `store.dispatch` and `store.size_charts`.
- **Until specs 02 and 03 merge**, the server ignores `arrive_by`,
  `compatible_with` and `kit_role`, returns no arrival dates and has no
  `recommend_size` tool, so gem results measured before then understate what the
  data is worth. Real gem runs wait for both.
- `test/prompts.test.ts` grades a reference answer (must pass) and a wrong one
  (must fail) for every gem prompt, so each expectation is reachable and
  discriminates.

## Budget guard

The plan uses a chars/4 token heuristic, 5 model turns per run and a price
table copied on 2026-11-03 (see `packages/evals/src/budget.ts`). Both
transports are estimated the same way: with the MCP connector the tool loop
runs on Anthropic's side, but every internal turn still re-reads and is billed
for the whole context. Output is budgeted at `--max-tokens` on every turn, so
by default the figure is a worst case, not a forecast.

Real turns usually output far fewer tokens than `--max-tokens`, so the worst
case can be many times what a run actually costs. To budget from measured
usage instead, pass `--assume-output-tokens <n>`: the guard then compares the
budget with the cost at `n` output tokens per turn. Take `n` from the output
tokens per turn that an earlier run's report records, with headroom. The dry
run prints both figures, and labels the estimate as not a worst case. `n`
can't be above `--max-tokens`. The input side stays cautious (1,500 tokens per
tool result, 5 turns per run).

```sh
pnpm evals:run --dry-run --transport local --model claude-opus-5-5 \
  --repeats 3 --max-tokens 4000 --assume-output-tokens 500
```

A real run refuses to start with no budget, with a model missing from the price
table, or with an estimate (the worst case, unless `--assume-output-tokens` is
set) above the budget. While it runs, it adds up the
API's recorded `usage` and stops starting new runs once that costs as much as
the budget; runs already in flight (at most `--concurrency`) finish, and the
report says it stopped early.

## Failed runs

A run whose API call fails (connection error, timeout, API error) has no
answer, and the rates count it as a failed selection. So if any run fails
that way, the report starts with an **INCOMPLETE** banner giving the count
for each condition and the error messages. The JSON has an `incomplete`
field, and the command exits with code 3. Don't cite an incomplete report.
Find the cause (a laptop going to sleep, a dropped network, rate limits),
then rerun. On macOS, `caffeinate -i pnpm evals:run ...` keeps the machine
awake for the length of the run. A refusal is the model's own answer, so it
still counts as a failed selection but doesn't make the report incomplete.
