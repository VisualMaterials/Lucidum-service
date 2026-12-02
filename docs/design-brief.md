# Design brief: an exceptional demo storefront

**For: a Claude Code cloud session.** Read this whole file before writing any code. It is your design direction, curated from the most useful posts on X about designing websites with Claude (Dec 2026). Sales pitches, "comment for the link" giveaways and self-promotion were filtered out. Every GitHub repo below was checked on 2026-12-02 and exists (stars in brackets).

The goal is a demo storefront that a designer would mistake for the work of a good studio, not a template. "Looks polished" is not the bar: polished-but-generic is the exact failure this brief exists to prevent.

---

## 0. Project constraints (these override everything below)

This brief serves **spec 06 (`specs/06-demo-platform.md`)** in this repo. Where this brief and the spec or `CLAUDE.md` disagree, **the spec and CLAUDE.md win**: build only what spec 06 covers.

- **Read-only shop.** There is no cart, checkout or account. Where a real shop would have "Add to bag", spec 06 shows a demo notice. **Design that notice as a first-class moment**: it is the bridge from "this looks like a real high-end store" to "now ask Claude about it". It is not an error state.
- **Same catalogue as the MCP server.** Every product, price, size, stock level and shipping option on the site comes from `@agent-ready/catalog-core`. Never hard-code or invent product data in templates.
- **No third-party scripts, cookies or trackers.** Self-host fonts (no Google Fonts CDN) and icons. Copy component *code* into the repo instead of loading libraries or MCP widgets at runtime. Everything must work under a strict Content-Security-Policy.
- **No new dependencies without a line of justification** (CLAUDE.md). The server is plain Node + TypeScript, not React/Next. Treat shadcn, 21st.dev, Aceternity and others as **sources of markup, tokens and interaction patterns to port**, not packages to install. For the experience layer, three.js, GSAP and Lenis are expected (see §8b), each justified in one line and self-hosted.
- **Escape all catalogue text** (spec 06 requires a test that feeds in hostile data). Design must not depend on rendering raw HTML from data.
- **Product images are AI-generated** (2–4 per product, labelled illustrative). See §8 for the art direction that makes them look like one shoot.
- **Pages in scope:** home, category/collection, 20 product pages, search, "Connect your assistant", "How it works". Design all six to the same standard: the two explainer pages are part of the demo, not afterthoughts.

---

## 1. The process (do these in order)

This is the workflow that the best posts converge on. Do not skip steps 1–4; that is where generic results come from.

