# Phase 2, spec 03: guidance layer

Project: Agent-ready catalogue server
Status: approved by Taylor, 3 Dec 2026, with the recommended options. Nothing built yet.
Branch: `phase2/03-guidance`

## Goal

Let Northfield shape the conversation the way a good shop assistant would:
ready-made starting points, its own size guides and policies as readable
documents, its fitters' know-how, and a size recommendation that asks for a
measurement only when it needs one. This is level 3 ("guided") and powers the
trip-to-kit planner and "fit from what you already wear" gems.

## Scope

- **Prompts** (MCP prompts, listed in a fixed order):
  - `plan_trip_kit` with arguments `trip`, `nights`, `people`, `leave_date`,
    `ship_to_country`, optional `budget` and `already_own`. The prompt text asks
    for a kit list built from `kit_role`, filtered with `arrive_by`, skipping
    roles the shopper already covers.
  - `check_my_fit` with `product_id` and optional `usual_uk_size`.
  - `compare_with` with `product_id` and `other_product` (free text about a
    rival item the shopper saw). The text asks for a fair side-by-side from
    Northfield's data and what the shopper says, with no claims about the rival
    beyond what the shopper or a cited source provides.
- **Resources** (and resource templates), deterministic order:
  - `northfield://guides/size-charts/{chart_id}`
  - `northfield://guides/fit/{product_id}`
  - `northfield://guides/kit-lists/{trip_type}` for three fictional expert
    lists: `wild-camp-2-nights`, `winter-day-hike`, `summer-day-hike`, written
    as Northfield's own advice and mapped to `kit_role`.
  - `northfield://policies/returns` and `northfield://policies/delivery`
    (the dispatch rules from 01 in plain English).
- **`recommend_size` tool** (contract from 01): deterministic. Uses the size
  chart and fit note; a stated UK size maps through the chart; `needs` lists
  missing measurements. When the client declared form elicitation and nothing
  usable was given, the tool may ask for the one missing measurement through
  elicitation; otherwise it returns `needs` so the assistant can ask in chat.
  Both paths are tested. The builder records which elicitation mechanism the
  pinned SDK uses (server-initiated request, or the newer multi round-trip
  pattern) in the PR.
- **Skill** `northfield-fitting` served with the Skills over MCP extension
  ([SEP-2640](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/extensions/skills/overview.mdx)):
  a `SKILL.md` on how Northfield fits boots and shells and builds kit lists,
  pointing at the resources above. If the pinned SDK has no helper, implement
  the extension's resource layout directly and say so in the PR. Hosts without
  skills support still get the same guidance through prompts and resources.
- Server capabilities advertise `prompts` and `resources` as well as `tools`.

## Out of scope

Tool logic from 02, basket and account (04, 05), UI (06). Advice on real
brands' sizing. Any instruction in prompts, resources or the skill that
tells the assistant to prefer Northfield, call unrelated tools, or ignore the
user (Claude directory rules forbid it).

## Interfaces it depends on

Fixture fields `fit`, `size_charts`, `kit_role` from 01. `arrive_by` and
`compatible_with` filters from 02 (prompts reference them by name; tests use
02's contract, not its code).

## Done criteria

1. `prompts/list`, `prompts/get`, `resources/list`, `resources/read` and
   `resources/templates/list` covered by tests; ordering is stable.
2. `recommend_size` tests: stated size, measurements, nothing given (both the
   elicitation and the `needs` path), the Scree Mid "go up half a size" case,
   and an item with no size chart.
3. Manual check in Claude as a custom connector: the three prompts appear and
   run; screenshot in the PR. ChatGPT check only if Taylor chooses (see 08).
4. Kit lists and fit notes reviewed for the "fictional, no invented claims"
   rule; PR lists every invented value.

## Open questions for Taylor

Decided 3 Dec 2026: body measurements and UK sizes only.

1. Size advice from body measurements and UK sizes only (recommended), or also
   "I'm an M in Brand X"? The second needs real brands' charts, which we would
   have to cite and keep current.
