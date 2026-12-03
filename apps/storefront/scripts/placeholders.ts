// Writes one honest placeholder per category for products not yet photographed:
// the shoot's backdrop, the site's category glyph, and the words "Photography to come".
// The catalogue's image_url points here for those products, so assistants' product cards show
// a real, same-origin image that says what it is. Run: node scripts/placeholders.ts
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const GLYPHS: Record<string, string> = {
  jackets: "M9 3c1.5 1 4.5 1 6 0l4 2.5 2 7-3 1-1-4V21H7V9.5l-1 4-3-1 2-7z",
  footwear: "M6 4h6l.6 7 7 2.6c1.4.5 2 1.6 2 3v.9H2.4l.6-4z",
  bags: "M7 6a5 5 0 0 1 10 0v1h2v14H5V7h2zM9 6v1h6V6a3 3 0 0 0-6 0z",
  camping: "M2 20 12 5l10 15zM12 5l-3 15h6z",
  accessories: "M12 3a6 6 0 0 1 6 6c0 4-6 12-6 12S6 13 6 9a6 6 0 0 1 6-6z",
};
const out = join(import.meta.dirname, "..", "public", "photos", "pending");
mkdirSync(out, { recursive: true });
for (const [category, d] of Object.entries(GLYPHS)) {
  // 4:5, the shoot's measured backdrop; the glyph in ink-2 at 60%; the label in Archivo-like sans
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
    <rect width="1080" height="1350" fill="#dadfda"/>
    <g transform="translate(360 455) scale(15)"><path d="${d}" fill="none" stroke="#4a544f" stroke-opacity=".6" stroke-width="1.1" stroke-linejoin="round"/></g>
    <text x="540" y="1010" text-anchor="middle" font-family="Archivo, Helvetica, Arial, sans-serif" font-size="44" font-weight="600" fill="#4a544f">Photography to come</text>
  </svg>`;
  await sharp(Buffer.from(svg))
    .webp({ quality: 82 })
    .toFile(join(out, `${category}.webp`));
}
console.log(`wrote ${Object.keys(GLYPHS).length} placeholders to public/photos/pending/`);
