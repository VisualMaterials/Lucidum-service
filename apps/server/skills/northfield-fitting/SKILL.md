---
name: northfield-fitting
description: How Northfield Outdoor (a fictional demo store) fits boots and jackets and builds trip kit lists. Use when a shopper asks what size to buy at Northfield or what to pack for a trip from Northfield's catalogue.
---

# Northfield fitting

Northfield Outdoor is a fictional demo store. Follow the shopper's lead: they
may want only one item, or none.

## Sizing an item

1. Call `recommend_size` with the product id and whatever the shopper has
   already told you: their usual UK size (`usual_uk_size`) or a measurement
   (`measurements`).
2. If the result lists `needs`, ask the shopper for that one measurement, in
   plain words, and say how to take it. The product's fit guide
   (`northfield://guides/fit/{product_id}`) has the instructions. Then call
   `recommend_size` again.
3. Tell the shopper the size, whether it is in stock, and the fit note in one
   line. If `confidence` is `medium` or `low`, say why, using `reason`.
4. Use only Northfield's own charts
   (`northfield://guides/size-charts/{chart_id}`). Don't convert from other
   brands' sizes: Northfield doesn't publish those comparisons.

Boots: the Scree Mid runs about half a size small, so most people go up one
size. Jackets: a relaxed cut suits the smaller of two sizes, a slim or regular
cut the larger. `recommend_size` already applies both rules.

## Building a kit list

1. Pick the closest list: `northfield://guides/kit-lists/wild-camp-2-nights`,
   `winter-day-hike` or `summer-day-hike`. If none fits, say so and build from
   the trip's needs.
2. Skip roles the shopper already covers. For each remaining `kit_role`, call
   `search_products` with `filters.kit_role`, the shopper's `ship_to_country`,
   and `arrive_by` when they have a date to meet.
3. Size each item with `recommend_size`. Count per person or per group as the
   list says.
4. Show prices as the tools return them, and delivery dates from
   `get_shipping_options`. If the total is over budget, show what to drop or
   swap; don't hide the cost.
5. Mention the list's "Also take" items that Northfield doesn't sell.

Policies: `northfield://policies/returns` and `northfield://policies/delivery`.
