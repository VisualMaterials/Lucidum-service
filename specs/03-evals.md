# Spec 03: evals

Project: Agent-ready catalogue server
Status: draft for Taylor's review, 28 Nov 2026. Nothing built, created or pushed.
Branch: `spec/03-evals`

## Goal

Measure, repeatably, whether an assistant using the server picks the right product and calls the tools correctly, and show how results change when the catalogue data improves. This is the "measured selection" proof clients cannot get elsewhere. All numbers come from real runs; nothing is estimated or invented.

## Scope

- **Server tests (deterministic):** contract tests for each tool's schema, ranking tests with fixed expected top results, and regression snapshots.
- **Prompt set:** 40 to 60 shopper prompts written against the Northfield fixture, each with an expected product or acceptable set, tagged by intent (specific item, budget, comparison, availability, shipping to a country, UK vs US buyer). Stored as `evals/prompts/*.jsonl`.
- **Model runs:** a runner that calls the Claude API with the server attached as an MCP connector, and records tool calls, arguments, final answer and whether the expected product was recommended. An OpenAI runner is optional and behind a flag.
- **Data-quality experiment:** run the same prompts on two versions of the catalogue: a deliberately degraded copy (missing attributes, vague titles, no shipping data) and the full copy. Report the difference.
- **Repeat runs:** each prompt runs N times (default 5) to show variance. Reports show the spread, not only an average.
- **Report:** `evals/reports/<date>-<model>.md` and `.json` with: model ID, date, prompt count, runs per prompt, selection rate per intent tag, tool-call error rate, spread across runs, and the raw transcripts path.
- Cost guard: a dry-run mode that counts calls and refuses to start above a configured budget.

## Out of scope

- Claims about how real ChatGPT shopping or Google AI Mode rank products. The evals measure this server with these models only, and reports must say so.
- Any testing against real stores or client sites.
- Fine-tuning, prompt optimisation of the models, or LLM-as-judge scoring unless Taylor approves it later.
- Publishing results. Reports stay in the repo until Taylor approves them.

## Interfaces it depends on

- From 01: fixture catalogue, `CatalogItem` type, CI.
- From 02: `createServer(config)` for in-process tests; deployed or local server URL for model runs; tool names and schemas.
- API keys for Claude (and optionally OpenAI) supplied by Taylor as environment secrets, never committed.

## Done criteria

1. `pnpm test` runs all deterministic server tests in CI without API keys.
2. `pnpm evals:run --dry-run` prints the number of calls and estimated tokens and makes no API calls.
3. One real run on a Claude model produces a report with every field listed above, and the model ID and date recorded.
4. The degraded vs full catalogue comparison is produced from the same prompts and run count, and the report states both conditions.
5. Each report includes a plain limitations paragraph (sample size, single store, model version, variance).
6. No report contains numbers that cannot be traced to a transcript file.

## Open questions for Taylor

1. Which Claude model(s) to evaluate, and a budget ceiling per run?
2. Include OpenAI runs in v1, or Claude only?
