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

Two runs, one report each. Every figure below is copied from those reports,
not rounded, combined or extrapolated.

|                                                        | Opus 5.5                                                   | Sonnet 5.5                                                   |
| ------------------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------ |
| Report                                                 | [`2026-12-02-claude-opus-5-5-mx60duys`](../evals/reports/2026-12-02-claude-opus-5-5-mx60duys.md)     | [`2026-11-30-claude-sonnet-5-5-mx3rtig6`](../evals/reports/2026-11-30-claude-sonnet-5-5-mx3rtig6.md)   |
| Model ID                                               | `claude-opus-5-5`                                          | `claude-sonnet-5-5`                                          |
| Date                                                   | 2026-12-02                                                 | 2026-11-30                                                   |
| Selection rate, full catalogue (mean; range over 3 repeats) | 97.9% (97.9% – 97.9%)                                 | 95.8% (93.8% – 97.9%)                                        |
| Selection rate, degraded catalogue                     | 27.1% (27.1% – 27.1%)                                      | 31.9% (31.3% – 33.3%)                                        |
| Full minus degraded                                    | 70.8 pp                                                    | 63.9 pp                                                      |
| Expected tool calls made, full catalogue               | 93.1%                                                      | 97.9%                                                        |
| Tool-call error rate (INVALID_INPUT), full catalogue   | 1.3% (6 of 476 calls)                                      | 0.6% (3 of 514 calls)                                        |

**Setup:**
- 48 shopper prompts across six intents, 3 repeats each, on two versions of the catalogue: 288 runs per model.
- The catalogue is a fictional 20-product store. The degraded version has no attributes or tags, vague titles and no shipping data.
- Tools ran in process against the real server (`--transport local`).
- Grading is deterministic, with no LLM judge.

Per-intent tables, spread and definitions are in each report. Every graded run points at its transcript line.

**Read with care:**

- **The grading is strict about extra products.** For "Can you find me a small gas stove for camping?" (`spec-05`), both models recommend the stove and also the gas canister it needs, whose listing says gas is sold separately. Any product outside the expected set fails the prompt, so this one fails on every repeat. It accounts for all 3 of Opus's 144 full-catalogue misses and 3 of Sonnet's 6.
- **The two runs are not a model comparison.** They ran on different dates, and on the full catalogue they differ by only a few runs out of 144.
- **The degraded catalogue makes some prompts easier.** With no shipping data, every product looks unshippable, so prompts whose right answer is "nothing ships there" become easier. This narrows the gap for shipping and UK vs US prompts.
- **What the reports' limitations sections say:** small sample, one fictional store, specific model versions, and variance between runs. These evals measure this server with these models only. They make no claim about how ChatGPT shopping, Google AI Mode or any other assistant ranks products.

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
