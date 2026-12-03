# Storefront design decisions

A running record of design decisions for spec 06. The direction comes from
[`../design-brief.md`](../design-brief.md); where the two disagree, spec 06 and
`CLAUDE.md` win.

## Blind-spot pass (brief §1, step 1). Answers from Taylor, 2 Dec 2026

| Question | Decision |
| --- | --- |
| Who is it for? | **Prospects, store first.** The home page is a convincing premium shop. The assistant appears through the demo notice and a quiet "Ask your assistant" link in the header. |
| Brand world | **British uplands:** fells, slate, bracken and weather. This matches the product names (Fellside, Scree, Bothy, Wainwright, Cairn). |
| People in photos | **Product only.** Studio shots, plus in-use shots of gear in landscapes with no faces. |
| Stock display | **Real-store style:** "In stock", "Only N left" (at 3 or fewer) and "Out of stock", per size. Exact counts stay with the assistant. |

Decided without asking, from the brief and the catalogue:

- One aspect ratio and one backdrop for all product photography. The gallery
  has a detail shot of the materials.
- Sizes that are out of stock stay visible and are marked; they aren't hidden.
  No size charts, because the catalogue has none, and invented data is banned.
- Price, stock, delivery time and cost for the visitor's country, and the
  returns policy, all sit next to where the buy button would be.
- Search has designed empty and no-result states.
- Mobile first: no information that only appears on hover, and controls within
  thumb reach.

## Skills used

Anthropic's `frontend-design`, read in full on 2 Dec 2026. Emil Kowalski's
animation skills and Impeccable's critique rules are held for the motion pass
and the critique pass. All of them are build-time guidance only, and nothing
from them runs on the site (spec 06).

## Directions (brief §1, step 4)

[`directions.html`](directions.html) shows four directions: A. Survey,
B. Bothy, C. Weather, D. Kit list. Each uses real catalogue data and drawn
product stand-ins.

**Taylor chose A, Survey (2 Dec 2026).** The design system is
[`../style.md`](../style.md), and the photography follows
[`art-direction.md`](art-direction.md).
