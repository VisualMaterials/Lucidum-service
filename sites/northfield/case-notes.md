# Northfield Outdoor: how each capability applies to outdoor kit

Fictional store. These notes describe what the demo shows, not measured results. Eval numbers come only
from `evals/reports/`.

- **Catalogue search and product detail.** Shoppers ask in their own words ("a warm layer for winter
  walks"); the assistant searches the same catalogue the store uses.
- **Stock and shipping.** Outdoor trips have a leave date, so delivery dates matter: "arrives by Friday"
  filters on real dispatch cut-offs. Compatibility (gas canister to stove thread) rides on the same tools.
- **Data quality.** The degraded feed (vague titles, no attributes, no shipping) is the eval's control
  condition. Switching it shows what an assistant does with a poor feed.
- **In-chat views.** Product lists and cards with photos, price and stock, inside the chat.
- **Guided prompts.** Plan kit for a trip, check my fit, compare with another product.
- **Size and fit guides.** Size charts, fit notes and kit lists the assistant can read.
- **Skill.** `northfield-fitting`: how to fit outdoor clothing and boots from the store's own charts.
- **Size advice.** `recommend_size` from measurements or usual UK size, using the store's fictional charts.
- **Sign-in and account.** Fictional demo shoppers: past orders, saved sizes, a simulated exchange.
- **Basket and checkout handoff.** The assistant builds a basket; the store's own checkout page shows it.
  No order, no payment.
