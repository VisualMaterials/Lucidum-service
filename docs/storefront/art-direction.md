# Product photography: art direction

For spec 06 and brief §8, direction A (Survey, see [`../style.md`](../style.md)).
All product photography is AI-generated and labelled as illustrative on the
site.

## One shoot, one look

The same block opens every studio prompt. Only the product description
changes.

```text
Studio product photograph for a premium British outdoor-gear catalogue.
Seamless matte backdrop in pale cool grey-green (#E3E8E0), soft overcast north
light from the upper left, a gentle diffused contact shadow beneath the
product, no harsh highlights or reflections. 85mm lens, product centred with
generous margins, filling about 70% of the frame height. True-to-life colour,
crisp material texture, photorealistic.
No text, no logos, no labels, no brand marks, no people, no visible mannequin,
no props.
```

- **Model:** Higgsfield `gpt_image_2_6`, quality `high`, resolution `2k`.
  This was 2 credits per image when priced on 2 Dec 2026.
- **Aspect ratio:** 4:5 for every studio and detail shot, to match the site's
  product frame. 3:2 for in-use shots, which are hero banners.

## Shot list (per product)

| Shot | Framing |
| --- | --- |
| Hero | The whole product on the backdrop. Clothing is shown on an invisible "ghost" mannequin, three-quarter front view. |
| Detail | A close crop of one material or construction feature, on the same backdrop and light. |
| In-use (optional) | The product in a British upland landscape, under overcast light, with no people. |

## Colour decisions

The catalogue has no colour field for these products. The colours below
belong to the photos only. Site text never states a colour the catalogue
doesn't have, and alt text describes what the image shows.

| Product | Photographed as |
| --- | --- |
| Fellside Waterproof Jacket (`nf-001`) | Deep slate blue-green |
| Scree Mid Hiking Boot (`nf-005`) | Mid-brown nubuck leather, dark sole |
| Bothy 2 Tent (`nf-010`) | Muted moss-green flysheet |

## Test batch (Taylor approved a 3-product test, 2 Dec 2026)

Seven images, about 14 credits:

1. `nf-001` hero, 2. `nf-001` detail
3. `nf-005` hero, 4. `nf-005` detail
5. `nf-010` hero, 6. `nf-010` detail
7. `nf-010` in-use

Each image is checked against the catalogue before use: product type,
features named in the description, no text or logos, and consistent backdrop
and light. The results and the decision on the full run are recorded here.

## Test batch results (2 Dec 2026)

Cost **14 credits** (balance 44.5 → 30.5). All 7 completed at 1792×2240
(4:5) or 2048×1360 (3:2). Originals are kept on Higgsfield and downloaded
and optimised to WebP in the storefront build PR. They aren't committed as
4–7 MB PNGs.

| # | Shot | Higgsfield job | Check |
| --- | --- | --- | --- |
| 1 | `nf-001` hero | `2f6b55d9-9881-433f-b3c9-cc980363dad3` | Pass. The ghost mannequin works, and the hood and front zip are clear. Pit zips aren't obvious in this view. |
| 2 | `nf-001` detail | `64d42e95-383a-4b72-a7c5-6f9c9945f832` | Pass. Water beading, storm flap and hood toggle. |
| 3 | `nf-005` hero | `d2e98f31-726b-4965-a625-beb58e62b0dd` | Pass. Nubuck, metal hooks and a deep-lugged sole. |
| 4 | `nf-005` detail | `ca8ae401-c65e-40f2-a9ec-c78c93d36c7a` | Pass. A tight crop on the lugs and nubuck. |
| 5 | `nf-010` hero | `04f4bc85-391f-4cea-96a1-31552c889c50` | Pass. Freestanding, crossing poles, guy lines. |
| 6 | `nf-010` detail | `c459293c-ca3e-4a70-9d19-3225f32ff872` | Pass. Tensioner, pole clip and taped seam. |
| 7 | `nf-010` in-use | `90d3368b-7750-487a-a792-76f0696fc8e8` | Pass, with one note: the tent's shape differs slightly from shot 5. |

All shots are consistent: the same backdrop and the same light, with no text,
logos or people.

**Change for the full run:** in-use and detail shots pass the product's hero
image as a reference (`medias`, role `image_references`), so the product
matches across its shots.

**Full-run estimate:** 17 products × (hero + detail) = 34 images, plus about
4 in-use shots for the category heroes, gives 38 images × 2 credits ≈
**76 credits**. The current balance (30.5) doesn't cover it. Waiting on
Taylor's budget decision.
