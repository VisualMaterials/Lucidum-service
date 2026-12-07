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

## Round 2 (7 Dec 2026, after Taylor asked for it to be fully smooth)

Round 1 took the hero on Taylor's Mac from about 2 to about 20 frames a second, at the 0.5× resolution floor.
Profiling the round 1 build showed why it stopped there: cost barely fell with resolution (rain took 49 ms a
frame at 0.5× and 94 ms at 1×). The fell's triangles are only a pixel or two across, so the GPU shades most
pixels several times over (it shades in 2×2 blocks per triangle), and the weather march ran inside that.
Turning the march off, or using a mesh 16× coarser, each roughly halved the frame.

Same design, same weathers and motion. Changes:

1. **The weather is its own pass.** The terrain and sky render into a target with a depth texture. The weather
   volume is then marched once per pixel of a half-resolution target, reading the depth to know where each ray
   stops, and a composite upsamples it with depth-aware weights so fog doesn't bleed across the ridge line. The
   order of operations (scene colour, weather, fade to fog at the map edge, dither) is unchanged.
2. **A lighter mesh, full-detail shading.** The mesh uses every second grid row and column. The terrain shader
   reads height, gradient and occlusion per pixel from the full grid as a texture, interpolated over the same two
   triangles per cell the full mesh used, so contours, shading and snow line match it. Only the outline against
   the sky is coarser (1.5 instead of 0.75 world units between points).
3. **Multisampling is the first thing a slow GPU gives up**, before resolution: after a second below 50 fps it
   turns off for the visit. It cost as much as the shading on Taylor's Mac. Contour lines are antialiased in the
   shader regardless. Fast machines keep it.
4. Rain and snow draw over the composite and test against the scene's depth texture themselves.

Tried and dropped: a depth pre-pass (no gain: the cost was shading per triangle, not overdraw).

Done means the same as round 1, plus: the PR reports the round 2 numbers measured back to back with round 1 and
with main, and screenshots of each weather.
