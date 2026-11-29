# Spec 05: docs

Project: Agent-ready catalogue server
Status: draft for Taylor's review, 28 Nov 2026. Nothing built, created or pushed.
Branch: `spec/05-docs`

## Goal

The written proof that turns the code into client work: a README a client can follow, a handover doc, the submission packs for the Claude directory and ChatGPT apps, a privacy policy draft written to CIPP/E standards, and an honest "what broke along the way" log. These are the answers to the live client's screening questions, backed by a real build.

## Scope

- `README.md`: what it is, the fictional-store notice, quick start, tool list, architecture diagram, and the eval headline taken only from a real report in `evals/reports/`.
- `docs/handover.md`: how to point the server at a real catalogue (ACP-style feed or Shopify export), configuration, rate limits, logs, and a two-week support checklist (mirrors the client ask for "a short handover doc and two weeks of bug fixes").
- `docs/field-guide.md`: which product fields matter most for an assistant to recommend an item and why, citing eval results from 03 where they exist and marking anything else as reasoning, not measured.
- `docs/agent-checkout-risks.md`: what can go wrong when an agent checks out for a customer and how a later phase would handle it. Clearly labelled as not built.
- `docs/claude-directory-pack.md`: every field the Claude submission portal asks for (name ≤100 chars, one-liner ≤200, description ≤2,000, categories, docs URL, privacy policy URL, support contact, icon, slug), tool annotation table, test account notes, and screenshot list from 04. Sources: [submission docs](https://claude.com/docs/connectors/building/submission.md), [directory docs](https://claude.com/docs/connectors/directory.md).
- `docs/chatgpt-app-pack.md`: the ChatGPT app submission checklist (MCP connectivity details, testing guidelines, directory metadata, country availability settings, privacy policy) per [OpenAI](https://openai.com/index/developers-can-now-submit-apps-to-chatgpt/). Items only seen in third-party sources are marked unverified.
- `docs/privacy-policy-draft.md`: covers data collection, use and storage, third-party sharing, retention and contact, as Claude's directory requires, and names the log fields from 02. Marked draft, not legal advice.
- `docs/availability.md`: dated table of what works for UK, EU and US shoppers per surface, copied from the market map with sources, plus a "last checked" date.
- `docs/what-broke.md`: a dated log of real problems hit during 01 to 04 and how they were fixed. Entries come only from PRs and issues.

## Out of scope

- Marketing site, blog posts, Upwork profile text or proposals.
- Actually submitting to any directory, or publishing the repo. Both need Taylor's explicit approval.
- Legal sign-off on the privacy policy.
- Docs for features not built.

## Interfaces it depends on

- From 01: folder layout and README stub.
- From 02: tool names, schemas, config options, log fields, auth modes.
- From 03: report files; docs cite them by path and date and never restate numbers that are not in a report.
- From 04: screenshot set and the prompt for each image.
- From the market map: availability table and sources.

## Done criteria

1. A person new to the repo can run the server and call each tool from the README alone (tested by a fresh session following it word for word).
2. The Claude directory pack has every portal field filled, and the tool annotation table matches the code.
3. Every factual claim about a platform links a source and a "checked on" date; unverified items are labelled.
4. Every number in the docs traces to a file in `evals/reports/`.
5. The privacy policy draft covers all five required areas and the actual log fields.
6. `what-broke.md` has at least one entry per spec 01 to 04, each linked to a PR or issue.

## Open questions for Taylor

1. Support contact and privacy contact to use in the packs (your own, or a project address)?
2. Should the availability page be public later, as proof idea 3 in small form?
