# Sorrel & Fig: how each capability applies to a beauty and gifts boutique

Fictional store. These notes describe what the demo shows, not measured results. Spec:
[specs/sites/sorrel-and-fig.md](../../specs/sites/sorrel-and-fig.md).

- **Catalogue search and product detail.** Shoppers ask about a person, not a product ("my sister loves
  baths, under £30"). Recipient and occasion are tags; skin type, scent and size are attributes.
- **Stock and shipping.** The gift story is a date: "arrives by Saturday" uses the same dispatch cut-offs as
  Northfield, and the personalised notebook takes 3 extra working days, so it drops out near the deadline.
  Body and face oils don't ship to the US. Refills use compatibility tokens: the Fig & Cedar refill requires
  `candle:vessel-classic`, which the candle and the Slow Sunday Box provide.
- **Data quality.** The degraded feed loses scent, skin type, shipping and compatibility: the assistant can't
  tell a refill from a candle or promise a date.
- **In-chat views.** Product list and card with photos; compare for "which gift box?".
- **Guided prompts.** `find_a_gift` (who, budget, country, arrive-by), `build_a_routine` (skin type, what you
  already use; no skin claims) and `refill_what_i_have` (only what the compatibility filter returns), served
  from the pack's `prompts.json`.
- **Guides.** A gift guide by recipient and budget, a simple routine guide, candle and diffuser care, and
  delivery, gift wrap and returns.
- **Skill.** `sorrel-gifting`: ask who it's for and by when, suggest one gift and one small extra, mention free
  wrap once, never make skin claims.
- **Size advice.** Not for this vertical: no size charts or fit data.
- **Sign-in and account.** Off: served at the root URL only for now. Planned: saved recipients and birthdays.
- **Basket and checkout handoff.** One basket for gifts for several people. No order, no payment.
- **Proactive (planned).** "Remind me a week before Mum's birthday."
