# Stage 2 proposal: the experience layer

**Status: adopted 3 December 2026.** Part 1 is now in `docs/style.md`. GSAP and Lenis turned out not to be needed and weren't added; three.js 0.187.0 is the only new dependency. The proposal below is kept as written, for the record.

This proposal changes `docs/style.md` to meet §8b of the updated
[`design-brief.md`](../design-brief.md). It keeps direction A, Survey. Stage 1
(PR #16) stays as the foundation.

It has three parts:

1. the amendment to `style.md`, written as replacement text;
2. the 3D contour prototype, and what it shows;
3. the assets stage 2 would need, with credit costs, for a top-up decision.

---

## 1. Amendment to `docs/style.md`

### 1a. Replace "The idea" with this

> **The brand as a survey of the hills, and the hills have weather.**
> Northfield describes its kit the way an Ordnance Survey sheet describes a
> fell: precisely and calmly. In stage 2 the map comes alive. The contour
> lines lift off the paper into a real-time 3D fell, and the weather comes in
> over it. The product is the thing that cuts through the weather.
>
> - **The one memorable element is still the contour map.** It's now the
>   stage: it lifts into terrain on the home page, sets each category's hill,
>   and carries the weather. It isn't used as general decoration.
> - **There are two registers, and they never mix:**
>   - **The experience is loud:** WebGL terrain, weather, layered imagery,
>     scroll choreography and page transitions.
>   - **The buy path is calm:** price, sizes, stock, delivery and the demo
>     notice. These are always plain HTML, legible from the first paint, and
>     never animated except for the stage 1 feedback. They never sit over
>     moving WebGL or video.

### 1b. Replace the whole "Motion" section with this

> ## Motion and the experience layer
>
> **Weather is the motion system.** The conditions are Clear, Rain, Hill fog
> and Snow. Each one sets fog density and colour, valley mist, the cloud deck
> height, cloud shadows, precipitation, wet or snow-covered ground, and the
> light direction. Changing condition eases every value over about 1.5 s
> (exponential approach, never a cut).
>
> **Set pieces:**
>
> 1. **Arrival and the fell hero (home).**
>    - On the first visit in a session, the contours draw in from the valley
>      up (1.1 s), then the map lifts into a 3D fell (2.5 s, ease-in-out
>      cubic) and the camera tilts from plan view to an oblique view.
>    - Return visits in the same session start fully lifted. This is tracked
>      in `sessionStorage`, not a cookie.
>    - Any scroll or key press skips the intro. The headline is HTML and
>      readable from the first frame.
> 2. **The weather comes in (home, scroll).**
>    - A pinned section of about 3.8 viewport heights. Scrolling walks the
>      camera round the ridge while Clear turns to Rain.
>    - Then the lead product arrives beside the terrain, in HTML.
>    - A "Conditions" switcher lets the visitor choose any of the four. The
>      switcher is a real button group with `aria-pressed`.
> 3. **Category heroes.** Each category gets its own seeded fell and a default
>    condition: Camping in Hill fog, Footwear in Rain, and so on. This
>    replaces the flat SVG.
> 4. **Layered product heroes ("See it in conditions").** On photographed
>    products, the hero is built from layers:
>    - a background plate (a generated landscape);
>    - the product cut out of its studio hero;
>    - a WebGL weather layer (rain streaks, mist, snow) in front.
>    The layers move at different depths with the pointer or scroll. The
>    conditions switcher re-lights all three together. Products that aren't
>    photographed keep the stage 1 still gallery.
> 5. **Collection grid.**
>    - On hover, a product image gets a WebGL contour-ripple displacement.
>    - Filters re-flow the grid with FLIP (240 ms).
>    - Nothing shows only on hover: touch gets the same information.
> 6. **Page transitions.** These use cross-document View Transitions
>    (`@view-transition { navigation: auto; }`, CSS only). The product image
>    morphs from the grid tile into the product gallery, and the header stays
>    put. Browsers without support get a normal navigation. There's no
>    JavaScript router, so the site stays a static export.
> 7. **Smooth scroll.** Lenis applies only on pages with a pinned scroll
>    section. It's off under reduced motion and on touch devices, and it
>    never hijacks the scroll position.
> 8. **Sound (later stage).**
>    - One ambient bed per condition. Off by default, with a visible toggle,
>      and remembered for the session only.
>    - There are no UI click sounds in the buy path.
>
> **Feedback motion is unchanged from stage 1:** the size border (120 ms),
> the stock line cross-fade (150 ms), the currency cross-fade (150 ms) and the
> gallery cross-fade (200 ms).
>
> **Timing tokens:**
>
> | Token | Value |
> | --- | --- |
> | `instant` | 120 ms |
> | `quick` | 150–200 ms |
> | `move` | 240 ms, cubic-bezier(.2, .7, .2, 1) |
> | `weather` | about 1.5 s, exponential |
> | `arrival` | under 3.5 s in total, skippable |
>
> **Rules:**
>
> - **Text is never drawn in the canvas.** Headlines, captions, prices and
>   labels are HTML layered over it.
> - **The page works as plain HTML first.** It's readable and navigable
>   before any WebGL, video or 3D loads. Heavy layers load after the page is
>   interactive, in their own code-split chunk.
> - **WebGL and video pause** when off-screen (`IntersectionObserver`) or in
>   a background tab.
> - **`prefers-reduced-motion: reduce`** gets a designed still:
>   - the fell is rendered once, fully lifted, in the chosen condition;
>   - there are no particles, camera moves or transitions;
>   - the conditions switcher still re-lights the still.
> - **No WebGL** (or a failed context) falls back to the stage 1 SVG
>   contours.
> - **Performance budget:**
>   - LCP under 2.5 s on 4G;
>   - 60 fps on a mid-range laptop, and 30 fps or better on a mid-range
>     phone;
>   - on phones: fewer particles (about 4,000 rain streaks), DPR capped at
>     1.5, and no scroll pinning longer than 2 viewport heights.

### 1b-2. The store comes first (add to "Layout and space")

The experience layer is the setting. The shop is still the point.

**Rules for every page with a set piece:**

- **The real header, always.**
  - The stage 1 header (categories, search, currency and "Ask your
    assistant") stays fixed and fully working over every set piece.
  - The prototype's header was a mock-up and doesn't count.
- **Products within one scroll on the home page.**
  - On desktop, the pinned "weather comes in" section is at most 1.5
    viewport heights, down from 3.8 in the prototype. On phones it isn't
    pinned at all.
  - The first products (the featured row) start no further down than one
    screen below the hero.
  - The lead product shown in the scene links to its product page, with its
    price, stock and "See the jacket" in HTML.
- **A way out of every set piece.**
  - The hero carries "Shop jackets" (or the matching category) and "Search
    all products" as ordinary links.
  - Scrolling past the fell takes you straight to the range. There's no
    scroll trap.
- **Category pages keep the grid above the fold.**
  - The 3D category header is at most 45% of the viewport height.
  - The product grid, filters and counts start in the first screen, and
    category headers aren't pinned.
- **Product pages: the buy column is untouched.**
  - "See it in conditions" lives only in the gallery slot. Price, sizes,
    stock, delivery, the demo notice and the spec table are exactly as in
    stage 1, and they render before any WebGL loads.
  - On phones, the buy column comes straight after a still image. The 3D or
    living version loads only when the visitor taps "See it in conditions".
- **Search, connect and how-it-works pages** get the weather only as
  ambient atmosphere in their header band. Their content isn't changed.
- **Performance protects the shop.**
  - The 3D chunk loads after the page is interactive, and never blocks
    navigation, search or the size selector.
  - If the frame rate drops below 30 fps for 2 seconds, the scene drops to
    the reduced-motion still.
- **Shop tests in CI** (with the stage 2 build). From the home page, a
  shopper can reach a product, choose a size, see stock and delivery, and
  reach Connect your assistant:
  - with the keyboard only;
  - with WebGL disabled;
  - with reduced motion on;
  - on a phone viewport.

### 1c. Changes to "Colour"

Add the condition palette. These colours are used only inside WebGL scenes,
as fog and sky. They are never UI fills.

| Condition | Fog and horizon | Notes |
| --- | --- | --- |
| Clear | `#EEF1EB` (the paper) | The fell dissolves into the page at its edges |
| Rain | `#C7CEC9` | The sky darkens towards the zenith; the ground is wet and darker |
| Hill fog | `#D9DED9` | The cloud deck sits below the summit |
| Snow | `#E6E9E5` | Snow sits above about 350 m and on gentle slopes only |

Two more rules for colour:

- **`water` stays the only accent,** for interactive elements. The brief
  suggests signal orange and full-bleed colour fields. I propose using `ink`
  and `contour-deep` for full-bleed section bands instead, and no second
  accent.
- **Contour lines** stay `contour` (`#9C6B3C`) in 3D. In rain they darken
  by 14%, and under snow they fade.

### 1d. Changes to "Banned"

Remove these from the banned list:

- "No parallax". Parallax is allowed **only** in layered product heroes.
- "Scroll-shader backgrounds". The weather is a scene, not a background
  effect.

Add these to the banned list:

- Motion of any kind in the buy column (price, sizes, stock, delivery, the
  demo notice), beyond stage 1 feedback.
- Text drawn in a canvas. Scroll-jacking. Sound that plays without a
  choice.
- People in imagery. This keeps the "product-only photography" decision.
  The brief's "figure on an exposed ridge" hero is replaced by the fell hero.
- Gradients as UI fills. Sky gradients exist only inside WebGL scenes.
- Weather that hides the product or the buy path.

### 1e. New dependencies (each is self-hosted and pinned)

| Package | Version | Licence | Why |
| --- | --- | --- | --- |
| `three` | 0.187.0 (30 Oct 2026) | MIT | WebGL terrain, weather and layered heroes. Used in the prototype now. |
| `gsap` (ScrollTrigger) | 3.15.1 (4 Nov 2026) | GSAP standard no-charge licence | Scroll choreography for pinned sections. The prototype didn't need it, so **add it only if the "Inside the shell" scroll film is built.** |
| `lenis` | 1.3.27 (15 Oct 2026) | MIT | Smooth scroll on pinned pages only. The newest release (1.3.30) is a day old, so it's skipped. |

All three are served from the site's own origin, so the strict CSP needs no
change: no CDN, no `unsafe-eval`, and no inline scripts.

### 1f. Decisions this needs from you

1. **The storm-glass video hero (§8b-2).** It needs a person on a ridge,
   which conflicts with the product-only decision. I propose the 3D fell
   instead. The prototype is that hero.
2. **"Inside the shell" exploded jacket (§8b-3).** The catalogue says only
   "3-layer recycled nylon". It doesn't name the layers, give their weights
   or say what they're made of. Callouts must come from the catalogue
   (CLAUDE.md, spec 06), so either:
   - (a) we add layer attributes to the fixture, which also changes what
     the MCP tools return; or
   - (b) the film shows the layers without per-layer specs; or
   - (c) we drop it.

   I recommend (a) as a separate, reviewed catalogue change, or (c).
3. **The cinematic replay of a real Claude conversation (§8b-8).** This
   needs a recording from the live server, made by you in Claude. I can
   build the player; I can't make the recording.
4. **Signal orange or glacier accent.** I propose no second accent (1c).

---

## 2. The prototype

It's a standalone page (`index.html`, `main.js` and `style.css`) with three.js
0.187.0 and the Archivo fonts served locally. It has no inline script, so it
runs under the site's CSP. It isn't wired into the site.

**What it does:**

- The stage 1 contour map draws in from the valley up, then lifts into a
  seeded fell. The camera tilts from plan view to oblique, and a slight
  pointer parallax follows.
- Scrolling walks the camera round the ridge and brings Rain in: darker sky,
  wet ground, cloud shadows and rain streaks in the wind. The lead product
  then arrives beside the terrain as an HTML layer.
- The Conditions switcher changes to Clear, Rain, Hill fog (the cloud deck
  below the summit, mist in the valleys) or Snow (snow cover above about
  350 m on gentle slopes, drifting flakes).
- Text is HTML throughout, the scene pauses off-screen, and reduced motion
  shows a still.

**How it was recorded:** this container has no GPU, so WebGL renders in
software at about 3 fps. The recording steps the clock 1/30 s per frame and
captures each frame, so it shows the real timeline, not real-time
performance. Frame rate on real hardware hasn't been measured yet.

**What it doesn't have yet:** layered product imagery (that needs the assets
below), sound, page transitions, the WebGL-unavailable fallback, and mobile
tuning (particle count, DPR cap).

---

## 3. Assets and credits

These are Higgsfield quotes from 2 December 2026. They were checked with the
cost-estimate tools, and nothing was generated. **The balance is 12.5
credits.**

### Rates that were quoted

| Asset | Model | Quote |
| --- | --- | --- |
| Still, 2K | GPT Image 2.6, high (as stage 1) | 2 per image |
| Video, 8 s, 1080p | Seedance 2.5 | 128 (16 a second) |
| Video, 8 s, 720p | Seedance 2.5 | 56 (7 a second) |
| Video, 5 s, 480p draft | Seedance 2.5 | 15 |
| Video, 8 s, 1080p | Cinema Studio 3.0 | 104 |
| Video, 8 s, 1080p | Grok Video 1.5 | 64 |
| Video, 8 s, 1080p, from a start frame | MAGI-2 | 20 |
| Video, 6 s, 1080p, from a start frame | Hailuo 2.3 | 10 |
| 3D, 2–4 views, detailed, PBR | Tripo H3.1 multiview | 18 |
| 3D, single image, PBR | Meshy 7 | 38 |
| Background removal | Higgsfield | not quoted (the tool has no estimate) |

### What stage 2 needs

The hero terrain and all weather effects are real-time code, so they cost
**0 credits**. The credits go on imagery.

| # | Asset | Count | How | Credits |
| --- | --- | --- | --- | --- |
| A | Test batch: the Fellside jacket end to end | 1 plate, 1 cut-out, 1 living loop, 1 macro still and loop, 1 3D model | as below | **about 45 to 55** |
| B | Layered hero plates for the 3 photographed products (landscape, 21:9, composed with space for the cut-out) | 3, plus 50% retries | GPT Image 2.6 | about 10 |
| C | Collection-header plates | 5, plus retries | GPT Image 2.6 | about 15 |
| D | Product cut-outs from the existing approved heroes | 3 | background removal | not quoted; probably small |
| E | Living versions: 6 s loops of mist or rain moving over a plate (start-frame video, so the image stays as approved) | 4, plus 1 retry each | Hailuo 2.3 at 10 each | about 80 |
| F | Fabric macro: a still, then water beading on it as a loop | 1 still, 1 loop, plus retries | GPT Image 2.6 and Hailuo 2.3 | about 25 |
| G | 3D models of the 3 hero products, from the existing hero and angle shots | 3, plus 1 retry for the jacket | Tripo H3.1 multiview | about 72 |
| H | Studio photography for the remaining 17 products (the stage 1 standard) | about 55 shots | GPT Image 2.6 | about 115 (estimated earlier) |
| I | Sound beds | 4 | CC0 sources, or generated in a later stage | 0 (or quoted later) |

**Totals:**

| Scope | Credits |
| --- | --- |
| The experience layer only (B to G) | about 200 |
| The whole range photographed too (adding H) | about 315 |
| The test batch alone (A) | about 50 |

If you upgrade a loop to Seedance 2.5 at 720p instead of Hailuo, add about
45 per loop.

**Recommended order:**

1. Top up enough for the test batch (A). The jacket plate, cut-out, one
   living loop, the macro and the 3D model come to about 50 credits.
2. Lock the look with you.
3. Then decide on B to H.

The 12.5 credits on hand cover the jacket's plate and a retry only.
