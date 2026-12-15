// The switcher between the demo stores (specs/demo-console/05-store-switcher.md), on the built stores.
// Needs both builds: pnpm --filter @agent-ready/storefront build && pnpm --filter @agent-ready/boutique build
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AXE_SOURCE, requireBuild, serveSite } from "./helpers";

let browser: Browser;
let base: string;
let close: () => Promise<void>;

beforeAll(async () => {
  requireBuild();
  ({ base, close } = await serveSite());
  browser = await chromium.launch();
}, 60_000);
afterAll(async () => {
  await browser?.close();
  await close?.();
});

describe("store switcher on Northfield", () => {
  it("links both stores, marks this one, and opens from the keyboard", async () => {
    const page = await browser.newPage();
    await page.goto(`${base}/products/nf-001`);
    const nav = page.locator("nav.demo-switch");
    await expect(nav.count()).resolves.toBe(1);
    const links = nav.locator("a");
    expect(await links.evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual(["/", "/s/sorrel-and-fig/"]);
    expect(await nav.locator('a[aria-current="page"]').getAttribute("href")).toBe("/");
    expect(await links.first().isVisible()).toBe(false);
    // A small notch that takes no room in the page, and opens out when the mouse reaches the top edge.
    expect(await nav.evaluate((n) => getComputedStyle(n).position)).toBe("fixed");
    const long = nav.locator(".demo-notch-long");
    await page.mouse.move(700, 400); // Playwright's pointer starts at (0, 0), on the top edge
    expect(await long.isVisible()).toBe(false);
    await page.mouse.move(700, 2);
    expect(await long.isVisible()).toBe(true);
    await page.mouse.move(700, 400);
    expect(await long.isVisible()).toBe(false);
    await nav.locator("summary").focus();
    await page.keyboard.press("Enter");
    expect(await links.nth(1).isVisible()).toBe(true);
    await page.evaluate(AXE_SOURCE); // through the devtools protocol, not as a page script (the CSP blocks those)
    const violations = await page.evaluate(async () => {
      const axe = (
        window as unknown as { axe: { run: (c: string, o: unknown) => Promise<{ violations: { id: string }[] }> } }
      ).axe;
      const r = await axe.run("nav.demo-switch", { runOnly: ["wcag2a", "wcag2aa", "wcag22aa"] });
      return r.violations.map((v) => v.id);
    });
    expect(violations).toEqual([]);
    await page.close();
  });
});

describe("store switcher on Sorrel & Fig (static build)", () => {
  const html = fileURLToPath(new URL("../../boutique/out/index.html", import.meta.url));
  it.skipIf(!existsSync(html))("links both stores and marks Sorrel & Fig as current", () => {
    const page = readFileSync(html, "utf8");
    const nav = page.slice(
      page.indexOf('<nav class="demo-switch"'),
      page.indexOf("</nav>", page.indexOf("demo-switch")),
    );
    expect(nav).toContain('href="/"');
    expect(nav).toContain('href="/s/sorrel-and-fig/" aria-current="page"');
    expect(nav).not.toMatch(/style="/);
  });
});
