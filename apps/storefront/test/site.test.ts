// The built storefront, served by the real server (spec 06, done criteria 1, 4, 5 and the security gate).
// Needs a build: pnpm --filter @agent-ready/storefront build. Run with: pnpm test:site
import { SECURITY_HEADERS } from "@agent-ready/server";
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AXE_SOURCE, requireBuild, routes, serveSite, watch } from "./helpers";

let browser: Browser;
let base: string;
let close: () => Promise<void>;
let callTool: Awaited<ReturnType<typeof serveSite>>["callTool"];

beforeAll(async () => {
  requireBuild();
  ({ base, close, callTool } = await serveSite());
  browser = await chromium.launch();
}, 60_000);
afterAll(async () => {
  await browser?.close();
  await close?.();
});

const PAGES = {
  home: "/",
  category: "/c/jackets",
  product: "/products/nf-001",
  "product without photography": "/products/nf-002",
  search: "/search?q=waterproof",
  connect: "/connect",
  "checkout without a basket": "/checkout",
  "how it works": "/how-it-works",
  "not found": "/no-such-page",
};

describe("storefront routes", () => {
  it("serves all 20 product pages", async () => {
    for (let i = 1; i <= 20; i++) {
      const id = `nf-${String(i).padStart(3, "0")}`;
      expect((await fetch(`${base}/products/${id}`)).status, id).toBe(200);
    }
  });

  it("sends the security headers on every route", async () => {
    const all = routes();
    expect(all.length).toBeGreaterThan(100);
    for (const { path, page } of [...all, { path: "/no-such-page", page: true }, { path: "/healthz", page: false }]) {
      const res = await fetch(base + path);
      await res.arrayBuffer();
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
        if (k !== "content-security-policy") expect(res.headers.get(k), `${path} ${k}`).toBe(v);
      }
      const csp = res.headers.get("content-security-policy") ?? "";
      expect(csp, path).not.toContain("unsafe-inline");
      expect(csp, path).not.toContain("unsafe-eval");
      expect(csp, path).toContain("frame-ancestors 'none'");
      if (page) expect(csp, path).toMatch(/script-src 'self'( 'sha256-[A-Za-z0-9+/=]+')+/);
      expect(res.headers.get("set-cookie"), path).toBeNull();
    }
  }, 60_000);
});

describe("in the browser", () => {
  for (const [name, path] of Object.entries(PAGES)) {
    it(`${name}: no CSP violations and no requests to other origins`, async () => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const w = await watch(page, base);
      await page.goto(base + path, { waitUntil: "networkidle" });
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(500);
      expect(await w.violations()).toEqual([]);
      expect(w.foreign).toEqual([]);
      await page.close();
    }, 30_000);
  }

  it("Try the MCP: opens, plays, answers a real call and closes, within the CSP", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const w = await watch(page, base);
    await page.goto(`${base}/`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Try the MCP" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Try the MCP" });
    await expect.poll(() => dialog.isVisible()).toBe(true);
    await page.getByRole("button", { name: /in stock in medium/ }).click();
    await expect
      .poll(() => page.locator(".answer").textContent(), { timeout: 10_000 })
      .toContain("Out of stock in size M");
    await page.keyboard.press("Escape");
    await expect
      .poll(() => page.evaluate(() => document.querySelector<HTMLDialogElement>("dialog.try")?.open), {
        timeout: 10_000,
      })
      .toBe(false);
    expect(await w.violations()).toEqual([]);
    expect(w.foreign).toEqual([]);
    await page.close();
  }, 30_000);

  it("Checkout: renders a basket built with the MCP tools, with the demo panel and no form fields", async () => {
    const basketOf = (r: Awaited<ReturnType<typeof callTool>>) =>
      (r.structuredContent as { basket: { basket_id: string } }).basket.basket_id;
    let id = basketOf(await callTool("create_basket", { ship_to_country: "GB" }));
    id = basketOf(await callTool("add_to_basket", { basket_id: id, sku: "NF-010-STD" }));
    id = basketOf(await callTool("add_to_basket", { basket_id: id, sku: "NF-017-STD", quantity: 2 }));
    id = basketOf(await callTool("add_to_basket", { basket_id: id, sku: "NF-015-STD" }));
    const checkout = await callTool("start_checkout", { basket_id: id });
    const link = new URL((checkout.structuredContent as { checkout_url: string }).checkout_url);

    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const w = await watch(page, base);
    await page.goto(`${base}${link.pathname}${link.search}`, { waitUntil: "networkidle" });
    await expect.poll(() => page.getByTestId("checkout-total").textContent()).toBe("355.95 GBP");
    const text = (await page.locator("main").textContent()) ?? "";
    for (const title of ["Bothy 2 Tent", "Brew Gas Canister 230g", "Lantern 400 Headtorch"]) {
      expect(text).toContain(title);
    }
    expect(await page.getByTestId("demo-panel").textContent()).toContain(
      "Demo store: no order is placed and no payment is taken.",
    );
    // No way to type personal or payment details.
    expect(await page.locator("main form, main input, main textarea, main select").count()).toBe(0);
    expect(await w.violations()).toEqual([]);
    expect(w.foreign).toEqual([]);

    await page.goto(`${base}/checkout?basket=not-a-basket`, { waitUntil: "networkidle" });
    await expect.poll(() => page.getByTestId("checkout-error").textContent()).toContain("not valid");
    await page.close();
  }, 30_000);

  for (const [name, path] of Object.entries(PAGES).slice(0, 7)) {
    it(`${name}: axe finds no serious or critical issues`, async () => {
      // Reduced motion: the WebGL scenes hold still, so axe reads a settled page (and runs fast without a GPU).
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
      await page.goto(base + path, { waitUntil: "networkidle" });
      await page.evaluate(AXE_SOURCE); // evaluated through the devtools protocol, not as a page script
      const issues = await page.evaluate(async () => {
        const axe = (
          window as unknown as {
            axe: {
              run: (
                o: unknown,
              ) => Promise<{ violations: { id: string; impact: string; nodes: { target: string[] }[] }[] }>;
            };
          }
        ).axe;
        const r = await axe.run({
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
        });
        return r.violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map(
            (v) =>
              `${v.impact} ${v.id}: ${v.nodes
                .map((n) => n.target.join(" "))
                .slice(0, 3)
                .join(", ")}`,
          );
      });
      expect(issues).toEqual([]);
      await page.close();
    }, 90_000);
  }
});
