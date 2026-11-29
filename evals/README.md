# Evals (spec 03)

Measures whether an assistant using the catalogue server picks the right
product and calls the tools correctly, on a full and a deliberately degraded
copy of the fictional Northfield catalogue. Code is in `packages/evals`.

| Path | What |
| --- | --- |
| `evals/prompts/*.jsonl` | 48 shopper prompts, one file per intent, each with its acceptable products, expected tool calls and a note citing the fixture facts behind it. |
| `evals/reports/` | `<date>-<model>.md` and `.json` reports, plus `TEMPLATE.md`. |
| `evals/transcripts/<run id>/` | `full.jsonl` and `degraded.jsonl`, one complete run per line. |

## Current status

No real model run has been made. The only report here,
`reports/2026-11-29-scripted-baseline.md`, is a **pipeline check**: a scripted
keyword baseline (not a model) run against the stub server with no API calls.
Its numbers describe that script only.

The tools are served by a stub (`packages/evals/src/stub-server.ts`) until spec
02's server lands. The swap is at `packages/evals/src/server.ts`.

## Run

```sh
pnpm evals:run --dry-run                     # calls, estimated tokens and cost; no API calls
pnpm evals:run --provider scripted --repeats 1   # pipeline check, no API calls

# Real run: Claude with the server attached as an MCP connector.
export ANTHROPIC_API_KEY=...                 # read only from the environment
export EVALS_BUDGET_USD=...                  # refuses to start above this estimate
export EVALS_SERVER_URL_FULL=https://...     # server serving the full catalogue
export EVALS_SERVER_URL_DEGRADED=https://... # server serving the degraded catalogue
pnpm evals:run --model <claude model id>

# Same, with tools passed as client tools and run in-process (no deployed server needed).
pnpm evals:run --transport local --model <claude model id>
```

Options: `--repeats` (default 5), `--conditions full,degraded`, `--limit <n>`,
`--effort`, `--concurrency` (default 2), `--date`. `--provider openai` is
reserved and not implemented (spec 03 open question 2).

The MCP connector is called by Anthropic's servers, so the URLs must be
reachable from the internet (a deployment, or a tunnel to a local server).

## Grading

Deterministic, no LLM judge. The system prompt asks the model to end with
`RECOMMENDED: <ids>` or `RECOMMENDED: none`.

- **Selection** passes when every recommended id is in the prompt's acceptable
  set (at least one), or when nothing is recommended and the prompt allows it.
- **Expected tool calls** passes when every expected call (tool and argument
  subset) was made at least once.
- **Tool-call error rate** is calls returning `isError` over all calls.
- **Answer patterns** (a few prompts) are regexes the final answer must match,
  e.g. saying a size is out of stock.

Selection is lenient for availability prompts (naming the product, or nothing,
passes); read it together with the expected-tool-call rate.

## Budget guard

The estimate uses a chars/4 token heuristic, fixed per-run assumptions (see
`packages/evals/src/budget.ts`) and a price table copied on 2026-11-03. It is
an estimate, not a quote. A real run refuses to start with no budget, with a
model missing from the price table, or with an estimate above the budget.
