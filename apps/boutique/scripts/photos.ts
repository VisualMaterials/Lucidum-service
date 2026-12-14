// Builds the boutique's web photos from the generated sources in sites/sorrel-and-fig/photo-src
// (specs/sites/sorrel-and-fig.md, section 9). Product shots (sf-*) are cropped to 4:5; editorial (E*)
// keeps its own ratio. Never upscales. Writes public/photos/<name>/<kind>-<w>.webp and src/data/photos.json.
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, "../../../sites/sorrel-and-fig/photo-src");
const OUT = join(here, "../public/photos");
const MANIFEST = join(here, "../src/data/photos.json");

const manifest: Record<string, { width: number; height: number; widths: number[] }> = {};
for (const file of readdirSync(SRC)
  .filter((f) => /\.(jpe?g|png)$/i.test(f))
  .sort()) {
  const name = basename(file, extname(file));
  const isProduct = name.startsWith("sf-");
  const img = sharp(join(SRC, file));
  const meta = await img.metadata();
  const w = meta.width ?? 0;
  let h = meta.height ?? 0;
  let pipeline = img;
  if (isProduct) {
    // 4:5, cropped from the centre, keeping the full width.
    const ch = Math.min(h, Math.round((w * 5) / 4));
    pipeline = img.extract({ left: 0, top: Math.round((h - ch) / 2), width: w, height: ch });
    h = ch;
  }
  const kind = name.includes("-detail") ? "detail" : isProduct ? "hero" : "photo";
  const id = name.replace("-detail", "");
  const widths = [480, 960, 1440].filter((x) => x < w).concat(w);
  mkdirSync(join(OUT, id), { recursive: true });
  for (const width of widths) {
    // The largest file is also written as <kind>-1080 so catalogue image_url values resolve.
    const buf = await pipeline.clone().resize({ width }).webp({ quality: 82 }).toBuffer();
    writeFileSync(join(OUT, id, `${kind}-${width}.webp`), buf);
    if (width === w && isProduct) writeFileSync(join(OUT, id, `${kind}-1080.webp`), buf);
  }
  manifest[name] = { width: w, height: h, widths };
}
writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
process.stdout.write(`${Object.keys(manifest).length} photos built\n`);
