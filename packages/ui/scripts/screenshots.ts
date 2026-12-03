// Preview screenshots (local mock host, not a real Claude/ChatGPT response).
// Writes PNGs at 2x device scale; each is cropped to one resource's iframe.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { buildUi, DIST_DIR } from "../src/build.ts";
import { startPreviewServer } from "../src/preview-server.ts";

const OUT = join(import.meta.dirname, "../screenshots");
const SHOTS = [
  { name: "product-list-light", query: "theme=light&limit=6", slot: "#list-slot" },
  { name: "product-list-dark", query: "theme=dark&limit=6", slot: "#list-slot" },
  { name: "product-card-light", query: "theme=light&product=nf-001", slot: "#card-slot" },
  { name: "product-card-dark", query: "theme=dark&product=nf-005", slot: "#card-slot" },
  { name: "product-card-availability", query: "theme=light&product=nf-001", slot: "#card-slot", check: true },
];

await buildUi();
await mkdir(OUT, { recursive: true });
const { url, server } = await startPreviewServer(DIST_DIR);
const browser = await chromium.launch();
try {
  for (const shot of SHOTS) {
    // 1040px CSS wide slot at 2x → over 1000px in the PNG even if a host scales it down.
    const page = await browser.newPage({ viewport: { width: 1100, height: 1200 }, deviceScaleFactor: 2 });
    await page.route("https://dry-water-8759.fly.dev/**", (route) => route.abort());
    await page.goto(`${url}/preview/?${shot.query}&layout=single&view=${shot.slot === "#list-slot" ? "list" : "card"}`);
    await page.locator(`${shot.slot}[data-ready="true"]`).waitFor();
    const frame = page.frameLocator(`${shot.slot} iframe`);
    await frame.locator("#app:not([aria-busy])").waitFor();
    if (shot.check) {
      await frame.getByRole("button", { name: "Check availability" }).click();
      await frame.locator("#availability-result p").waitFor();
    }
    await page.waitForTimeout(300); // let the iframe settle to its reported height
    await page.locator(`${shot.slot} iframe`).screenshot({ path: join(OUT, `${shot.name}.png`) });
    await page.close();
    console.log(`wrote screenshots/${shot.name}.png`);
  }
} finally {
  await browser.close();
  server.close();
}
