# Contour fell prototype (stage 2, not part of the site)

A standalone page: the stage 1 contour map lifts into a real-time 3D fell, and the weather comes in. It was built to judge the idea before anything touches `apps/storefront`. The proposal is in [`docs/storefront/stage-2-proposal.md`](../../docs/storefront/stage-2-proposal.md).

## Run it

The page loads three.js and the fonts from `vendor/`. That folder isn't committed, so fetch the pinned versions into it first:

```sh
cd prototypes/contour-fell
mkdir -p vendor
npm pack three@0.187.0 && tar -xzf three-0.187.0.tgz
cp package/build/three.module.js package/build/three.core.js package/LICENSE vendor/
F=../../apps/storefront/node_modules/@fontsource
cp $F/archivo/files/archivo-latin-{400,800}-normal.woff2 $F/archivo-narrow/files/archivo-narrow-latin-500-normal.woff2 vendor/
cp ../../apps/storefront/public/photos/nf-001/hero-1080.webp .
python3 -m http.server 4322
```

Then open <http://localhost:4322/>. Scroll to bring the weather in, and use the Conditions buttons to switch between Clear, Rain, Hill fog and Snow.

- `?capture` turns off the real-time clock and exposes `window.__advance(ms)`, which renders one frame. Recordings use it to step time frame by frame on machines without a GPU.
- The product data shown (the Fellside jacket's name, rating, weight and price) is copied from the catalogue for this prototype only. The site reads it from `@agent-ready/catalog-core`.
