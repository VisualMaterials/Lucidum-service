# Contour fell prototype (stage 2)

**Now integrated.** The fell hero and the Try the MCP panel are in `apps/storefront` (`src/lib/fell/`, `src/lib/mcp-film.ts`, `src/components/fell-hero.tsx`, `src/components/try-mcp.tsx`). This folder is kept as the standalone reference the design was approved from.

A standalone page: the stage 1 contour map lifts into a real-time 3D fell, and the weather comes in. It was built to judge the idea before anything touches `apps/storefront`. The proposal is in [`docs/storefront/stage-2-proposal.md`](../../docs/storefront/stage-2-proposal.md).

## Run it

The page loads three.js and the fonts from `vendor/`, and product data from `data.json`. Neither is committed. Fetch the pinned versions into `vendor/` and build the data first:

```sh
cd prototypes/contour-fell
mkdir -p vendor
npm pack three@0.187.0 && tar -xzf three-0.187.0.tgz
cp package/build/three.module.js package/build/three.core.js package/LICENSE vendor/
F=../../apps/storefront/node_modules/@fontsource
cp $F/archivo/files/archivo-latin-{400,600,800}-normal.woff2 $F/archivo-narrow/files/archivo-narrow-latin-{500,600}-normal.woff2 vendor/
node build-data.ts      # writes data.json from the catalogue and copies the approved photos into photos/
python3 -m http.server 4322
```

Then open <http://localhost:4322/>. `index.html` is written as page content only, in the claude.ai artifact format, so the browser renders it without a doctype. The published preview adds the skeleton. Scroll to bring the weather in, and use the Conditions buttons to switch between Clear, Rain, Hill fog and Snow.

- `?capture` turns off the real-time clock and exposes `window.__advance(ms)`, which renders one frame. Recordings use it to step time frame by frame on machines without a GPU.
- Product names, prices (GBP, EUR and USD), stock, sizes and category counts come from `data.json`, which `build-data.ts` writes from `packages/catalog-core`. Nothing is typed into the page.
- The published preview loads three.js 0.187.0 from jsDelivr and the fonts from Google Fonts, because the artifact host serves only files that have been reviewed. The real site self-hosts both, as `docs/storefront/stage-2-proposal.md` requires.
