# Case study: agent-ready catalogue server

Status: **skeleton**, 29 Nov 2026. Each section has a short prompt saying what
goes in it. Fill a section only once the work it describes exists, and replace
the prompt when you do. As of this date, specs 01 to 04 are built. Host
testing, hosting and a real eval run are not done.

Rules for filling this in:

- Every number comes from a file in `evals/reports/`. Cite the path and date.
- Every claim about a platform (Claude, ChatGPT, a directory, a protocol) links
  a source and gives a "checked on" date, or is labelled **unverified**.
- Say plainly that the store is fictional.

---

## 1. Summary

> _Prompt:_ Three or four sentences. What was built, for which kind of client,
> and the one result worth knowing. Write this last.

## 2. The problem

> _Prompt:_ Why a store's catalogue needs to be readable by AI assistants. What
> goes wrong when it isn't: wrong items, stale stock, wrong country. Keep any
> market claim sourced and dated, or drop it.

## 3. The fictional store

> _Prompt:_ Northfield Outdoor, and why it's fictional. What the fixture
> deliberately includes (out-of-stock products and variants, items that don't
> ship to the US, one GB-only item) and why each case matters. Source:
> `fixtures/northfield/catalog.json`, [spec 01](../specs/01-foundation.md).

## 4. What was built

> _Prompt:_ The four read-only tools (`apps/server`), the two `ui://`
> resources (`packages/ui`), the ACP-style and Shopify-style adapters
> (`packages/catalog-core`) and the evals harness (`packages/evals`). Link
> [`docs/architecture.md`](architecture.md). Say plainly that the server has not
> yet been tested in a real Claude or ChatGPT host, until it has, and link the
> PR that records it.
>
> Screenshots: `packages/ui/screenshots/` come from the local mock host. Label
> them that way, or replace them with real-host screenshots from spec 04.

## 5. Decisions and trade-offs

> _Prompt:_ The choices a senior engineer would question: money as decimal
> strings, out-of-stock as an answer not an error, errors as a JSON text block
> rather than `structuredContent` (changed on 29 Nov 2026), self-contained
> schemas, keyword ranking with published weights, read-only scope, MCP SDK 1.x
> with hand-registered UI resources, rate-limit defaults left untuned. One line
> on why for each, and what it cost. Sources:
> [`contracts/README.md`](../contracts/README.md),
> [`apps/server/README.md`](../apps/server/README.md),
> [`packages/ui/README.md`](../packages/ui/README.md) and PR descriptions.

## 6. How it was measured

> _Prompt:_ The method as built ([`evals/README.md`](../evals/README.md)):
> 48 prompts across six intent tags, full vs degraded catalogue, repeats per
> prompt, deterministic grading (selection, expected tool calls, tool-call
> error rate), the budget guard, and which transport attached the server. Name
> the model(s) only once a real run exists. Method only, no results here.

## 7. Results

> **PLACEHOLDER — fill from evals/reports/&lt;file&gt; only**
>
> No real model run has been made. `evals/reports/` holds only `TEMPLATE.md`.
> `evals/examples/pipeline-check/` is a scripted baseline, not a model, so
> don't quote it here. When a real run exists, quote figures from a single
> named report (`evals/reports/<run id>.md`), give its date and model ID, show
> the spread across runs as well as averages, and copy its limitations
> paragraph. Don't round, combine or extrapolate beyond what the report
> states.

## 8. What broke along the way

> _Prompt:_ The two or three most instructive problems, each linked to the PR
> or issue where it was fixed. Pull from `docs/what-broke.md` once that exists.
> Known candidates to check against the PRs: the error-shape change (SDK
> clients validated `structuredContent` on errors) and the rate-limit
> `X-Forwarded-For` bypass fix.

## 9. Limits

> _Prompt:_ What this does not show: one fictional store, a small prompt set,
> specific model versions, no real ChatGPT or Google ranking claims, no
> checkout. Be blunt.

## 10. What a client would get

> _Prompt:_ How this maps to a real engagement: pointing the server at their
> feed, the handover doc, the support window. Link `docs/handover.md` once it
> exists. No pricing or delivery promises without Taylor's sign-off.

## Contacts

- Support contact: `<SUPPORT_CONTACT — Taylor to decide, spec 05 open question 1>`
- Privacy contact: `<PRIVACY_CONTACT — Taylor to decide, spec 05 open question 1>`