1. **Blind-spot pass first.** Before designing, list the unknown unknowns of this storefront: what great e-commerce design does that a default build misses (product imagery handling, variant selection, price/stock states, cart feedback, trust signals, mobile thumb reach). Write them down and ask me about the ones that change the design. *(Source: Thariq, Anthropic, "Finding Your Unknowns".)*
2. **Pick references, not adjectives.** "Modern and clean" produces the same blue page every time. Choose 3 concrete references (see §5) and describe in words how each handles **space, type and contrast**. Screenshots and real sites beat descriptions: AI copies far better than it imagines.
3. **Write `style.md` / `DESIGN.md` before any component.** Colours, type scale, spacing, radius, shadows, motion rules, plus a **banned list** (§3). Start from a real DESIGN.md (§4) if useful, then make it ours. Every page follows it.
4. **Explore 3–4 wildly different directions** as a single HTML file I can react to (a "directory of options"), before building the real thing. Learn from which one I pick.
5. **Build from real components, re-skinned.** Port component markup and patterns from the libraries in §6 (into this repo's stack, see §0), then replace every default token (font, colour, radius, shadow, spacing) with `style.md` values *before* placing anything. "The parts are everyone's, the look is ours."
6. **Write the layout spec in words, build, then screenshot.** Look at the rendered result, not the code.
7. **The de-default loop.** List 5 things in the screenshot that a default shadcn page also has. Fix each. Repeat until the list is empty. *(Source: @DeRonin_.)*
8. **Finish with a critique pass** using Impeccable's `critique` / `distill` / `polish` and an accessibility/UX audit (Vercel web-design-guidelines). Tell me which outside reference you used for each decision and what you changed.

---

## 2. Skills to install (verified)

Use a few, not all; stacking every skill dilutes them. **The experience layer in §8b is the priority**; skills polish it, they don't replace it. Recommended core: **frontend-design + Impeccable + one taste skill + Emil's animation skills**.

| Skill | What it gives you | Repo |
|---|---|---|
| **frontend-design** (Anthropic) | The official anti-slop skill: commit to a bold, distinctive aesthetic direction | `anthropics/skills` → `skills/frontend-design` (203k★) |
| **Impeccable** | Design vocabulary as commands: `polish`, `bolder`, `distill`, `critique` + rules that catch AI-looking UI | `pbakaus/impeccable` (121k★) · impeccable.style |
| **Taste Skill** | Art direction, reference interpretation, non-generic web design | `Leonxlnx/taste-skill` (124k★) |
| **Hallmark** | Anti-AI-slop design skill | `Nutlope/hallmark` (65k★) |
| **UI/UX Pro Max** | Reasoning step before UI; searchable palettes and font pairings by industry; bans generic gradients | `nextlevelbuilder/ui-ux-pro-max-skill` (157k★) |
| **Emil Kowalski skills** | `emil-design-eng`, `improve-animations`, `review-animations`, `choreograph`, `learn-taste`, `fix-layout-shift`, `apple-design` | `emilkowalski/skills` (62k★) |
| **Web Design Guidelines** (Vercel) | Audits UI against 100+ accessibility, performance and UX rules | `vercel-labs/agent-skills` → `skills/web-design-guidelines` (35k★) |
| **Better UI** | Interface-craft skills | `jakubkrehel/skills` (13k★) |
| **shadcn skill** | Starts a project, installs components, restyles the whole set to a DESIGN.md, outputs a design-system page | `npx skills add shadcn/ui` |
| Refero skill | Research-first design using 150k+ real app screens | `referodesign/refero_skill` |
| Apple HIG reviewer | Reviews UI against Apple's design guidelines | `dickwu/apple-design-skill` |
| Stitch skills (Google) | Screens ↔ code, keeps one DESIGN.md system | `google-labs-code/stitch-skills` |

Browse more: **ui-skills.com** (directory of design skills).

---

## 3. Anti-slop rules (put these in the banned list)

The tells that make a site read as AI-generated, collected across the posts:

- **Inter + Lucide by default.** Pick a real typeface pairing (check fontsinuse.com); swap Lucide for Phosphor or a custom set.
- Purple/blue gradient heroes, glassmorphism for no reason, glowing blobs.
- **Identical card grids** for everything; a hero with a headline and two buttons.
- Same radius and same soft shadow on every element.
- Everything centred, evenly spaced, no rhythm or hierarchy.
- One accent colour used everywhere instead of deliberately.
- Fake-looking stock product shots and emoji-as-icons.
- Motion that is just fade-up-on-scroll on every section.

Rule of thumb from the posts: **one typeface (or one deliberate pairing), one accent, no card grids, no two-button hero** unless the design concept demands it.

---

## 4. Design systems as files (DESIGN.md sources)

Pick a look, drop its DESIGN.md in the project root, `@`-import it from CLAUDE.md, then adapt it.

- **awesome-design-md**: `VoltAgent/awesome-design-md` (131k★). DESIGN.md interpretations of 74+ brands (Stripe, Linear, Vercel, Notion…): colours, fonts, spacing, radius, shadows, dos and don'ts.
- **Refero Styles**: styles.refero.design. 2,000+ real product styles exported as DESIGN.md.
- designmd.ai, getdesign.md: more DESIGN.md templates.
- Workflow (from @Voxyz_ai): *"Use the shadcn skill to start a new Next.js project, build a design system from this DESIGN.md, and finish with a design system page. Download the file into the project before you read it: <raw link>"*. If it doesn't fit, try another and run again.

---

## 5. Inspiration (pick 3 references from here)

**For the look (taste, outside the template world):**
- siteinspire.com · fontsinuse.com · are.na · minimal.gallery · godly.website · awwwards.com · land-book.com · hoverstat.es (experimental) · landing.love (animation)

**For specific sections (see how the best solve the same element):**
- component.gallery: how 95 design systems handle each component
- navbar.gallery · footer.design · cta.gallery · supahero.io (heroes) · pricingpages.design
- mobbin.com: mobile patterns (essential for the mobile checkout and cart)

---

## 6. Component libraries (the parts)

- **ui.shadcn.com**: the base. Its MCP lets Claude search and install by name. Re-skin everything.
- **21st.dev**: React + Tailwind components; MCP (`21st-dev/magic-mcp`) to search 10k+ components. Free tier has a usage limit.
- **shadcnblocks.com**: 2,000+ section blocks for shadcn.
- **beui.dev** · **rareui.com**: less-common components.
- **ui.aceternity.com** · **magicui.design** · **motion-primitives.com** · **smoothui.dev**: animated components. Use sparingly on a storefront.
- **uiverse.io**: open-source UI elements · **reactbits**.

## 7. Motion

- **kinetics.colorion.co**: 150+ spring-physics effects, each with CSS, React and a ready-made AI prompt.
- **Emil Kowalski's** animation skills (above). Motion should give feedback (add to cart, variant switch, drawer open), not decoration.
- GSAP (`greensock/GSAP`), Motion, animejs.com. three.js only if a product genuinely benefits from 3D.
- scrollshaders.com: animated shader backgrounds (one subtle use at most).

---

## 8. Storefront-specific direction

*This section is not from the X posts. It is added e-commerce practice, fitted to spec 06.*

**Shop pages**
- **Product is the hero.** Big, consistent imagery with one aspect ratio and one background treatment; let photography carry the brand. Premium outdoor: generous space, a confident serif or grotesk, earthy and mineral tones, technical detail set like a spec sheet. Keep the restraint in the type and layout; the experience around it is loud (§8b).
- **Product detail:** gallery, sizes and variants, price in the visitor's currency, stock, shipping and returns, all straight from the catalogue.
- **States are design:** out of stock, low stock, size unavailable, no search results, loading. Design them, don't default them.
- **Price and stock are always unambiguous**, sitting next to where the buy button would be.
- **The demo notice** sits where "Add to bag" would be: a calm, branded panel such as *"This is a demo store. Ask Claude about this product →"*, linking to Connect your assistant. Make it something people want to click.
- **Search** uses the same ranking as the MCP tool. Show that quietly ("Same results your assistant sees").
- **Mobile first:** thumb-reachable controls, no hover-only information.
- **Performance:** sized and lazy-loaded images, no layout shift (Emil's `fix-layout-shift`), no blocking scripts.
- **Accessibility:** contrast, visible focus states, a full keyboard path, alt text on every product image.

**Connect your assistant / How it works**
- Treat these like a premium brand's "craft" or "journal" pages, not developer docs: the same type system and the same art direction.
- **Connect:** the MCP URL with a copy button, numbered steps per assistant (Claude; ChatGPT marked unverified), and example prompts styled as tappable cards that state what you'll see back.
- **How it works:** one clear diagram (shop ↔ catalogue ↔ MCP ↔ assistant). Eval numbers are quoted only from `evals/reports`; never invent metrics (CLAUDE.md).

**AI-generated photography (art direction for the image step)**
- **One shoot, one look:** the same seamless backdrop colour, lighting direction, lens and crop across all products. Write it as a reusable prompt block in the spec.
- **Shot list per product:** a hero on the backdrop, a detail or texture close-up, an optional in-use or landscape shot. Use the same framing for each shot type across products.
- **Make sure the generator produces no text or logos** on products. Check every image against the catalogue data (colour and product type) before using it.
- Label as illustrative per spec 06 with a small caption, not a watermark across the image.

---

## 8b. The experience layer: visceral, not just pretty

**Ambition level:** this should feel like an award-winning flagship store from a brand that has spent seriously on its site. Use the full ability of the modern browser: WebGL, shaders, cinematic video, real-time 3D, scroll choreography, page transitions and sound. Restraint belongs in the typography and the buy path, not in the experience. If a section could appear on a template site, it isn't finished.

### The concept: "Built for weather"
Northfield sells gear for hostile conditions, so **the site has weather**. Rain, wind, snow, cold light and fog are the design system. Every page gives you the sensation of the conditions the product is built for, and the product is the thing that cuts through them.

### Set pieces (build all of these)
1. **Arrival.** A first-visit intro of under 2.5 seconds that is skippable and plays only once: a storm sound swells (muted unless the visitor has sound on), the screen fogs, and the wordmark wipes through the condensation. Return visits go straight in.
2. **Home hero: storm glass.** A full-bleed cinematic video loop (a figure on an exposed ridge in driving rain, wearing the hero jacket) behind a **WebGL rain-on-glass shader**: droplets run, merge and refract the video. The cursor (or a finger on mobile) wipes the glass clear, revealing the scene sharp and colour-graded. Oversized editorial headline in real HTML over it.
3. **Scroll film: "Inside the shell".** A pinned section where a **3D model of the hero jacket** rotates and **explodes into its layers** (face fabric, membrane, insulation, lining) as you scroll. Each layer gets a spec callout drawn from the catalogue data. A light follows the cursor so the materials catch it. Ends by reassembling the jacket and showing the price.
4. **Material macro.** A scroll-scrubbed extreme close-up: water beading and rolling off the fabric weave (AI video, scrubbed frame by frame with scroll), with the waterproof rating counting up.
5. **Collection grid that feels alive.** Product images with a **WebGL displacement and ripple on hover**, swapping to a 3-second in-conditions video loop. A cursor-follow preview on list views, and filters that animate the grid with FLIP.
6. **Seamless page transitions.** The product image **flies from the grid into the product page** (View Transitions API, with a WebGL fallback). Smooth scroll (Lenis), and no white flashes between pages: it should feel like an app.
7. **Product page: "See it in conditions".** A conditions switcher (Rain / Snow / Wind / Clear) re-lights the scene: particles, sound bed, background grade and the product shot all change together. An interactive 3D turntable with drag-to-rotate and zoom to the weave on hero products, and a still gallery for the rest.
8. **The assistant moment.** On Connect your assistant, a cinematic replay of a **real recorded** Claude conversation with the store's MCP (recorded from the live server, never invented). Product cards materialise out of the fog as the tool calls return. It ends on the MCP URL with a copy button.
9. **Sound design.** An ambient bed per condition plus a few tactile UI sounds. **Off by default** with a clear toggle, and the choice is remembered for the session only (no cookies).
10. **Custom cursor and micro-interactions.** A contextual cursor (drag, view, wipe), magnetic buttons, kinetic headline reveals, and numbers that tick. Use Emil Kowalski's skills for timing and easing.

### Art direction: the image IS the design
The reference sites the user loves (e.g. the gallery in x.com/ahmedscen/status/2127658129269940269 and x.com/viktoroddy/status/2127185310090219567) are visceral mainly because of **art direction and compositing**, not code:
- **Hyperreal, slightly surreal hero imagery.** A real-looking subject in an impossible but on-brand moment. For Northfield: a jacket hanging inside a storm cell, a boulder suspended over a glacier with a pack strapped to it, a figure whose visor reflects lightning, a tent glowing alone in an aurora-lit whiteout. Cinematic grade with deep shadows and one saturated accent (signal orange, glacier blue).
- **Depth-layered type.** Giant display type (full-width wordmarks, 15–25vw) placed **behind** a cut-out subject so the subject breaks through the letters, plus a foreground layer moving at a different scroll speed (parallax depth). Generate each hero as separate layers: background plate, subject cut-out with alpha, optional foreground (rain, snow, mist).
- **One bold colour field per section** (a full-bleed rust, ink or glacier panel) rather than white pages with cards. Sections should feel like spreads in a magazine.
- **Hero images are composed for the type.** Generate with negative space where the headline sits, and on a consistent horizon line so section transitions line up.
- Every key image gets a still version and a 5–8s living version (subtle motion: mist drifting, fabric moving in wind) for the video layer.
- More galleries at this level: recent.design, landdding.com, land-book.com, 60fps.design (mobile motion). sceneai.art and motionsites.ai are prompt libraries from their makers: study their prompts for how they describe lighting, lens and grade, don't copy them.

### The asset pipeline (this is where "visceral" actually comes from)
Code can't fake cinematic footage. The assets are half the result. Plan them in the spec and get my approval on the budget before generating anything:
- **Video:** 1 hero loop (8–10s), 3–4 in-conditions loops for hero products, and 1 fabric-macro clip. Generate them with an AI video model, colour-grade them to one look, and encode as AV1/H.264 with a poster frame.
- **3D:** image-to-3D models for 3–5 hero products from the approved studio shots, cleaned and compressed (glTF + Draco/meshopt, under 2 MB each). The exploded-layers jacket may need the layers built procedurally on top of the base model.
- **Stills:** the studio set from §8, a macro texture shot per hero product, and **6–8 layered hero compositions** (background plate + subject cut-out + foreground) for the home page and collection headers.
- **Sound:** a short, licence-clear ambient bed per condition (generated or CC0), normalised and looped.
- **Do a test batch first:** one hero product end to end (video, 3D, macro, stills). Lock the look with me, then produce the rest.

### Engineering it so it still feels instant
- Dependencies, each with a one-line justification (CLAUDE.md): **three.js** (shaders and 3D), **GSAP + ScrollTrigger** (scroll choreography), **Lenis** (smooth scroll). Self-host and pin versions. No CDNs, so it works under the strict CSP.
- Heavy layers load progressively. The page is readable, navigable and shoppable as plain HTML before any WebGL or video arrives. Text is never baked into canvas.
- Performance budget: LCP under 2.5s on 4G, 60fps on a mid-range laptop, an honest 30fps-or-better on mid-range phones. Pause WebGL and video when off-screen or in a background tab.
- `prefers-reduced-motion`: a fully designed still version using poster frames and crossfades. It should look intentional, not broken.
- Mobile is designed, not shrunk: touch-wipe the glass, gyroscope tilt on 3D (with permission), fewer particles, no scroll-jacking.
- The buy-path facts (price, stock, sizes, the demo notice) are always instant and legible, whatever is animating around them.

### How to build it
1. **Prototype the two hardest set pieces first:** the storm-glass hero (2) and the exploded jacket (3), as standalone HTML. Record them with Playwright (video plus frames at 0/25/50/75/100% scroll, and on a throttled CPU) and show me before anything goes into the real site.
2. Then build the page transitions (6) and the collection grid (5). That's the moment it stops feeling like a website.
3. Then the product page (7), the assistant moment (8), sound (9) and polish (10).
4. After each stage, run Impeccable's `critique` and the de-default loop from §1 on the recording, not on a screenshot.

**References for the bar:** godly.website, awwwards.com (Sites of the Day, e-commerce category), landing.love, hoverstat.es. For technique: thebookofshaders.com (rain-on-glass and displacement), threejs.org examples, `scrolltide/ai-studio-skill` and Emil's `choreograph` for scroll films, scrollshaders.com. motionsites.ai and scrolltide.co are prompt libraries from their makers: study them for effect names and technique, don't paste their templates.

---

## 9. Sources (the posts worth reading in full)

- Thariq (Anthropic), *Lessons from building Claude Code: how we use skills*: x.com/trq212/status/2033949937936085378
- Thariq (Anthropic), *A Field Guide to Fable: Finding Your Unknowns* (blind-spot pass, directions, interviews, references): x.com/trq212/status/2073100352921215386
- @DeRonin_, non-slop frontend by borrowing taste: components + style.md + the "5 things a default shadcn page has" loop: x.com/DeRonin_/status/2127126970995470772
- @om_patel5, *How to vibe code beautiful UI* (7 rules): x.com/om_patel5/status/2025705776434520284
- @Voxyz_ai, 8 sites + a CLAUDE.md "Frontend references" prompt: x.com/Voxyz_ai/status/2104284941437784139
- @Voxyz_ai, awesome-design-md + shadcn skill workflow: x.com/Voxyz_ai/status/2109388573711512054
- @Mnilax, 15 design repos (skills, Figma/canvas MCPs, component MCPs): x.com/Mnilax/status/2110382356028686598
- @noahelhadedy, best design skills for Claude Code: x.com/noahelhadedy/status/2125845290477306185
- @kail_designs, 10 UI skills: x.com/kail_designs/status/2126002007727325437
- @jasonzhou1993, style-extraction → style.md process: x.com/jasonzhou1993/status/1985291755705835832
- @learn2vibecode, ask for a directory of landing-page options, not one page: x.com/learn2vibecode/status/2006855707442954260
- @nityeshaga, on why Anthropic's 42-line frontend-design skill works: x.com/nityeshaga/status/1989323006288830687
- @GaoShanZkk, Refero Styles, Scroll Shaders, CTA Gallery, Footer Design: x.com/GaoShanZkk/status/2127793230221807797

## 10. Deliberately excluded

- **"Comment X and I'll DM it" giveaways** (e.g. a design-library MCP and a "stop slop" skill). You can't verify them, and they're engagement bait.
- **Founders' own products as the recommended way to build** (MotionSites/studio, Scrolltide, Aura, Superdesign). The lists that rank them #1 were written by their makers. MotionSites and Scrolltide appear in §8b only as places to study effects.
- **Uizze**: the same "5 skills" post appeared word-for-word from several accounts, which looks coordinated.
- Generic "120 AI tools" lists, Figma before/after showcases, and posts about video, 3D animation or unrelated agent tooling.
