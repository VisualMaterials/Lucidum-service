# Site 2: a curated women's boutique (beauty, gifts, home)

Project: Agent-ready catalogue server, demo console ([specs/demo-console](../demo-console/README.md))
Status: **approved by Taylor, 13 Dec 2026, with every recommendation in section 11 and a brighter pastel palette
(section 3.3, changed at his request).** Committed to the repo as `specs/sites/sorrel-and-fig.md`.
Working brand name: **Sorrel & Fig** (fictional, not yet checked; see section 3.1 and decision 1).

---

## 1. What this is

A second example site for the demo console: a small, warm, curated boutique selling beauty, gifts and
homeware to women in the UK and Ireland. It must look like a real independent shop that a prospect would
be proud to own, and it runs on the same engine as Northfield, created as a site pack, so the console can
show "the same capability in a different vertical". The beauty-and-gifting angle matches the current
outreach to Manchester and London beauty brands (console README section 8).

Where Northfield's story is "kit that arrives before you leave", this site's story is **"the right gift,
wrapped, arriving in time"**: gift finding by recipient and budget, gift-by-a-date, refills that fit what
you already own, and a routine built from a few products.

## 2. Ground rules

- **Fictional and labelled so**, like Northfield: the store name carries `fictional: true`, the footer
  and About page say it is an invented shop, prices are illustrative, no real brands appear anywhere.
- **The reference is mood only.** mollymahon.com was read once on 13 Dec 2026 for mood. What we take: warmth,
  a joyful editorial feel, image-led category tiles, a "how it's made" story block. What we do not take:
  its name, copy, logo, block-print patterns, fabric and wallpaper ranges, colours, layouts or photos. Its
  products (fabric, wallpaper, cushions) are a different range from ours. Its palette and typefaces were not
  visible in the fetch, so nothing here is derived from them.
- **No claims that need evidence.** No medical or clinical skincare claims ("treats", "clinically proven",
  "anti-ageing results"), no invented reviews, star ratings, "bestseller" counts, press quotes or customer
  numbers. Ingredient lists are short and plausible, labelled illustrative.
- **Nothing pushed, deployed, published or paid for** without Taylor's explicit go-ahead. Image generation
  runs under Taylor's own ChatGPT and Gemini sign-ins, a batch at a time, each batch shown before use
  (the Northfield process).

## 3. Brand

### 3.1 Name

| Candidate | Feel | Check so far |
| --- | --- | --- |
| **Sorrel & Fig** (recommended) | Warm, botanical, a little grown-up | One web search, 13 Dec: no shop of that name found. A Salisbury gift shop called "Fig & Fox" exists, so the "Fig" pairing is close-ish. |
| Mabel Avenue | Friendly, high-street boutique | One web search: no match found |
| Plum & Pennant | Playful, gift-led | One web search: no match found |

**Unverified:** none of these has been checked against the Companies House register or the UK IPO trade mark
register. The first build session does both searches and records the result before the name is used.

### 3.2 Positioning and voice

- **Who shops here:** women buying for themselves or for someone they love: a mum, a sister, a friend's
  birthday, a host gift, a small treat after a long week.
- **Promise:** a small range, chosen slowly; everything giftable; wrapping included; clear "order by" dates.
- **Voice:** warm, specific, unhurried, lightly witty. Short sentences. Talks about how a thing feels to use,
  not what it "achieves". British spelling.
- **Sample lines (original, to be refined in the build):** "Small luxuries, chosen slowly."
  "Gifts that arrive in time, already wrapped." "Order by 2pm Thursday for Saturday."
  "Refills that fit what you already own."

### 3.3 Look

