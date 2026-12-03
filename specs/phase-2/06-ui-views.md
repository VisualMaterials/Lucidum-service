# Phase 2, spec 06: new views

Project: Agent-ready catalogue server
Status: approved by Taylor, 3 Dec 2026, with the recommended options. Nothing built yet.
Branch: `phase2/06-views`

## Goal

Make the new capability visible in the chat: compare products side by side,
see arrival dates and a size recommendation on the card, and work with a
basket against a budget. Same MCP Apps build for Claude and ChatGPT.

## Scope

- **Product list (`ui://catalog/product-list`)**: shoppers tick 2 or 3
  products and open a compare table. The view fetches each product with
  `get_product` through the host bridge and lays out key attributes, price,
  stock, fit note and fastest arrival date. Buttons:
  - "Ask about these": sends the host a message such as "Compare nf-010 and
    nf-011 for a solo wild camp" with `ui/message` (`sendMessage` in the SDK),
    so the assistant answers in the conversation.
  - Requests full-screen display where the host supports it, and falls back to
    inline.
- **Product card (`ui://catalog/product-card`)**:
  - Shows `estimated_arrival` for the shopper's country and the next cut-off
    ("Order within 3 h 20 min for Wednesday").
  - "Find my size" calls `recommend_size`; shows the recommendation, its
    reason, or the one measurement needed.
  - "Add to basket" calls `add_to_basket` (or `create_basket` first) and then
    tells the host what happened with a context update, so the assistant knows
    the basket id.
- **New basket view (`ui://catalog/basket`)** attached to `get_basket` and the
  basket write tools:
  - Lines grouped by `kit_role`, quantities editable through
    `update_basket_line`, warnings shown inline.
  - Optional budget field: shows total against budget and, for the most
    expensive role over budget, up to two cheaper in-stock alternatives from
    `search_products` with `kit_role`. Swapping calls the basket tools. The view
    does not invent prices; it only shows tool results.
  - "Go to checkout" calls `start_checkout` and opens the link with the
    host's open-link request.
- **App tools (Claude, where available)**: register `show_compare(ids)` in
  the product-list view so the assistant can open the compare table itself.
  Feature-detect; nothing breaks without it.
- Accessibility, themes and "prices exactly as returned" rules from spec 04
  (phase 1) still apply. Data comes only from tool results.

## Out of scope

Server tool logic (02 to 05). Payment UI. Embedded websites (they need a
Verified Claude listing).

## Interfaces it depends on

Output shapes from the 01 contracts. Build against fixtures and mocked tool
results in the local preview host; switch to real tools as 02 and 04 merge.

## Done criteria

1. Preview host shows every new state: compare of 2 and 3 items, size found,
   size needs a measurement, basket under and over budget, basket with
   warnings, expired basket.
2. Tests for the bridge calls each button makes (tool name and arguments).
3. Manual run in Claude as a custom connector of compare, find my size, add to
   basket and checkout. Screenshots in the PR. ChatGPT run only if Taylor chooses (08).
4. Keyboard and screen-reader checks recorded in the PR.

## Open questions for Taylor

None.
