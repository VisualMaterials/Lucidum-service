# Spec 10: fell hero performance

Project: Agent-ready catalogue server
Status: written 7 Dec 2026 for Taylor's review. Branch: `perf/fell-hero`. Not deployed.

## Problem

Taylor reports the home page hero (the 3D fell, `apps/storefront/src/components/fell-hero.tsx`) makes the
demo site at https://dry-water-8759.fly.dev very laggy. Measured on Taylor's Mac (Intel Iris Plus 645,
Chrome, 1440×900 at 2× pixel ratio, headless with the GPU on), the live site runs the hero at about 6 frames
a second once the forecast rain comes in, and clicking the Conditions buttons takes up to about a second to
paint. The scene's own resolution fallback was already at its floor (0.75×), so resolution alone is not the
cause.

## Cause

Fragment shader cost (`apps/storefront/src/lib/fell/shaders.ts`), confirmed by turning parts off one at a time:

- The weather ray-march runs 20 steps per pixel on both the terrain and the sky, every frame, even under a
  clear sky, and every step evaluates all its noise (about 7 3D noise lookups, 8 hashes each). Turning the
  march off alone took the hero from about 6 to about 45 frames a second.
- The terrain evaluates six 5-octave 2D noise sums per pixel, each octave 4 hashes.
- Snow (7,000 flakes) and rain (18,000 streaks) are drawn every frame even when nothing is falling.
- Smaller main-thread costs: the fog colour is written to the hero's style every frame even when unchanged,
  and the leader line reads layout after that write, forcing a synchronous layout per frame.

## Scope

Same design, same weathers, same timings and motion (docs/style.md, Motion). Only how it is computed changes:

1. Noise from small baked lattice textures (256² 2D, 64³ 3D) sampled with the same smoothstep interpolation:
   one texture fetch per octave instead of 4 or 8 hashes.
2. The weather march is skipped when there is nothing to march (clear sky), each density term evaluates its
   noise only where it can be non-zero, and the march takes 12 jittered steps instead of 20.
3. Rain and snow cost nothing when not falling: the mesh is hidden, and a streak or flake that isn't falling
   is placed outside the clip volume. All shaders compile up front so the first change of weather doesn't stall.
4. The fog colour is written only when it changes; the leader line reads its layout before the frame writes.
5. The resolution fallback reacts within a second (checked every 0.5 s, scaled to the shortfall) instead of
   stepping 0.25 every 2 s, with a floor of 0.5 instead of 0.75, and recovers after 2 s of headroom.

## Out of scope

- Any change to the look, copy, layout or the SVG fallback.
- Deploying. The PR is for review; nothing goes to Fly without Taylor's approval.

## Done means

Lint, typecheck and tests pass. The PR gives before/after frame rates and click latency measured the same
way on the same machine, plus screenshots of each weather before and after so the design can be compared.
