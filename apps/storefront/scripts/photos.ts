// Builds public/photos/<id>/<kind>-<width>.webp from the approved shots in src/data/photos.json,
// applying the framing standard from docs/storefront/art-direction.md:
//   hero and angle shots: 4:5, the product fills 76% of the height or 74% of the width
//   (whichever binds), centred, centre at 52% of the height. Crop and uniform scale only,
//   so proportions never change. Too-tight shots are refused, never padded.
//   detail and onbody shots: 4:5 as delivered. scene shots: 3:2 as delivered.
//   editorial images (manifest.editorial, E01–E12): centre-cropped to their stated ratio, written to
//   public/photos/editorial/<id>-<width>.webp.
// Also writes src/data/photo-meta.json (dimensions and the measured backdrop colour).
// Sources are read from photo-src/ when present there, otherwise downloaded from the manifest's base.
// Output widths never exceed the framed source: a smaller source gets its own width as the largest size.
// `node scripts/photos.ts nf-002 nf-003` rebuilds only those products and keeps the rest of the meta.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cache = join(root, "scripts", ".cache");
const local = join(root, "photo-src");
const out = join(root, "public", "photos");
const FILL_H = 0.76;
const FILL_W = 0.74;
const CENTRE_Y = 0.52;
const PORTRAIT = [640, 1080, 1600];
const SCENE = [960, 1440, 2048];

interface Shot {
  kind: "hero" | "angle" | "detail" | "scene" | "onbody";
  file: string;
  alt: string;
}
const manifest = JSON.parse(readFileSync(join(root, "src", "data", "photos.json"), "utf8")) as {
  base: string;
  products: Record<string, Shot[]>;
  editorial: Record<string, Editorial>;
};
interface Editorial {
  file: string;
  ratio: string;
  alt: string;
  product?: string;
}
const RATIOS: Record<string, number> = { "4:5": 5 / 4, "1:1": 1, "3:2": 2 / 3, "16:9": 9 / 16 };

