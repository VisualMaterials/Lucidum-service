# Phase 2, spec 08: docs and fixes

Project: Agent-ready catalogue server
Status: approved by Taylor, 3 Dec 2026, with the recommended options. Nothing built yet.
Branch: `phase2/08-docs` (part A can merge on its own, before the rest of phase 2)

## Goal

Fix what is out of date now, then, once 02 to 07 merge, document phase 2 so a
prospect can try the dynamic demo and a senior engineer can judge it quickly.

## Scope

### Part A: fixes, start immediately

- `README.md` status table: hosting is live at `dry-water-8759.fly.dev`, not
  "not deployed yet". Update "Tested as a Claude custom connector" and "Tested
  in ChatGPT developer mode" to their true state; Taylor confirms what has
  been tested before the PR is marked ready.
- `specs/02-server-core.md` (and the copy in the project's
  `/specs/catalog-server/`): replace "25,000-token tool-result limit and
  300-second timeout" with Anthropic's current figures: about 150,000
  characters and 240 seconds per tool call on claude.ai and Desktop, and
  25,000 tokens in Claude Code
  ([Anthropic, checked 3 Dec 2026](https://claude.com/docs/connectors/building/index.md)).
- `contracts/README.md` keeps its own history; part A does not touch it.

### Part B: phase 2 docs, after 02 to 07 merge

- **README**: phase 2 rows in the status table; new tools, prompts and
  resources; the sign-in note; eval results copied from 07's reports only.
- **`/connect` page**: new "Things to ask" that show each gem (deadline, kit,
  fit, compatibility, compare, basket, sign-in and exchange), each with its
  "Ask in Claude" and "Ask in ChatGPT" link. A plain line that sign-in uses
  fictional demo accounts and checkout takes no payment.
- **`/how-it-works` page**: the levels ladder (readable, visual, guided,
  personal, transactional) with what Northfield shows at each, using only
  facts from the repo and the two research docs.
- **`docs/demo-script.md`**: the five-minute Cairngorms script from the phase
  2 README, step by step, with what to say at each step and the fallback if a
  host lacks a feature (for example no app tools in an organisation).
- **`docs/privacy-policy-draft.md`**: add what sign-in, basket handles and
  exchange requests would process in a real deployment, lawful-basis notes to
  complete per client, and that the demo processes no real personal data.
  Marked as a draft for Taylor (CIPP/E) to finalise.
- **`docs/claude-directory-pack.md`**: new tools with titles and annotations,
  the sign-in test account, allowed link URIs for the checkout page.
- **`docs/architecture.md`**: the auth server, basket handle and clock.

## Out of scope

Deploying to fly.dev (Taylor approves separately), directory submissions,
marketing copy beyond the demo site.

## Done criteria

1. Part A merged with Taylor's confirmation of tested status.
2. Every figure in docs traces to a repo report or a cited page; no invented
   metrics.
3. Storefront tests and lint pass; links on `/connect` checked.

## Open questions for Taylor

1. Should phase 2 include a ChatGPT test of the deployed demo? It needs a
   ChatGPT plan with developer mode and your sign-in; nothing has been tested
   in ChatGPT yet.
2. Has Northfield been tested by you in Claude as a custom connector? The
   README still says no. (It answered as a connector in my session on
   3 Dec 2026.)
