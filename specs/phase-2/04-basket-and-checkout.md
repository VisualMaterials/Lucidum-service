# Phase 2, spec 04: basket and checkout handoff

Project: Agent-ready catalogue server
Status: approved by Taylor, 3 Dec 2026, with the recommended options. Nothing built yet.
Branch: `phase2/04-basket`

## Goal

Let the assistant build a basket in the conversation and hand the shopper to
Northfield's own checkout, pre-filled. This is level 5 ("transactional") in
the form that works for a UK store today: no payment inside the assistant
(see the commerce section of [How far an MCP server can go](https://claude.ai/artifact/XE59uaezXCSyjGN65zSB9r)).

## Scope

- **Tools** (contracts from 01): `create_basket`, `add_to_basket`,
  `update_basket_line` (change quantity or remove), `get_basket`,
  `start_checkout`. No sign-in needed.
- **Basket handle, no database** (recommended; open question 1): `basket_id`
  is a signed, compact token holding lines (`sku`, `quantity`), ship-to
  country, currency and creation time. HMAC-SHA256 with `BASKET_SECRET` read
  from the environment. Every write returns a new `basket_id`. This follows
  MCP's current guidance that servers needing cross-call state use
  "server-minted handles passed as ordinary tool arguments"
  ([2026-07-28 changelog](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2026-07-28/changelog.mdx)).
  - Limits: 20 lines, quantity 1 to 10, handle at most 2,048 characters,
    expires after 24 hours (`BASKET_EXPIRED`).
  - Prices, stock and shipping are re-read from the catalogue on every call;
    the handle never carries prices.
- **Basket output**: lines with title, variant, unit and line price, stock
  state, subtotal, cheapest shipping option with `estimated_arrival` (from 02's
  function), total, and `warnings` (out of stock, can't ship to country,
  won't arrive by a stated `arrive_by`).
- **`start_checkout`** returns `checkout_url` on the storefront:
  `/checkout?basket=<basket_id>`, plus a one-line note that this is a demo
  and no payment is taken.
- **Storefront checkout page** (`apps/storefront/src/app/checkout`): reads the
  basket through a small read-only HTTP endpoint on the server
  (`GET /api/basket`, CORS limited to the storefront's origin), shows the
  lines, delivery dates and total, and a clearly labelled "Demo store: no
  order is placed and no payment is taken" panel. No form collects names,
  addresses or card details.
- **Confirmation**: basket write tools carry the annotations from 01 so hosts
  ask before changes where their settings say so.

## Out of scope

Payment, real orders, ACP or UCP endpoints, saved baskets for signed-in
shoppers (a later phase), cart UI inside the chat (06).

## Interfaces it depends on

Contracts and fixture from 01; `estimateArrival` from 02 (import the
function; if 02 has not merged, build against its documented signature with a
stub and note it in the PR). Provides basket `structuredContent` to the cart
view in 06.

## Done criteria

1. Tests: create, add, change, remove, expiry, tampered handle rejected,
   over-limit lines, out-of-stock add, unsupported country, price change in the
   fixture reflected on next read.
2. `/api/basket` returns 400 for a bad handle and never returns anything not
   in the basket.
3. The storefront checkout page renders a basket made in a test, with the demo
   panel; no input fields for personal or payment data.
4. Manual run in Claude as a custom connector: build a 3-item basket and open
   the checkout link. Screenshot in the PR.

## Open questions for Taylor

Decided 3 Dec 2026: signed basket handle, no database.

1. Signed basket handle with no database (recommended: nothing to host or
   clean up, fits the stateless server), or a small database on Fly so baskets
   survive longer and could later attach to accounts?
