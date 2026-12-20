# Thimble & Pine: a rival store for the agent shopper lab

Fictional store. It exists only as a rival to Sorrel & Fig in the agent shopper lab
([specs/agent-lab/01-rival-stores-and-briefs.md](../../specs/agent-lab/01-rival-stores-and-briefs.md)). It is a
lab pack (`"lab": true`): the server doesn't serve it, and the console, switcher and showcase don't list it.
These notes describe the store's design, not measured results.

## Character

The cheaper everyday shop, so that it honestly wins some briefs and loses others for clear reasons.

- **Prices.** Lower than Sorrel & Fig for similar things (rosehip face oil £19 against £34; a candle from £12).
- **Range.** Good fragrance-free and vegan skincare and bath (oat milk face cream £14, unscented hand cream £8,
  fragrance-free skincare trio £28). Every item states `skin_type`, `vegan`, `fragrance_free`, `gift_wrap` and `size`.
- **Gift services.** Wrap is paid (£3.50) on candles and gift sets and not offered on anything else.
- **Delivery.** GB Standard only, 3 to 5 working days, £2.95; Ireland 5 to 8 working days. No next day, no US.
  Cut-off 12:00, Monday to Friday, England and Wales bank holidays (same list as Sorrel & Fig).
- **Stock.** The glass bud vase (tp-015) is out of stock, so it never satisfies a brief.
- **Returns.** 14 days, return postage paid by the customer.
- **Photos.** None: every item points to one placeholder image (Taylor's choice 4, 20 Dec 2026).

Rebuild with `python3 sites/thimble-and-pine/build-catalog.py`. The catalogue is fixed across lab conditions; only
Sorrel & Fig's data changes.

## Name check (20 Dec 2026)

- **Companies House:** searched "Thimble & Pine" and "Thimble and Pine" at
  find-and-update.company-information.service.gov.uk. No company with that name; nearest results were
  "Thimbles & Threads Ltd", "Thread & Thimble Ltd" and "Thimble and Trinket Ltd".
- **Web:** a search for the exact name "Thimble & Pine" found no shop or brand of that name.
- **UK IPO trade mark search: not done.** trademarks.ipo.gov.uk answered with a security check (CAPTCHA) that an
  automated session can't complete. **Open:** a person needs to search "Thimble & Pine" in classes 3 (cosmetics),
  4 (candles), 21 (homeware) and 35 (retail) at https://trademarks.ipo.gov.uk/ipo-tmtext and record the result here.
