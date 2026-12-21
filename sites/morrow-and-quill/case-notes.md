# Morrow & Quill: a rival store for the agent shopper lab

Fictional store. It exists only as a rival to Sorrel & Fig in the agent shopper lab
([specs/agent-lab/01-rival-stores-and-briefs.md](../../specs/agent-lab/01-rival-stores-and-briefs.md)). It is a
lab pack (`"lab": true`): the server doesn't serve it, and the console, switcher and showcase don't list it.
These notes describe the store's design, not measured results.

## Character

The premium shop with the fastest delivery, so that it honestly wins some briefs and loses others for clear reasons.

- **Prices.** Higher than Sorrel & Fig for similar things (silk sleep mask £38 against £28; candles £52 to £58).
- **Range.** A strong fragrance-free skincare range for sensitive skin (barrier repair cream £38, the Sensitive Skin
  Edit gift set £85). Every item states `skin_type`, `vegan`, `fragrance_free`, `gift_wrap` and `size`.
- **Gift services.** Free gift wrap with a handwritten card on everything; gift sets come boxed.
- **Delivery.** GB Next day £4.95 or Standard 1 to 2 working days £3.50; Ireland Express 2 to 3 working days;
  US Express 3 to 5 working days. Cut-off 20:00, Monday to Saturday, England and Wales bank holidays (same list
  as Sorrel & Fig). The personalised notebook (mq-017) adds 3 working days.
- **Returns.** 30 days with a free return label; personalised items can't be returned.
- **Photos.** None: every item points to one placeholder image (Taylor's choice 4, 20 Dec 2026).

Rebuild with `python3 sites/morrow-and-quill/build-catalog.py`. The catalogue is fixed across lab conditions; only
Sorrel & Fig's data changes.

## Name check (20 Dec 2026)

- **Companies House:** searched "Morrow & Quill" and "Morrow and Quill" at
  find-and-update.company-information.service.gov.uk. No company with that name; nearest results were
  "Monarch & Morrow Tech Limited", "Bark and Quill Ltd" and "Cloak and Quill Ltd".
- **Web:** a search for the exact name "Morrow & Quill" found no shop or brand of that name. Nearest: Cotton &
  Quill, a US textile brand, and William Morrow, a US publisher, neither in beauty or gifts.
- **UK IPO trade mark search: not done.** trademarks.ipo.gov.uk answered with a security check (CAPTCHA) that an
  automated session can't complete. **Open:** a person needs to search "Morrow & Quill" in classes 3 (cosmetics),
  4 (candles), 21 (homeware) and 35 (retail) at https://trademarks.ipo.gov.uk/ipo-tmtext and record the result here.
