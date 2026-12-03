# Phase 2: dynamic Northfield

Project: Agent-ready catalogue server (repo `VisualMaterials/lucidum-service`)
Status: approved by Taylor, 3 Dec 2026, with the recommended options. Nothing built yet.

## Goal

Move the Northfield demo from levels 1 and 2 (readable, visual) to levels 3 to 5
(guided, personal, transactional), and show the top five "gems" in one scripted
conversation in Claude and ChatGPT. Measure the gems' behaviour with evals so
Agent-Ready has its own evidence.

Basis:
- [How far an MCP server can go](https://claude.ai/artifact/XE59uaezXCSyjGN65zSB9r) (levels, client support, commerce limits)
- [E-commerce gems only an MCP can deliver](https://claude.ai/artifact/W1yZedXLam87yFCM8fCNiF) (ranked gems, KPI evidence)

## The demo this phase must make possible

> "My partner and I are doing a two-night wild camp in the Cairngorms, leaving
> Friday. I'm a size 10 and already have a gas stove. Budget about £400."

The assistant builds a kit list from the catalogue (trip-to-kit planner), keeps
only items that arrive by Friday with real dates (deadline-aware shopping),
picks sizes from the shopper's stated size and Northfield's fit data (fit),
adds a canister that fits the stove and skips a second stove (compatibility),
compares a rival jacket the shopper mentions (comparison), rebalances to £400
in a budget view, puts the kit in a basket and hands off to a test checkout.
Signed in, the shopper sees past orders and asks to swap a pair of boots for
another size (exchange).

## Specs and build order

| Spec | Branch | Depends on | Can start |
| --- | --- | --- | --- |
| [01 Data and contracts](01-data-and-contracts.md) | `phase2/01-data-contracts` | none | First |
| [02 Deadline and compatibility tools](02-deadline-and-compatibility-tools.md) | `phase2/02-deadline-tools` | 01 merged | Wave 2 |
| [03 Guidance layer](03-guidance-layer.md) | `phase2/03-guidance` | 01 merged | Wave 2 |
| [04 Basket and checkout handoff](04-basket-and-checkout.md) | `phase2/04-basket` | 01 merged | Wave 2 |
| [05 Sign-in and account](05-sign-in-and-account.md) | `phase2/05-sign-in` | 01 merged | Wave 2 |
| [06 New views](06-ui-views.md) | `phase2/06-views` | 01 merged; mocks for 02 and 04 outputs | Wave 2 |
| [07 Gem evals](07-gem-evals.md) | `phase2/07-evals` | 01 merged; runs fully once 02 and 03 merge | Wave 2 |
| [08 Docs and fixes](08-docs-and-fixes.md) | `phase2/08-docs` | none for the fixes; final pass after the others | First (fixes), last (demo docs) |
| [09 Try the MCP film](09-try-mcp-film.md) | `phase2/09-film` | 02, 03, 04, 05 merged | Wave 3 |

Spec 01 is small and goes first because it changes the frozen contracts and
fixture that everything else reads. Once it merges, 02 to 07 run in parallel
cloud sessions, one branch each. 08 fixes the stale README and spec 02 limits
straight away, then does a closing pass.

## Rules for every session

- `CLAUDE.md` applies. Contracts in `/contracts` are frozen except where spec
  01 changes them; that change is approved by Taylor approving this phase.
  No other session edits `/contracts`. If a session needs a contract change,
  it stops and says so in its PR.
- All new data is fictional and labelled as such. No real-brand size charts,
  no invented claims about real products or shops.
- No real payment, real orders or real personal data anywhere.
- Existing 48 eval prompts must still pass at their current rates, within
  run-to-run spread, after each merge.
- Nothing is deployed to fly.dev until Taylor approves.

## Out of scope for phase 2

Back-in-stock alerts (Events), reserve in a local shop, photo search, other
languages, staff-side insight server, in-assistant payment, ACP or UCP
endpoints, moving the server to MCP revision 2026-07-28. Each is noted in the
gems doc for a later phase.

## Decisions

Approved by Taylor on 3 Dec 2026 with the recommended options for choices 1 to 4, plus spec 09 for the site's "Try the MCP" film. Choices 5 to 7 are still open and are asked for when they block a session (07's real runs, 08's README fix and ChatGPT test).

## Open choices for Taylor (collected from all specs)

1. Sign-in: a small demo authorization server inside the repo (recommended), or a hosted identity provider. See 05.
2. Basket storage: signed basket handle with no database (recommended), or a small database on Fly. See 04.
3. Catalogue size: keep the 20 products (recommended), or add care and refill products for the care gem. See 01.
4. Size advice input: body measurements and UK sizes only (recommended), or sizes in named real brands. See 03.
5. Eval budget for the new gem evals: needs a figure in GBP or USD per model run. See 07.
6. Whether to test the deployed demo in ChatGPT as part of this phase (needs a ChatGPT plan with developer mode). See 08.
7. Confirm what you have already tested in Claude, so the README fix states it truly. See 08.