- **Palette:** bright, happy pastels (pinks, greens and reds with a butter-yellow lift), in the spirit of a
  colourful British lifestyle shop. Taylor named Oliver Bonas as the colour mood on 13 Dec 2026: mood only, none
  of its colours, patterns, logo or layouts are sampled or copied. Colours are mixed boldly on tiles and bands,
  while text stays on light grounds. Contrast is checked with axe in the build; tokens marked "large only" fall
  under AA for body text and are used for headlines of 24px or more, graphics and backgrounds only.

  | Token | Name | Hex | Use |
  | --- | --- | --- | --- |
  | `paper` | Shell | `#FBF3EF` | Page background (a warm pink-white) |
  | `ink` | Pine | `#1E3B32` | Text (deep green, not black) |
  | `accent` | Cherry | `#A8243A` | Buttons (white text), links, price |
  | `poppy` | Poppy | `#D9453B` | "Order by" band, sale-free highlights (large only) |
  | `peony` | Peony | `#F4B6C2` | Gift edits, Beauty door, panels |
  | `rosehip` | Rosehip | `#E8798F` | Illustrations, tags, hover states (large only) |
  | `pistachio` | Pistachio | `#C9DDB4` | Home door, filters, panels |
  | `fern` | Fern | `#5E8C61` | Leaf mark, icons, Home headings (large only) |
  | `butter` | Butter | `#F6E3A1` | Gifts door, "new in" chips |

- **Type:** Fraunces (soft, high-contrast display serif, used large and sparingly) with Figtree for text.
  Both are on Google Fonts under the SIL Open Font Licence and would be self-hosted, as Northfield's fonts are.
- **Wordmark:** set in Fraunces italic in Cherry, with a small hand-drawn fig leaf in Fern; no pattern system. Drawn as SVG in
  the build.
- **Layout ideas:** a tall split hero (still life left, headline right); three "doors" (Beauty, Gifts, Home)
  as colour-blocked tiles (Peony, Butter, Pistachio); a live "order by" band; gift edits as soft cards (For Mum, For a friend,
  Under £30, Self-care); a two-up editorial "rituals" block; generous white space, rounded 4px corners,
  no carousels that auto-play.
