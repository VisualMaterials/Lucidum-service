# Image list and prompts: Northfield storefront finish

For [`README.md`](README.md) §7. Draft, 7 Dec 2026. Taylor generates these in ChatGPT or Gemini; the build
session (S6) frames, checks and optimises them. Nothing here is real product photography: every image is
labelled illustrative on the site.

## How to run them

1. **Keep one chat per product.** Start each with the shoot block (A or B), then the product line.
2. **Upload a reference image every time.** For the first product of a session, upload the existing
   Fellside hero (`apps/storefront/public/photos/nf-001/hero-1600.webp`) and say "match the backdrop,
   light and framing of this reference, but photograph the product described below". For every shot after
   a product's hero, upload **that product's hero** and say "exactly the same product as in the reference
   image" (rule 3 in `docs/storefront/art-direction.md`).
3. **Aspect ratio.** Ask for **4:5 portrait** for studio, detail and on-body shots, **3:2 landscape**
   for editorial unless stated. Google lists 4:5 among Gemini 2.5 Flash Image's supported ratios
   ([Google Developers Blog](https://developers.googleblog.com/en/gemini-2-5-flash-image-now-ready-for-production-with-new-aspect-ratios/)).
   Whether the Gemini app and ChatGPT honour a requested ratio is **unverified**: if one returns
   2:3 or square, that's fine, because the framing script crops to 4:5 and refuses anything too tight.
4. **Generate loose.** Every studio prompt asks for the product to fill only the middle 55–60% of the
   frame. Don't crop by hand.
5. **Reject on sight:** any text, logo or label; wrong colour; extra or missing features; anatomy errors
   (see the checks in `art-direction.md`); people in a product shot.
6. **Save as** `nf-0XX-hero.png`, `nf-0XX-angle.png`, `nf-0XX-detail.png`, `nf-0XX-onbody.png`,
   `E01.png` … in `/Users/taylorgrant/dev/Lucidum service/new-photos/` (or tell the build session where).
   Full-size PNGs; the build makes the WebP sets.

Colours below are for the **photos only**. The catalogue has no colour field except where a variant
is a colour (Cairn 28L, Gill bottle, Tarn beanie); site text never states a colour the catalogue
doesn't have.

---

## A. Studio shoot block (paste first, unchanged)

```text
Studio product photograph for a premium British outdoor-gear catalogue.
Seamless matte backdrop in pale cool grey-green (#E3E8E0), soft overcast north
light from the upper left, a gentle diffused contact shadow beneath the
product, no harsh highlights or reflections. 85mm lens, product centred with
generous margins, filling only the central 55-60% of the frame. True-to-life
colour, crisp material texture, photorealistic. Portrait 4:5.
No text, no logos, no labels, no brand marks, no people, no visible mannequin,
no props.
```

Shot lines (add after the product line):
- **Hero:** "Whole product, three-quarter front view." Clothing: "shown on an invisible ghost mannequin."
- **Second angle:** "Exactly the same product as in the reference image, [the angle given below]."
- **Detail:** "Exactly the same product as in the reference image. Tight close-up of [the feature
  below], filling the frame, shallow depth of field."

## B. On-body shoot block (approved by Taylor, 7 Dec 2026)

```text
Full-length studio fashion photograph for a premium British outdoor-gear
catalogue lookbook. The same seamless matte backdrop in pale cool grey-green
(#E3E8E0) as the reference image, curving into the floor, soft overcast north
light from the upper left, a soft shadow at the feet. 70mm lens at chest
height, the whole figure in frame with space above the head and below the
feet, figure filling about 75% of the frame height. Relaxed, natural standing
pose, looking slightly off camera, no smile for the camera. A fictional adult
model, not resembling any real or famous person. Photorealistic, true-to-life
colour, natural skin texture. Portrait 4:5.
No text, no logos, no labels, no brand marks, no props.
```

Upload the product's studio hero as the reference and add: "They are wearing exactly the jacket in
the reference image" (or carrying, for packs). Vary age, build and ethnicity across the eight; keep the
styling plain: dark or neutral trousers, simple base layers, the brand's own boots where possible.

---

## 1. Product studio set (53 images)

Real-world dimensions are for the generator only; they never appear on the site.

| ID | Product (catalogue) | Product line for the prompt (photo colour) | Second angle | Detail |
| --- | --- | --- | --- | --- |
| nf-001 | Fellside Waterproof Jacket | *(hero and back exist)* | *(exists)* | Regenerate from the hero: water beading on the 3-layer shell beside the pit zip |
| nf-002 | Fellside Waterproof Jacket (Men's) | "A men's packable 3-layer waterproof hill jacket in deep slate blue-green, hip length, helmet-compatible hood with a stiffened peak, full-length front zip under a storm flap, pit zips under the arms, two high chest-level hand pockets, adjustable cuffs. Broader shoulders and a straighter cut than a women's jacket." | Back view | The hood adjuster and peak |
| nf-003 | Drover Insulated Parka | "A long insulated down parka in deep olive, mid-thigh length, quilted in horizontal baffles, an insulated hood with no fur trim, a two-way front zip under a snap placket, two large lower patch pockets with flaps." About 90 cm long. | Back view | The quilting and down loft at the hem |
| nf-004 | Ridgeway Softshell | "A slim, stretchy softshell jacket in charcoal grey, hip length, a high collar without a hood, a full front zip, one chest zip pocket, matte brushed fabric (not shiny, not waterproof-looking)." | Back view | The stretch weave at the shoulder |
| nf-005 | Scree Mid Hiking Boot | *(exists)* | *(exists)* | *(exists)* |
| nf-006 | Beck Trail Running Shoe | "A low-cut trail running shoe in dark grey engineered mesh with muted burnt-orange accents, a slightly raised heel (6 mm drop), a deep aggressive lugged outsole for mud, a thin padded collar, flat laces." About 29 cm long, 11 cm tall. | Pure side profile | The deep lugs on the sole, seen from below at an angle |
| nf-007 | Moss Merino Hiking Socks (2-pack) | "Two pairs of crew-height merino hiking socks laid flat side by side, one heather grey, one moss green, cushioned sole zone visible as a denser knit, ribbed cuffs." | The pair folded and stacked | The cushioned terry knit inside the heel, turned out |
| nf-008 | Cairn 28L Daypack | "A 28-litre hiking daypack in forest green, front three-quarter view, a zipped top pocket, side stretch bottle pockets, compression straps, padded shoulder straps and a thin hip belt." About 50 cm tall. | **Black colourway**, same pack, same view (the catalogue has Forest green and Black) | The ventilated mesh back panel and the rain-cover pocket at the base |
| nf-009 | Cairn 45L Trekking Pack | "A 45-litre trekking backpack in slate grey, a floating top lid, side compression straps, a front stretch pocket, a padded hip belt with pockets, an adjustable back system." About 70 cm tall. | Back view showing the harness | The back-length adjustment ladder |
| nf-010 | Bothy 2 Tent | *(exists)* | *(exists)* | Regenerate from the hero: tensioner, pole clip and taped seam |
| nf-011 | Bothy 3 Tent | "A freestanding three-person dome tent in muted moss green, the same design family as the reference Bothy 2 but longer and roomier, two crossing poles, a door and porch on each side, guy lines pegged out within the frame." About 1.1 m high on a 2.2 × 1.8 m floor. | Side profile showing both porches | The porch door rolled back and toggled |
| nf-012 | Hearth -5 Sleeping Bag | "A three-season mummy-shaped down sleeping bag in deep rust red with a charcoal lining, laid flat, horizontal baffles with high loft, a shaped hood at the top, a full-length side zip with a draught tube." About 2.1 m long. | Rolled into its stuff sack beside it, sack in charcoal | The baffles and loft at the shoulder, with the zip |
| nf-013 | Hearth Synthetic Sleeping Bag | "An affordable synthetic mummy sleeping bag in mid blue with a grey lining, laid flat, simple stitched-through quilting, a hood, a side zip." | Compressed in a simple stuff sack | The stitched quilting and the zip pull |
| nf-014 | Gill 1L Insulated Bottle | "A 1-litre double-walled stainless steel insulated bottle in brushed steel, a screw cap with a carry loop, plain cylindrical body." About 28 cm tall. | **Forest green colourway** (catalogue variant), same view | The cap thread and the loop |
| nf-015 | Lantern 400 Headtorch | "A compact rechargeable headtorch, matte dark grey housing, a tilting lamp head, a grey elastic headband laid in a loose loop." About 6 cm wide. | Rear view showing the USB-C port cover | The lamp lit with a soft red night-mode glow |
| nf-016 | Brew Compact Gas Stove | "A tiny screw-on backpacking gas stove, burner head with three folding pot supports opened out, a wire valve control, brushed steel and anodised dark grey, shown alone (no canister)." About 8 cm tall. | Folded, pot supports closed | The burner head |
| nf-017 | Brew Gas Canister 230g | "A small screw-thread backpacking gas canister, plain matte slate grey with NO printed text, labels, warnings or graphics of any kind, a silver valve on top." About 9 cm tall, 11 cm wide. | From above showing the valve | The threaded valve |
| nf-018 | Tarn Fleece Beanie | "A soft fleece beanie in heather grey, a fold-up cuff, laid as if worn on an invisible head." | **Orange colourway** (catalogue variant), same view | The fleece pile at the cuff |
| nf-019 | Grip Touchscreen Gloves | "A pair of thin merino-blend liner gloves in dark charcoal, one palm up one palm down, slightly darker conductive patches on the thumb and index fingertips." | Palms up | The touchscreen fingertip |
| nf-020 | Wainwright Walking Poles (pair) | "A pair of adjustable aluminium trekking poles in matte silver-grey, black foam grips with wrist straps, black flick locks, carbide tips with small baskets, laid diagonally in parallel." About 135 cm extended. | Collapsed to 62 cm, side by side | A flick lock |

Count: 17 unshot products × 3 = 51, plus 2 regenerated details (nf-001, nf-010) = **53 images**. The three
colourway shots (Cairn 28L black, Gill forest green, Tarn orange) are those products' second angles, so
they're inside the 51. Add about 15% for retries.

## 2. On-body set (8 images, approved 7 Dec 2026)

| ID | Product worn | Line after block B |
| --- | --- | --- |
| OB1 | nf-001 Fellside (women's) | "A woman in her 30s wearing exactly the jacket in the reference, hood down, zipped." |
| OB2 | nf-002 Fellside (men's) | "A man in his 40s wearing exactly the jacket in the reference, hood up." |
| OB3 | nf-003 Drover Parka | "A person in their 60s wearing exactly the parka in the reference, hands in pockets." |
| OB4 | nf-004 Ridgeway Softshell | "A lean runner in their 20s wearing exactly the softshell in the reference over a base layer, mid-stride stance." |
| OB5 | nf-008 Cairn 28L | "A person in their 30s seen from behind at three-quarter, carrying exactly the pack in the reference." |
| OB6 | nf-009 Cairn 45L | "A person in their 50s, side view, carrying exactly the pack in the reference, hip belt fastened." |
| OB7 | nf-005 Scree Mid | "Close full-length crop from the knee down of a walker wearing exactly the boots in the reference, mid-step." |
| OB8 | nf-018 + nf-019 | "Head-and-shoulders portrait of a person in their 20s wearing exactly the beanie and gloves in the references, hands raised to the collar." (upload both heroes) |

## 3. Editorial set (12 images)

Shared block for editorial landscapes (paste before each):

```text
Cinematic editorial photograph for a premium British outdoor brand. Northern
English and Scottish uplands, real places in character (fells, crags, dry
stone walls, bothies), overcast soft light, low cloud, damp air, muted greens,
slate greys and peat browns with one restrained accent colour from the
product. Shot on a 35mm lens, natural colour grade, fine grain, deep but
readable shadows. Leave calm negative space where stated for a caption.
No text, no logos, no signage, no recognisable real people. Photorealistic.
```

| ID | Use | Ratio | Prompt line | Reference to upload |
| --- | --- | --- | --- | --- |
| E01 | Category tile + menu card: Jackets | 4:5 | "A waterproof jacket hanging from a weathered wooden peg on the stone wall inside a bothy, rain-streaked window light. Negative space lower left." | nf-001 hero |
| E02 | Footwear | 4:5 | "A pair of mid hiking boots drying on a slate step outside a stone cottage, mud on the soles, wet flagstones. Negative space lower left." | nf-005 hero |
| E03 | Packs | 4:5 | "A forest-green daypack resting on a dry stone wall, a fell rising behind in cloud. Negative space lower left." | nf-008 hero |
| E04 | Camping | 4:5 | "A moss-green dome tent pitched in the lee of a dry stone wall at dusk, a warm glow inside. Negative space lower left." | nf-011 hero |
| E05 | Accessories | 4:5 | "A steel insulated bottle, a grey beanie and a headtorch on a bothy table beside a folded paper map with no readable text." | nf-014, nf-018, nf-015 heroes |
| E06 | Two-up: flat-lay | 1:1 | "Overhead flat-lay on a slate floor: hiking boots, trail shoes, merino socks, gloves, beanie, poles, arranged in a tidy grid with even spacing, soft top light." | nf-005, nf-006, nf-007, nf-019, nf-018, nf-020 |
| E07 | Two-up: packs | 4:5 | "A trekking pack leaning against a cairn on a ridge, wind moving the grass, low cloud." | nf-009 hero |
| E08 | Field note: packing for a wet weekend | 3:2 | "Overhead view of a kit spread on a wooden bothy floor ready to pack: tent, sleeping bag, stove, gas canister, headtorch, bottle, jacket, socks. Organised, not cluttered." | the relevant heroes |
| E09 | Field note: how the store talks to assistants | 3:2 | "A phone lying face-down on a wet slate table beside a paper map and a compass with no readable markings, rain on the window behind." | none |
| E10 | Full-bleed band | 16:9 (also a 4:5 crop) | "Hill fog rolling over a fell edge, a single path climbing into cloud. Wide negative space in the upper left two-thirds." | none |
| E11 | 404 | 16:9 | "A lone wooden stile in a dry stone wall, fading into thick fog. Negative space in the centre." | none |
| E12 | Journal | 3:2 | "A three-person tent lit from inside with a soft red headtorch glow, pitched on a col under a clearing night sky." | nf-011, nf-015 heroes |

## 4. Optional video (later, not in the first build)

- **V1, fog band (8 s loop):** animate E10: "slow drifting hill fog, grass moving gently, locked-off camera".
- **V2, rain on shell (6 s loop):** animate the nf-001 detail: "water beads rolling down the fabric, locked-off macro".

Generated in a video model of Taylor's choice; encoded by the build to H.264 and AV1 with a poster frame.
