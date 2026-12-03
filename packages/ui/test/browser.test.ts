// Runs the built resources in Chromium inside the local preview host.
// Covers done criteria 4 (axe) and 6 (no network requests other than images).
import { readFileSync } from "node:fs";
import type { Server } from "node:http";
import { createRequire } from "node:module";
import { type Browser, chromium, type Frame, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildUi, DIST_DIR } from "../src/build";
import { startPreviewServer } from "../src/preview-server";

const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

let browser: Browser;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  await buildUi();
  ({ url: baseUrl, server } = await startPreviewServer(DIST_DIR));
  browser = await chromium.launch();
}, 60_000);

afterAll(async () => {
  await browser?.close();
  server?.close();
});

async function openPreview(query = ""): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  // The fixture's image host never resolves; fail fast instead of waiting on DNS.
  await page.route("https://dry-water-8759.fly.dev/**", (route) => route.abort("namenotresolved"));
  await page.goto(`${baseUrl}/preview/?${query}`);
  await page.locator('#list-slot[data-ready="true"]').waitFor();
  await page.locator('#card-slot[data-ready="true"]').waitFor();
  for (const slot of ["#list-slot", "#card-slot"]) {
    await page.frameLocator(`${slot} iframe`).locator("#app:not([aria-busy])").waitFor();
  }
  return page;
}

function resourceFrame(page: Page, file: string): Frame {
  const frame = page.frames().find((f) => f.url().endsWith(`/${file}`));
  if (!frame) throw new Error(`no frame for ${file}`);
  return frame;
}

interface AxeViolation {
  id: string;
  impact: string | null;
  help: string;
  nodes: { target: string[] }[];
}

async function axe(frame: Frame): Promise<AxeViolation[]> {
  await frame.evaluate(AXE_SOURCE);
  const result = await frame.evaluate(async () => {
    // biome-ignore lint/suspicious/noExplicitAny: axe is injected at runtime
    const r = await (globalThis as any).axe.run(document, { iframes: false });
    return r.violations as AxeViolation[];
  });
  return result.filter((v) => v.impact === "serious" || v.impact === "critical");
}

describe("preview page in Chromium", () => {
  for (const theme of ["light", "dark"] as const) {
    it(`has no serious or critical axe violations (${theme} theme)`, async () => {
      const page = await openPreview(`theme=${theme}`);
      const frames = [
        page.mainFrame(),
        resourceFrame(page, "product-list.html"),
        resourceFrame(page, "product-card.html"),
      ];
      for (const frame of frames) {
        const violations = await axe(frame);
        expect(violations, `${frame.url()}: ${JSON.stringify(violations, null, 2)}`).toEqual([]);
      }
      await page.close();
    }, 60_000);
  }

  it("resource bundles make no network requests other than images", async () => {
    const page = await browser.newPage();
    const requests: { url: string; type: string; frame: string }[] = [];
    page.on("request", (req) => {
      let frame = "";
      try {
        frame = req.frame().url();
      } catch {
        // service-worker or detached frame requests have no frame
      }
      requests.push({ url: req.url(), type: req.resourceType(), frame });
    });
    await page.route("https://dry-water-8759.fly.dev/**", (route) => route.abort("namenotresolved"));
    await page.goto(`${baseUrl}/preview/`);
    for (const slot of ["#list-slot", "#card-slot"]) {
      await page.locator(`${slot}[data-ready="true"]`).waitFor();
      await page.frameLocator(`${slot} iframe`).locator("#app:not([aria-busy])").waitFor();
    }
    // Exercise the follow-up action too, so tool calls are covered.
    const card = page.frameLocator("#card-slot iframe");
    await card.getByRole("button", { name: "Check availability" }).click();
    await card.locator("#availability-result p").waitFor();

    const isResource = (url: string) => /\/product-(list|card)\.html$/.test(url);
    const fromResources = requests.filter((r) => isResource(r.frame));
    // The host loading the resource document itself is the only non-image request allowed.
    const offending = fromResources.filter((r) => r.type !== "image" && !(r.type === "document" && isResource(r.url)));
    expect(offending).toEqual([]);
    expect(fromResources.some((r) => r.type === "image")).toBe(true);
    await page.close();
  }, 60_000);

  it("check availability goes through the host bridge to check_availability", async () => {
    const page = await openPreview();
    const card = page.frameLocator("#card-slot iframe");
    await card.getByLabel("Ship to").selectOption("US");
    await card.getByText("Large", { exact: true }).click();
    await card.getByLabel("Quantity").fill("2");
    await card.getByRole("button", { name: "Check availability" }).click();
    await expect.poll(() => card.locator("#availability-result").textContent()).toContain("177.99 USD");
    await expect
      .poll(() => page.locator("#bridge-log").textContent())
      .toContain('tools/call → check_availability {"sku":"NF-001-L","quantity":2,"ship_to_country":"US"}');
    await page.close();
  }, 60_000);

  it("is keyboard operable and routes store links through the host", async () => {
    const page = await openPreview();
    const card = resourceFrame(page, "product-card.html");
    await card.focus("#variant-NF-001-S");
    await page.keyboard.press("ArrowDown");
    // Medium is out of stock but still selectable for display; arrow keys move the radio group.
    expect(await card.locator('input[name="variant"]:checked').getAttribute("value")).toBe("NF-001-M");
    expect(await card.locator("#selected").textContent()).toContain("Out of stock");

    const list = page.frameLocator("#list-slot iframe");
    await list
      .getByRole("link", { name: /^View on store: Fellside Waterproof Jacket \(/ })
      .first()
      .press("Enter");
    await expect
      .poll(() => page.locator("#bridge-log").textContent())
      .toContain("openLink → https://dry-water-8759.fly.dev/products/nf-001");
    await page.close();
  }, 60_000);

  it("drops transitions when the shopper prefers reduced motion", async () => {
    const durations = async (reducedMotion: "reduce" | "no-preference") => {
      const page = await browser.newPage();
      await page.emulateMedia({ reducedMotion });
      await page.route("https://dry-water-8759.fly.dev/**", (route) => route.abort("namenotresolved"));
      await page.goto(`${baseUrl}/preview/?view=card`);
      const card = page.frameLocator("#card-slot iframe");
      await card.locator("#app:not([aria-busy])").waitFor();
      const values = await card
        .locator(".button, .store-link")
        .evaluateAll((els) => els.map((el) => getComputedStyle(el).transitionDuration));
      await page.close();
      return values;
    };
    const reduced = await durations("reduce");
    expect(reduced.length).toBeGreaterThan(0);
    expect(reduced.every((d) => d.split(",").every((part) => part.trim() === "0s"))).toBe(true);
    expect((await durations("no-preference")).some((d) => d.includes("0.12s"))).toBe(true);
  }, 60_000);

  it("shows a tool error sent as JSON text content", async () => {
    const page = await browser.newPage();
    await page.route("https://dry-water-8759.fly.dev/**", (route) => route.abort("namenotresolved"));
    await page.goto(`${baseUrl}/preview/?view=card&product=nf-999`);
    const card = page.frameLocator("#card-slot iframe");
    await expect.poll(() => card.getByRole("alert").textContent()).toBe("No product with id nf-999.");
    await page.close();
  }, 60_000);

  it("replaces unreachable product images with a labelled placeholder", async () => {
    const page = await openPreview();
    const list = page.frameLocator("#list-slot iframe");
    await expect.poll(() => list.locator("img").count()).toBe(0);
    await expect(list.getByRole("img", { name: "Fellside Waterproof Jacket", exact: true }).count()).resolves.toBe(1);
    await page.close();
  }, 60_000);
});
