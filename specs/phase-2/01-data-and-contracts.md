# Phase 2, spec 01: data and contracts

Project: Agent-ready catalogue server
Status: approved by Taylor, 3 Dec 2026, with the recommended options. Nothing built yet.
Branch: `phase2/01-data-contracts`

## Goal

Add the catalogue data and the frozen interfaces every other phase 2 spec
builds on, in one small PR that merges first. After this merges, specs 02 to
07 can be built in parallel against fixed field and tool names.

## Scope

### Catalogue data (`fixtures/northfield/catalog.json`), all fictional

1. **Dispatch rules** at `store.dispatch`:
   - `timezone: "Europe/London"`, `cutoff_local: "14:00"`, dispatch on Monday to Friday.
   - `holidays`: England and Wales bank holidays for 2026 and 2027, copied from
     [gov.uk/bank-holidays](https://www.gov.uk/bank-holidays) with the source and
     date checked in a comment in the PR. These are real dates; everything else is fictional.
   - Delivery days per shipping option keep the existing `min_days` and
     `max_days`, now defined as business days after dispatch. Documented
     simplification: only GB holidays are applied; other countries skip weekends only.
2. **Size charts** at `store.size_charts`: one chart each for women's tops,
   men's tops, footwear (UK size to foot length in mm) and sleeping bag
   lengths (person height). Measurements in cm or mm. Invented for Northfield,
   with no real-brand comparisons.
3. **Fit data** per apparel and footwear item at `item.fit`:
   `{ size_chart: "<chart id>", fit: "slim" | "regular" | "relaxed", note: "<one line>" }`.
   At least one item must have a note that changes the answer, for example the
   Scree Mid boot "runs about half a size small; most people go up".
4. **Compatibility** per item at `item.compatibility`:
   `{ provides: string[], requires: string[] }` using short tokens such as
   `gas:screw-thread`. Minimum: the Brew stove requires and the Brew canister
   provides `gas:screw-thread`. Add only links that are true of the fixture's
   own descriptions.
5. **Kit role** per item at `item.kit_role`: one of `shelter`, `sleep`,
   `cooking`, `fuel`, `light`, `hydration`, `carry`, `shell`, `insulation`,
   `footwear`, `socks`, `headwear`, `gloves`, `poles`. Used by the kit planner.
6. **Demo accounts** in a new file `fixtures/northfield/demo-accounts.json`:
   two fictional shoppers ("Alex Demo", "Sam Demo") with saved sizes and two or
   three past orders each, including the Scree Mid boot in a size that
   explains an exchange. Order dates are absolute dates in 2026. Clearly fake
   emails at `example.com`.

### Contracts (`/contracts`), changed under this spec only

- `catalog.schema.json`: the optional fields above.
- New `demo-accounts.schema.json`.
- `search_products`: new optional filters `arrive_by` (ISO date; needs
  `ship_to_country`), `compatible_with` (a product id), `kit_role`.
- `get_shipping_options`: each option gains `estimated_arrival: { earliest, latest }`
  (ISO dates) and `order_within` (ISO date-time of the next dispatch cut-off).
  New optional input `order_date` for testing only; ignored unless the server's
  fixed-clock mode is on (spec 02).
- `get_product`: output gains `fit`, `compatibility`, `kit_role`.
- New tool `recommend_size` (03): input `product_id` plus optional
  `usual_uk_size` or `measurements` (`chest_cm`, `foot_length_mm`, `height_cm`);
  output `recommended` variant SKU, `confidence` (`high` | `medium` | `low`),
  `reason` (one line citing the chart and fit note), and `needs` (the
  measurements still missing, empty when none). Read-only.
- New tool contracts, written here so 04 and 05 build against them:
  - Basket (04): `create_basket`, `add_to_basket`, `update_basket_line`,
    `get_basket`, `start_checkout`. Annotations: `get_basket` read-only; the
    others `readOnlyHint: false`, `destructiveHint: false`, except
    `update_basket_line`, which is `destructiveHint: true` because it can remove a line.
  - Account (05): `get_my_orders`, `get_my_sizes` (read-only, need sign-in),
    `request_exchange` (`readOnlyHint: false`, `destructiveHint: false`, needs sign-in).
- `error.schema.json`: add `AUTH_REQUIRED` and `BASKET_EXPIRED`.
- Update `contracts/README.md`: the "every tool is read-only" decision becomes
  "catalogue tools are read-only; basket and account tools write to demo
  state only". Record Taylor's approval date.
- TypeScript mirrors in `packages/contracts` and the contract tests.

## Out of scope

Any tool implementation (02, 04, 05), UI (06), eval prompts (07). New
products: the 20 items stay unless Taylor chooses otherwise (open question 1).

## Interfaces it provides

Field and tool names above, fixed for 02 to 07. Basket handle: an opaque
string `basket_id`, at most 2,048 characters (see 04).

## Done criteria

1. Fixture validates against the new schema; every item has `kit_role`;
   every apparel and footwear item has `fit`.
2. Contract tests pass; existing tools' current outputs still validate
   (new fields are additive).
3. Existing 48 eval prompts unaffected: `pnpm test` and a scripted pipeline
   check pass.
4. PR lists every invented value and the gov.uk check for bank holidays.

## Open questions for Taylor

Decided 3 Dec 2026: keep the 20 products.

1. Keep the 20 products (recommended: existing eval results stay comparable),
   or add 2 to 4 care and refill items (reproofer, gas refill pack) so the care
   gem can be shown? Adding items may change existing eval results.
