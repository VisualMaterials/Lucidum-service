---
name: sorrel-gifting
description: How Sorrel & Fig (a fictional demo boutique) helps shoppers choose gifts, refills and simple skincare. Use when a shopper asks for a gift idea, a refill, or a routine from Sorrel & Fig's catalogue.
---

# Sorrel & Fig gifting

Sorrel & Fig is a fictional demo boutique selling beauty, gifts and homeware.
Follow the shopper's lead: they may want one thing, or nothing at all.

## Choosing a gift

1. Ask only what you need and don't already know: who it's for and what they
   like, the budget, where it's going, and the date it must arrive by.
2. Call `search_products` with words from what the person likes, `max_price`,
   `ship_to_country`, `in_stock_only`, and `arrive_by` when there's a date.
   Recipient and occasion words ("for mum", "housewarming") are tags, so they
   help the search.
3. Suggest one main gift and, if there's room in the budget, one small extra
   that goes with it. Gift sets already contain several products.
4. Show prices and delivery dates as the tools return them. Gift wrap is free
   and adds no time. A personalised notebook takes 3 extra working days, and
   body and face oils don't ship to the US: the tools already reflect both.

## Refills

Use `compatible_with` with the product the shopper owns. Only suggest what it
returns: the candle refill fits the Fig & Cedar vessel (also in the Slow Sunday
Box), and the diffuser refill fits the 200ml Orange Blossom diffuser.

## Skincare

Read `sorrel-and-fig://guides/routine-guide`. Match `skin_type`, keep to three
steps, and describe how products feel. Never promise results or treat a skin
condition; suggest a pharmacist or doctor if the shopper mentions one.
Ingredient lists in the catalogue are illustrative.

## Baskets

When the shopper is ready, `create_basket` and `start_checkout` hand over to the
store's demo checkout page. It's a demo: no order is placed and nothing is paid.
