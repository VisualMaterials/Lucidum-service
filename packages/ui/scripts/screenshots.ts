// Preview screenshots (local mock host, not a real Claude/ChatGPT response).
// Writes PNGs at 2x device scale; each is cropped to one resource's iframe.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium, type FrameLocator } from "playwright";
import { buildUi, DIST_DIR } from "../src/build.ts";
import { startPreviewServer } from "../src/preview-server.ts";

const OUT = join(import.meta.dirname, "../screenshots");
interface Shot {
  name: string;
  query: string;
  slot: "#list-slot" | "#card-slot" | "#basket-slot";
  /** Clicks and typing inside the resource before the screenshot. */
  act?: (frame: FrameLocator) => Promise<void>;
}

const VIEW = { "#list-slot": "list", "#card-slot": "card", "#basket-slot": "basket" } as const;

const SHOTS: Shot[] = [
  { name: "product-list-light", query: "theme=light&limit=6", slot: "#list-slot" },
  { name: "product-list-dark", query: "theme=dark&limit=6", slot: "#list-slot" },
  { name: "product-card-light", query: "theme=light&product=nf-001", slot: "#card-slot" },
  { name: "product-card-dark", query: "theme=dark&product=nf-005", slot: "#card-slot" },
  {
    name: "product-card-availability",
    query: "theme=light&product=nf-001",
    slot: "#card-slot",
    act: async (frame) => {
      await frame.getByRole("button", { name: "Check availability" }).click();
      await frame.locator("#availability-result p").waitFor();
    },
  },
  // Spec 06 states. Phase 2 tools are preview mocks until specs 02 to 04 merge.
  {
    name: "compare-2-light",
    query: "theme=light&limit=6",
    slot: "#list-slot",
    act: async (frame) => {
      await frame.getByRole("checkbox").nth(0).check();
      await frame.getByRole("checkbox").nth(3).check();
      await frame.getByRole("button", { name: "Compare 2" }).click();
      await frame.locator(".compare-table").waitFor();
      await frame.locator(".compare:not([aria-busy])").waitFor();
    },
  },
  {
    name: "compare-3-dark",
    query: "theme=dark&compare=nf-012,nf-013,nf-010",
    slot: "#list-slot",
    act: async (frame) => {
      await frame.locator(".compare:not([aria-busy])").waitFor();
    },
  },
  {
    name: "card-size-found",
    query: "theme=light&product=nf-005",
    slot: "#card-slot",
    act: async (frame) => {
      await frame.getByLabel("Your usual UK size").fill("9");
      await frame.getByRole("button", { name: "Find my size" }).click();
      await frame.getByRole("button", { name: "Choose UK 10" }).click();
      await frame.getByRole("button", { name: "Add to basket" }).click();
      await frame.locator("#basket-result p").first().waitFor();
    },
  },
  {
    name: "card-size-needs-measurement",
    query: "theme=light&product=nf-009",
    slot: "#card-slot",
    act: async (frame) => {
      await frame.getByLabel("Your usual UK size").fill("10");
      await frame.getByRole("button", { name: "Find my size" }).click();
      await frame.getByLabel("Back length (cm)").waitFor();
    },
  },
  {
    name: "basket-under-budget",
    query: "theme=light",
    slot: "#basket-slot",
    act: async (frame) => {
      await frame.getByLabel("Budget (GBP)").fill("800");
      await frame.getByRole("button", { name: "Check budget" }).click();
      await frame.locator(".budget-under").waitFor();
    },
  },
  {
    name: "basket-over-budget",
    query: "theme=light",
    slot: "#basket-slot",
    act: async (frame) => {
      await frame.getByLabel("Budget (GBP)").fill("600");
      await frame.getByRole("button", { name: "Check budget" }).click();
      await frame.locator("[data-swap]").first().waitFor();
    },
  },
  { name: "basket-warnings-dark", query: "theme=dark&basket=warnings", slot: "#basket-slot" },
  { name: "basket-expired", query: "theme=light&basket=expired", slot: "#basket-slot" },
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
    await page.goto(`${url}/preview/?${shot.query}&layout=single&view=${VIEW[shot.slot]}`);
    await page.locator(`${shot.slot}[data-ready="true"]`).waitFor();
    const frame = page.frameLocator(`${shot.slot} iframe`);
    await frame.locator("#app:not([aria-busy])").waitFor();
    await shot.act?.(frame);
    await page.waitForTimeout(300); // let the iframe settle to its reported height
    await page.locator(`${shot.slot} iframe`).screenshot({ path: join(OUT, `${shot.name}.png`) });
    await page.close();
    console.log(`wrote screenshots/${shot.name}.png`);
  }
} finally {
  await browser.close();
  server.close();
}
