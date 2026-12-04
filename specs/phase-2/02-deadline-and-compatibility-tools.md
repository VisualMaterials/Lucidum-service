# Phase 2, spec 02: deadline and compatibility tools

Project: Agent-ready catalogue server
Status: approved by Taylor, 3 Dec 2026, with the recommended options. Nothing built yet.
Branch: `phase2/02-deadline-tools`

## Goal

Let the assistant answer "will it arrive by Friday?" with real dates and
"what fits my stove?" from data, not guesswork. These power two of the top
gems: deadline-aware shopping and "fits what you already own".

## Scope

- **Arrival dates.** A pure function `estimateArrival(option, orderInstant, dispatch)`
  in `packages/catalog-core`:
  - Orders before `cutoff_local` on a dispatch day ship that day; otherwise the
    next dispatch day. Weekends and `holidays` are not dispatch days.
  - `earliest` and `latest` add `min_days` and `max_days` business days after
    dispatch, skipping weekends, and GB holidays for GB delivery only.
  - All times in `Europe/London` using built-in `Intl`, no new date library
    unless justified in the PR.
- **Clock.** The server reads the current time from an injectable clock.
  `CLOCK_FIXED=2026-12-07T10:00:00Z` (any ISO instant) fixes it for tests and
  evals. When fixed, the `order_date` input on `get_shipping_options` is honoured.
  Off by default.
- **`get_shipping_options`** returns `estimated_arrival` and `order_within`
  for every option (contract from 01).
- **`search_products` filters** (contract from 01):
  - `arrive_by`: keep a product only if at least one in-stock variant has an
    option whose `latest` arrival is on or before the date. Results say which
    option makes it (fastest qualifying option per product).
  - `compatible_with`: return products whose `provides` meets a `requires` of
    the given product, or the reverse.
  - `kit_role`: exact match.
  - Filters combine with the existing ones. The ranking function is unchanged
    and stays documented; no hidden boosts.
- **`get_product`** returns `fit`, `compatibility` and `kit_role`.
- **Errors**: `arrive_by` without `ship_to_country` or in the past returns
  `INVALID_INPUT` with a clear message. An `arrive_by` nothing can meet is an
  empty result with a `note`, not an error.
- **Tool descriptions** updated to say what the new filters do, within
  Claude's directory rules: describe the tool, never steer the model.

## Out of scope

Basket, account and UI work (04, 05, 06). Carrier APIs or real postcodes.
Holidays outside GB.

## Interfaces it depends on

Fixture and contracts from 01. Provides structured outputs consumed by the
compare and budget views (06) and the gem evals (07).

## Done criteria

1. Unit tests for `estimateArrival` covering: before and after cut-off, Friday
   after cut-off, a bank holiday Monday, Christmas and New Year 2026, US and DE
   options, and `min_days` equal to `max_days`.
2. Tool tests for each new filter, alone and combined, on the fixed clock.
3. A worked example in the PR: on the fixed clock `2026-12-07T10:00:00Z`
   (a Monday), the GB Standard and Next day dates for the Fellside jacket.
4. Existing tests and eval prompts unaffected.
5. Results stay well under Claude's limit of about 150,000 characters per tool result ([Anthropic](https://claude.com/docs/connectors/building/index.md)).

## Open questions for Taylor

None.
