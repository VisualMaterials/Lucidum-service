# Phase 2, spec 09: "Try the MCP" film and panel for the new experiences

Project: Agent-ready catalogue server
Status: approved by Taylor, 3 Dec 2026 ("update the animation to also cater for rendering these experiences, in the same fashion"). Nothing built yet.
Branch: `phase2/09-film`

## Goal

The storefront's "Try the MCP" film and panel currently show four read-only
questions (jacket search, size in stock, shipping to Ireland, boot details).
Extend them so a visitor sees the phase 2 experiences the same way: one real
question, the real tool call, real results, told in captioned scenes in the
existing style.

## Scope

- **New demos** in `apps/storefront/src/lib/mcp-demos.ts`, each computed at
  build time by calling the real server in process, exactly as today, with the
  server's fixed clock (02) set to a documented instant so dates are stable:
  - `deadline`: "I leave for the Cairngorms on Friday. Which 2-person tents
    get to me in time?" (`search_products` with `arrive_by`)
  - `kit`: the Cairngorms trip question, showing the kit list grouped by role
    (several calls: the film shows them as a short sequence)
  - `fit`: "I'm usually a UK 9. Which size Scree Mid should I get?"
    (`recommend_size`, showing the "go up half a size" reason)
  - `fits-stove`: "I've got the Brew stove. What gas do I need?"
    (`search_products` with `compatible_with`)
  - `basket`: "Put the tent and canister in a basket for delivery to the UK"
    (`create_basket` and `add_to_basket`, ending on the checkout handoff and
    the "demo: no payment" note)
  - `sign-in`: "Which boots did I buy last time?" showing the Connect step,
    then `get_my_orders` for the fictional Alex Demo. The live panel does not
    sign in; it shows the build-time result and says so.
- **Film**: keep the one-stage, one-master-timeline design in
  `apps/storefront/src/lib/mcp-film.ts` (every position, scale and opacity a
  pure function of time; pause, scrub and capture work). Add scene variants
  rather than a second film:
  - a "dates" variant of scene 3 where tiles that can't arrive in time dim and
    the qualifying ones carry their arrival date (HTML over the canvas);
  - a "kit" variant of scene 4 where cards settle into role groups;
  - a "basket" variant of scene 4 ending on a basket card and a checkout link;
  - a "sign-in" beat before scene 2 (a Connect card appears and resolves).
  Captions stay plain-language, one idea at a time, and must be true of the
  demo shown.
- **Panel**: the demo picker groups demos by level (Find, Guide, Personal,
  Basket) using the level names from the research doc. Each demo's trace and
  answer view renders its real `structuredContent`, as today.
- **Style rules from `docs/style.md` still apply**: text never in the canvas;
  timing tokens; `arrival` under 3.5 s per scene; WebGL pauses off-screen;
  `prefers-reduced-motion` gets stills you step through; no-WebGL fallback.
- `DemoId` and the `TryMcpButton` entry points updated; product pages open the
  most relevant new demo where it fits (for example the boot page opens `fit`).
- "Ask in Claude" and "Ask in ChatGPT" links for each new demo, matching the
  `/connect` page items in 08.

## Out of scope

New server tools (02 to 05 own them). Sound. A second film. Any claim of
results beyond what the build-time calls return.

## Interfaces it depends on

Real tools from 02, 03, 04 and 05 merged on main; the fixed clock from 02.
Start after those four merge. Design can begin earlier against the 01
contracts, but the build fails by design if a demo's tool call errors.

## Done criteria

1. `pnpm build` computes every demo from the real server; a failing call
   fails the build, as today.
2. Storefront tests cover each new demo's question, tool and arguments, and the
   reduced-motion stills.
3. Film checked at desktop and phone widths: no text in the canvas, captions
   match the scene, scrub and pause still exact. Screen recordings in the PR.
4. Lighthouse performance on the home page no worse than before the change,
   with figures in the PR.

## Open questions for Taylor

None.
