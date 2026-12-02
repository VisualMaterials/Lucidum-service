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
| Hero | The whole product, three-quarter front view. Clothing is shown on an invisible "ghost" mannequin. |
| Second angle | A clearly different full view: the back for clothing and bags, a pure side profile for footwear and tents. |
| Detail | A close crop of one material or construction feature. |
| In-use (optional) | The product in a British upland landscape, under overcast light, at true scale, with no people. |

## Proportion rules (added 2 Dec 2026, after Taylor spotted a malformed boot toe)

1. **Generate loose, then crop to a standard by script.** Prompts ask for the
   product to fill only the central 55–60% of the frame. The framing script
   (ported to the storefront build) crops every hero and second angle so the
   product fills **76% of the frame height or 74% of the width, whichever it
   reaches first**, centred, with its centre at 52% of the height. It only
   crops and scales the whole image evenly, so it can't distort a product. If
   a shot is too tight to reach the standard, the script refuses it and the
   shot is regenerated. It never invents backdrop.
2. **Real proportions in every prompt.** Typical real-world dimensions for
   the product type guide the generator only (for example, a 2-person tent is
   about 1 m high on a 2.1 × 1.3 m floor, and a mid boot is about 30 cm long
   and 17 cm tall). They aren't catalogue data and never appear on the site.
3. **Every non-hero shot uses the hero as its reference** (`medias`, role
   `image_references`), with "exactly the same product as in the reference
   image". This covers the second angle, detail and in-use shots. A shot made
   without that reference is rejected.
4. **Anatomy check for every shot, close-ups included.** A shot is rejected
   if it fails any item for its type:
   - **Footwear:** the lacing starts about a third of the boot's length back
     from the toe tip, with a plain vamp over the toes. The toe is low and
     gently tapered, not bulbous. The toe rand is a narrow band. The lugs are
     moderate, about 5 mm. The collar sits just above the ankle. Height to
     length is about 0.5–0.65 in side profile.
   - **Clothing:** sleeves end at the wrist, the hem length matches the
     description (hip-length and so on), the shoulders are in proportion, and
     the hood size suits its stated use. Front and back views keep the same
     height-to-width ratio (within 5%).
   - **Tents:** clearly longer and wider than tall, with the pole layout and
     door matching the hero, and guy lines inside the frame.
   - **All:** the same colour, materials and features as the hero. No text,
     logos or people.
5. **Side-by-side review.** Each product's shots are reviewed together on one
   sheet before use, by the build session and by Taylor.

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

### Re-shoot under the proportion rules (2 Dec 2026)

The first heroes didn't hold a consistent framing: the jacket filled 93% of
the height, the boot 90% of the width and the tent 98% of the width. The
first boot detail (#4) had malformed anatomy, which Taylor caught: lacing
almost at the toe tip, a bulbous toe, and an oversized rand and lugs. It had
been made without the hero as a reference.

Current set, all passing rules 1–5:

| Product | Hero | Second angle | Detail | In-use |
| --- | --- | --- | --- | --- |
| `nf-001` Fellside | `e022a72b-1adf-4681-a7b0-ef010fe618f7` | back, `8bd60e33-9b99-41d1-b63e-d711a3f47b47` | `64d42e95-383a-4b72-a7c5-6f9c9945f832` (made before rule 3; it passes the anatomy check, but regenerate it from the hero in the full run) | n/a |
| `nf-005` Scree Mid | `86e1be00-0517-4f33-b15e-39a40b2600b9` | side, `edb53e65-3347-44a9-89d0-d68e08f056ea` | `5bf5fc41-f08e-40b2-8642-0be602392db4` | n/a |
| `nf-010` Bothy 2 | `d71a4bee-b1b4-48f5-956c-f2e4e4bc1448` | side, `b4de6ea7-9c7d-466a-abef-567898a71bf2` | `c459293c-ca3e-4a70-9d19-3225f32ff872` (made before rule 3; regenerate it in the full run) | `19635c0d-1f60-40db-bfea-9cdcb4b6da21` |

The images superseded and not to be used are #1, #3, #4, #5 and #7 from the
first batch, and `c89e1aa4-ca88-477a-99bf-33163a031cb3` (a "side profile"
that came back as three-quarter).

Measured after framing: the heroes and second angles all fill 76% of the
height (jacket) or 74% of the width (boot, tent), centred at 0.50, 0.52. The
jacket's front and back height-to-width ratios are 1.70 and 1.73. The boot's
side profile is about 0.61 height to length.

**Spend so far:** 34 credits (14 for the first batch, then 20 for the
re-shoots, second angles and retries).

**Full-run estimate under these rules:** 17 products × (hero + second angle +
detail) = 51 images, plus 2 regenerated details and about 4 in-use shots,
gives 57 images × 2 credits ≈ **114 credits**, plus about 10–15% for
anatomy retries. Waiting on Taylor's budget decision.
