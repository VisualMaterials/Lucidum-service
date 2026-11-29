# Evals (spec 03)

Measures whether an assistant using the catalogue server picks the right
product and calls the tools correctly, on a full and a deliberately degraded
copy of the fictional Northfield catalogue. Code is in `packages/evals`.

| Path | What |
| --- | --- |
| `evals/prompts/*.jsonl` | 48 shopper prompts, one file per intent, each with its acceptable products, expected tool calls and a note citing the fixture facts behind it. |
| `evals/reports/` | Real model-run reports only (`<date>-<model>.md` and `.json`), plus `TEMPLATE.md`. Empty of results until the first real run. |
| `evals/transcripts/<run id>/` | Transcripts of real runs: `full.jsonl` and `degraded.jsonl`, one complete run per line. |
| `evals/examples/pipeline-check/` | The scripted-stub pipeline check and its transcripts. Not a model result. |

## Current status

No real model run has been made, so `evals/reports/` holds no results. The
only report in the repo, `examples/pipeline-check/2026-11-29-scripted-baseline.md`,
is a **pipeline check**: a scripted keyword baseline (not a model) run against
the stub server with no API calls. Its numbers describe that script only.
`--provider scripted` always writes to `evals/examples/pipeline-check/`.

The tools are served by a stub (`packages/evals/src/stub-server.ts`). Spec 02's
server is now on main; the swap is at `packages/evals/src/server.ts`.

Tool errors are read with `parseToolError` (`packages/evals/src/tool-error.ts`),
which accepts a JSON text block or `structuredContent`, so the harness works
whether or not the proposed error-shape change is made.

## Run

```sh
pnpm evals:run --dry-run                     # calls, estimated tokens and cost; no API calls
pnpm evals:run --provider scripted --repeats 1   # pipeline check, no API calls; writes to evals/examples/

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