async function fetchShot(file: string): Promise<Buffer> {
  if (existsSync(join(local, file))) return readFileSync(join(local, file));
  mkdirSync(cache, { recursive: true });
  const p = join(cache, file);
  if (existsSync(p)) return readFileSync(p);
  const res = await fetch(manifest.base + file);
  if (!res.ok) throw new Error(`download failed ${res.status} ${file}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(p, buf);
  return buf;
}

/** Bounding box of whatever differs from the border's median colour (the seamless backdrop). */
async function productBox(img: Buffer) {
  const meta = await sharp(img).metadata();
  const W = meta.width ?? 0;
  const H = meta.height ?? 0;
  const s = 4;
  const { data, info } = await sharp(img)
    .resize(Math.round(W / s), Math.round(H / s))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const at = (x: number, y: number) => {
    const i = (y * w + x) * 3;
    return [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
  };
  const border: number[][] = [];
  for (let x = 0; x < w; x++) border.push(at(x, 0), at(x, 1), at(x, h - 2), at(x, h - 1));
  for (let y = 0; y < h; y++) border.push(at(0, y), at(1, y), at(w - 2, y), at(w - 1, y));
  const median = (k: number) => {
    const v = border.map((c) => c[k] ?? 0).sort((a, b) => a - b);
    return v[Math.floor(v.length / 2)] ?? 0;
  };
  const bg = [median(0), median(1), median(2)];
  let x0 = w;
  let y0 = h;
  let x1 = 0;
  let y1 = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = at(x, y);
      const d = Math.hypot((p[0] ?? 0) - (bg[0] ?? 0), (p[1] ?? 0) - (bg[1] ?? 0), (p[2] ?? 0) - (bg[2] ?? 0));
      if (d > 38) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  return { W, H, x0: x0 * s, y0: y0 * s, x1: x1 * s, y1: y1 * s, bg };
}

const hex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

async function frame(img: Buffer, id: string, kind: string) {
  const b = await productBox(img);
  const bw = b.x1 - b.x0;
  const bh = b.y1 - b.y0;
  // A crop narrower than the smallest output width is widened to it (the product sits a little
  // smaller) rather than upscaled.
  const ch = Math.max(bh / FILL_H, (bw / FILL_W) * (5 / 4), ((PORTRAIT[0] ?? 0) * 5) / 4);
  const cw = (ch * 4) / 5;
  const left = (b.x0 + b.x1) / 2 - cw / 2;
  const top = (b.y0 + b.y1) / 2 - CENTRE_Y * ch;
  if (left < 0 || top < 0 || left + cw > b.W || top + ch > b.H) {
    throw new Error(`${id} ${kind}: too tight for the framing standard; regenerate with looser framing`);
  }
  const buf = await sharp(img)
    .extract({ left: Math.round(left), top: Math.round(top), width: Math.round(cw), height: Math.round(ch) })
    .toBuffer();
  return { buf, bg: hex(b.bg) };
}

type Meta = Record<string, { kind: string; alt: string; w: number; h: number; widths: number[] }[]>;
type EditorialMeta = Record<
  string,
  { alt: string; ratio: string; product?: string; w: number; h: number; widths: number[] }
>;

/** Widths from the ladder that the source can fill, plus the source's own width when it falls between rungs. */
function ladderFor(ladder: number[], srcW: number, label: string) {
  if (srcW < (ladder[0] ?? 0)) throw new Error(`${label}: source is ${srcW}px wide, below ${ladder[0]}`);
  const widths = ladder.filter((w) => w <= srcW);
  if (widths.at(-1) !== srcW && widths.length < ladder.length) widths.push(srcW);
  return widths;
}
const only = process.argv.slice(2);
const metaPath = join(root, "src", "data", "photo-meta.json");
const previous = only.length
  ? (JSON.parse(readFileSync(metaPath, "utf8")) as { backdrops: string[]; photos: Meta; editorial: EditorialMeta })
  : { backdrops: [], photos: {}, editorial: {} };
const meta: Meta = previous.photos;
const backdrops: string[] = previous.backdrops;
const editorial: EditorialMeta = previous.editorial ?? {};
for (const [id, shots] of Object.entries(manifest.products)) {
  if (only.length && !only.includes(id)) continue;
  mkdirSync(join(out, id), { recursive: true });
  meta[id] = [];
  for (const shot of shots) {
    let img = await fetchShot(shot.file);
    if (shot.kind === "hero" || shot.kind === "angle") {
      const f = await frame(img, id, shot.kind);
      img = f.buf;
      backdrops.push(f.bg);
    }
    const ladder = shot.kind === "scene" ? SCENE : PORTRAIT;
    const ratio = shot.kind === "scene" ? 2 / 3 : 5 / 4;
    const srcW = (await sharp(img).metadata()).width ?? 0;
    const widths = ladderFor(ladder, srcW, `${id} ${shot.kind}`);
    for (const w of widths) {
      await sharp(img)
        .resize(w, Math.round(w * ratio), { fit: "cover" })
        .webp({ quality: 80, effort: 5 })
        .toFile(join(out, id, `${shot.kind}-${w}.webp`));
    }
    const last = widths[widths.length - 1] ?? 0;
    meta[id].push({ kind: shot.kind, alt: shot.alt, w: last, h: Math.round(last * ratio), widths });
    console.log(`${id} ${shot.kind}: ${widths.join(", ")}`);
  }
}
mkdirSync(join(out, "editorial"), { recursive: true });
for (const [id, e] of Object.entries(manifest.editorial)) {
  if (only.length && !only.includes(id)) continue;
  const ratio = RATIOS[e.ratio];
  if (!ratio) throw new Error(`${id}: unknown ratio ${e.ratio}`);
  const img = await fetchShot(e.file);
  const { width: W = 0, height: H = 0 } = await sharp(img).metadata();
  // Centre crop to the stated ratio (Gemini delivers within a pixel of it, so this trims at most a sliver).
  const cw = Math.min(W, Math.round(H / ratio));
  const ch = Math.min(H, Math.round(cw * ratio));
  const cropped = await sharp(img)
    .extract({ left: Math.floor((W - cw) / 2), top: Math.floor((H - ch) / 2), width: cw, height: ch })
    .toBuffer();
  const widths = ladderFor(e.ratio === "4:5" || e.ratio === "1:1" ? PORTRAIT : SCENE, cw, id);
  for (const w of widths) {
    await sharp(cropped)
      .resize(w, Math.round(w * ratio), { fit: "cover" })
      .webp({ quality: 82, effort: 5 })
      .toFile(join(out, "editorial", `${id}-${w}.webp`));
  }
  const last = widths.at(-1) ?? 0;
  editorial[id] = { alt: e.alt, ratio: e.ratio, product: e.product, w: last, h: Math.round(last * ratio), widths };
  console.log(`${id}: ${widths.join(", ")}`);
}
writeFileSync(
  metaPath,
  `${JSON.stringify({ backdrops: [...new Set(backdrops)], photos: meta, editorial }, null, 2)}\n`,
);
console.log("backdrops", backdrops.join(" "));