- **Motion:** gentle fades and image reveals only, respecting `prefers-reduced-motion`. No 3D hero
  (that stays Northfield's).

## 4. Pages and surfaces

| Page | What it shows | Capability it can show (section 6) |
| --- | --- | --- |
| Home | Hero, three doors, "order by" band, gift edits, new in, rituals two-up, Ask panel, "How this shop works with Claude" strip | stock-and-shipping, guided-prompts |
| Category (Beauty, Gifts, Home) | Grid with filters: sub-category, price, scent family, skin type, ships to, "arrives by" | catalogue, stock-and-shipping |
| Gift finder | Recipient, budget, arrive-by date, country; results from the same search filters; copyable prompts for Claude | guided-prompts, stock-and-shipping |
| Product | Gallery, variants (shade or colour), price, stock, delivery promise, "Pairs with" and "Refills" rows, how to use, ingredients (illustrative), gift wrap note | stock-and-shipping, in-chat parity |
| Search | Query results | catalogue |
| Bag | Shared demo basket (same API as Northfield) | basket-handoff |
| Checkout handoff | The basket the assistant built, clearly "demo: no order, no payment" | basket-handoff |
| About | The fictional label, the shop's story, how it is made | none |
| Connect | How to add this site's MCP URL to Claude | all |
| 404 | A small still life and a way home | none |

Each surface that shows a capability reads `/s/<id>/capabilities.json` and hides itself when that capability
is off, so this site gates live from day one (see decision 2).

## 5. Catalogue

24 products, ids `sf-001` to `sf-024`, native catalogue format against the existing `contracts/catalog.schema.json`.
**No contract change.** Sub-category, skin type, scent family, size, vegan and "personalisable" go in the free
`attributes` map; recipient and occasion go in `tags`. Refills and accessories use the existing `compatibility`
`provides` / `requires` tokens (a refill requires the vessel's token), so "will this refill fit my candle?" uses
the same filter as Northfield's fuel canister and stove. `fit`, size charts and `kit_role` are not used.

All prices fictional, GBP, with EUR and USD by the same fixed multiplier as Northfield.

| Id | Product | Category / sub | £ | Variants | Notes for the demo |
| --- | --- | --- | --- | --- | --- |
| sf-001 | Rosehip & Oat Face Oil, 30ml | Beauty / skincare | 34 | none | skin type: dry, normal |
| sf-002 | Soft Clay Cleansing Balm, 100ml | Beauty / skincare | 26 | none | skin type: all; pairs with sf-008 |
| sf-003 | Overnight Lip Mask | Beauty / lips | 14 | Fig, Plain | low stock on Fig |
| sf-004 | Milk & Honey Hand Cream, 75ml | Beauty / bath & body | 16 | none | |
| sf-005 | Fig Leaf Bath Soak, 400g | Beauty / bath & body | 22 | none | scent: green, fig |
| sf-006 | Neroli Body Oil, 100ml | Beauty / bath & body | 30 | none | ships GB and IE only (fictional policy) |
| sf-007 | Silk Eye Mask | Beauty / sleep | 28 | Peony, Pistachio, Cherry | |
| sf-008 | Cotton Face Cloths, set of 3 | Beauty / skincare | 15 | none | |
| sf-009 | Fig & Cedar Candle, ceramic vessel | Home / fragrance | 42 | none | provides `vessel-classic` |
| sf-010 | Fig & Cedar Candle Refill | Home / fragrance | 24 | none | requires `vessel-classic` |
| sf-011 | Orange Blossom Reed Diffuser, 200ml | Home / fragrance | 36 | none | provides `diffuser-200` |
| sf-012 | Orange Blossom Diffuser Refill | Home / fragrance | 22 | none | requires `diffuser-200` |
| sf-013 | Brass Candle Snuffer | Home / fragrance | 16 | none | pairs with candles |
| sf-014 | Hand-thrown Bud Vase | Home / ceramics | 28 | Pistachio, Butter glaze | one variant out of stock |
| sf-015 | Speckled Stoneware Mug | Home / ceramics | 18 | Peony, Pine | |
| sf-016 | Scalloped Linen Napkins, set of 4 | Home / table | 38 | Peony, Pistachio | |
| sf-017 | Screen-printed Tea Towel | Home / kitchen | 14 | none | original fig-leaf motif |
| sf-018 | Oval Rattan Tray | Home / living | 32 | none | |
| sf-019 | Lambswool Throw, check | Home / living | 95 | Rosehip check, Pistachio check | highest price, for budget prompts |
| sf-020 | Linen-bound Notebook, A5 | Gifts / stationery | 18 | Cherry, Pistachio | personalisable initials: dispatch +3 days |
| sf-021 | Pressed-flower Cards, set of 6 | Gifts / stationery | 12 | none | |
| sf-022 | Recycled Glass Tumblers, pair | Gifts / home | 26 | none | |
| sf-023 | The Slow Sunday Box | Gifts / sets | 78 | none | candle, bath soak, mug |
| sf-024 | The Little Treat Box | Gifts / sets | 36 | none | lip mask, hand cream, face cloths; under-£40 gift |

**Shipping (fictional):** GB standard 2 to 4 days, GB next day (order by 2pm), IE 3 to 6 days, US 5 to 9 days
(beauty oils GB and IE only). Gift wrap is free and adds no time; personalisation adds 3 working days. These
give the "arrives by" filter real work to do, especially near a date.

**Store sidecar:** returns policy (unused beauty within 30 days; personalised items not returnable), a short
gift-wrap note, markets GB, IE, US.

## 6. Capabilities this site showcases

Using the registry ids already built in `packages/capabilities`. "Case note" lines become `case-notes.md`.

| Capability | Default | How it applies to a boutique (case note) |
| --- | --- | --- |
| Catalogue search and detail | on (floor) | "Something for my sister who loves baths, under £30." Natural-language gift search over the same catalogue the store uses. |
| Stock and shipping | on | **Gift by a date**: "It needs to arrive by Saturday" filters on cut-offs, including the slower personalised notebook. **Refills that fit**: compatibility tokens answer "does this refill fit my candle?". |
| Data quality: full or degraded | on (full) | Degraded feed hides scent, skin type and shipping: the assistant can no longer tell a refill from a candle or promise a date. A sharp, visual contrast for beauty prospects. |
| In-chat views | on | Product list and card with photos inside Claude; the compare view for "which of these three gift boxes?". |
| Guided prompts | on | Three new prompts: `find_a_gift` (recipient, budget, arrive-by, country), `build_a_routine` (skin type, what you already use, budget; no medical claims), `refill_what_i_have` (what you own). |
| Guides | on | Gift guide by recipient, a simple morning and evening routine guide, candle and diffuser care. |
| Skill | on | `sorrel-gifting`: how the shop helps choose a gift (ask who it's for and by when, suggest one hero and one small extra, mention free wrap, never make skin claims). |
| Size advice | n/a | No size charts or `fit`, so `requiresData` fails and the console shows it as not for this vertical. That is itself a useful pitch moment. |
| Sign-in and account | off | Served at the root URL only today (`SITE_UNAVAILABLE` in `apps/server/src/sites.ts`). Planned case note: "saved recipients and their birthdays". |
| Basket and checkout handoff | on | One basket for several recipients; hand-off to the store's checkout page. No order, no payment. |
| Proactive (L6, planned) | planned | Case note only: "remind me a week before Mum's birthday". |

**Scenes** (in `site.json`, copy buttons in the console):

1. *Mum's birthday on Saturday* (preset L5): "My mum's birthday is Saturday. She loves baths and candles,
   budget about £60, I'm in Manchester. What would you get?" then "Only things that arrive by Saturday",
   "Show me the two best side by side", "Put it in a basket with the gift wrap and give me the link".
2. *Refill, not rebuy* (L2): "I have the Fig & Cedar candle. What refills fit it?"
3. *Why product data matters* (L2): ask for "a gift for dry skin under £40 that ships to Ireland", switch
   Data quality to degraded, ask again.

## 7. Engine work this needs (no contract change)

Prompts, guides, kit lists and the skill are Northfield-specific code in `apps/server/src/{prompts,guides,kit-lists,skills}.ts`.
DC1 deliberately left them in code. This site needs them **per site**:

- Load prompts from the pack's `prompts.json`, guides from `guides/`, and the skill from `skills/<name>/SKILL.md`,
  falling back to today's Northfield definitions so root `/mcp` stays byte-identical (existing test).
- The capability filter already switches prompts, resources and skills by pattern, so no registry change is
  expected; any change is called out in the PR.
- Prompt wording must name the site, not Northfield.

## 8. Storefront approach

Northfield's storefront (`apps/storefront`) is outdoor-specific and mid-redesign on local branches; the console's
plan was to template it (DC5) after storefront-finish lands. That would make this site wait, and a re-skin of an
outdoor shop is unlikely to "look incredible" as a boutique.

**Recommended:** a bespoke static storefront for this site, `apps/boutique` (Next.js static export, same as
Northfield, same strict CSP), built from the pack's catalogue with the shared loaders and the existing basket API,
served by the engine at `/s/<id>/` with a `basePath` (the DC0 notes confirmed `basePath` export works with the CSP
hashing). It never touches `apps/storefront`. Later, if DC5 produces a good template, this site can move onto it
or stay bespoke.

## 9. Images

Made in ChatGPT and Gemini under Taylor's sign-in, in batches of about 6, each shown before use, run through the
existing `photos.ts` pipeline (WebP, framed). No spend from me.

| Set | Count | Ratio |
| --- | --- | --- |
| Product hero (on colour) | 24 | 4:5 |
| Product in use or detail (beauty and candles first) | 10 | 4:5 |
| Editorial: hero, three doors, rituals two-up, gift edits, 404 | 10 | 16:9, 3:2, 1:1 |
| **Total** | **44** | |

At about 20 Gemini images a day (Northfield experience), that is 3 days of batches, fewer with ChatGPT alongside.

**Art direction (every prompt starts with this):**
> Editorial still-life photograph for an independent British boutique. Soft natural window light from the left,
> true exposure, gentle shadows, no heavy grade, no vignette. Surfaces: warm limestone, raw linen, pale oak.
> Backgrounds in soft painted plaster in pastel pink, pistachio green or butter yellow, with one small pop of
> poppy red or cherry in the props. Packaging is minimal and unbranded, with no
> readable text or logos. Real, slightly imperfect styling: a folded cloth, a sprig of leaves, a ribbon end.
> Product centred, spanning about 60% of the frame width, with room around it.

**Product hero template:** `[art direction] Product: [description]. Background: [colour] plaster wall and
[surface]. Props: [one prop]. Aspect 4:5.`

Example lines (the build writes the full set into `image-prompts.md`):

- sf-001: "a 30ml amber glass dropper bottle of golden face oil, a few drops on the limestone; background pastel pink; prop: a dried rosehip sprig."
- sf-009: "a cherry-red glazed ceramic candle vessel with a lit candle, wax pool visible; background pistachio; prop: a brass snuffer lying beside it."
- sf-023: "an open kraft gift box with tissue, holding a ceramic candle, a jar of green bath salts and a speckled mug, tied with a poppy-red ribbon; background butter yellow."

**Editorial examples:** a morning bathroom shelf in soft light (hero); hands tying ribbon on a gift box (gift
edits); a bath with steam and a candle, no person visible (rituals); a laid table with linen napkins and a bud
vase (Home door).

**People:** recommended **hands only** (applying cream, wrapping a gift), no faces, so no model likeness to
manage. See decision 3.

## 10. Build sessions (one branch and one spec each, after approval)

Base: the local console branches (`console/03-ui` on top of DC1 and DC2), unpushed.

| Session | Branch | Depends on | Output |
| --- | --- | --- | --- |
| B1 Pack | `sites/sorrel-pack` | approval | Name checks recorded; `sites/<id>/site.json`, `catalog.json`, `case-notes.md`, scenes, showcase entries; `pnpm site:check <id>` passes; the site appears in the console rail and Across sites |
| B2 Per-site guidance | `sites/sorrel-guidance` | B1 | Section 7: prompts, guides and skill from the pack; three prompts and the skill written; root `/mcp` unchanged (test); eval-style smoke prompts for the three scenes |
| B3 Images | `sites/sorrel-images` | B1 | 44 images in batches with Taylor; `image-prompts.md`; pipeline output |
| B4 Storefront | `sites/sorrel-store` | B1 (placeholders until B3) | `apps/boutique`, all section 4 pages, capability gating, served at `/s/<id>/`; Playwright screenshots at 1440 and 390 of every page, light only; axe clean |

B2, B3 and B4 can run in parallel after B1. To keep Taylor's clicks low: every session ends with screenshots in
the thread, and the only things Taylor does by hand are image generation under his sign-in and approvals.

**Done for every session:** CLAUDE.md rules; lint, typecheck, tests pass; Northfield's 48 eval prompts unaffected;
no contract change without stop-and-ask; nothing pushed or deployed without Taylor's go-ahead.

## 11. Decisions for Taylor (with recommendations)

1. **Name.** Sorrel & Fig (recommended), Mabel Avenue, Plum & Pennant, or your own. Subject to the Companies
   House and IPO checks in B1.
2. **Storefront.** Bespoke `apps/boutique` now (recommended), or wait for the DC5 template.
3. **People in photos.** Hands only (recommended), AI models with faces as on Northfield, or no people.
4. **Images.** ChatGPT and Gemini under your sign-in, batches shown first (recommended, as Northfield).
5. **Markets.** GB, IE and US (recommended, shows the oils-not-to-US rule), or GB only.
6. **Size.** 24 products (recommended), or a smaller 16.

## 12. Sources and what is unverified

- Repo read on 13 Dec 2026 (local `console/03-ui`): `specs/demo-console/README.md` and `01-registry-and-packs.md`,
  `sites/northfield/site.json` and `case-notes.md`, `packages/capabilities/src/registry.ts`,
  `apps/server/src/{sites,prompts}.ts`, `contracts/catalog.schema.json`.
- Mood reference: [mollymahon.com](https://mollymahon.com/), home page text read once on 13 Dec 2026; its palette
  and typefaces were not visible in that read.
- Name searches, 13 Dec 2026, one web search each: ["Sorrel & Fig"](https://www.experiencesalisbury.co.uk/listing/fig-fox)
  (nearest result: Fig & Fox, Salisbury), "Mabel Avenue", "Plum & Pennant" (no matches). **Not checked** against
  Companies House or the UK IPO register.
- Fraunces and Figtree on Google Fonts under the SIL OFL: from memory, **to be confirmed** in B4 before use.
- Image throughput (about 20 Gemini images a day) is from the Northfield image work, not a published limit.
