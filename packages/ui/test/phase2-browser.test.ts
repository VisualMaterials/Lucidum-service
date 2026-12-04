// Spec 06 views in Chromium inside the preview host: the bridge call each
// button makes (tool name and arguments), every new state, axe and keyboard.
import { readFileSync } from "node:fs";
import type { Server } from "node:http";
import { createRequire } from "node:module";
import { type Browser, chromium, type FrameLocator, type Page } from "playwright";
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

const SLOTS = { list: "#list-slot", card: "#card-slot", basket: "#basket-slot" } as const;

async function open(
  view: keyof typeof SLOTS,
  query = "",
  theme = "light",
): Promise<{ page: Page; frame: FrameLocator }> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  await page.route("https://dry-water-8759.fly.dev/**", (route) => route.abort("namenotresolved"));
  await page.goto(`${baseUrl}/preview/?view=${view}&theme=${theme}&${query}`);
  await page.locator(`${SLOTS[view]}[data-ready="true"]`).waitFor();
  const frame = page.frameLocator(`${SLOTS[view]} iframe`);
  await frame.locator("#app:not([aria-busy])").waitFor();
  return { page, frame };
}

const bridgeLog = (page: Page) => page.locator("#bridge-log").textContent();
const expectLog = (page: Page, text: string) => expect.poll(() => bridgeLog(page)).toContain(text);

async function axe(page: Page, file: string) {
  const frame = page.frames().find((f) => f.url().endsWith(`/${file}`));
  if (!frame) throw new Error(`no frame for ${file}`);
  await frame.evaluate(AXE_SOURCE);
  const violations = await frame.evaluate(async () => {
    // biome-ignore lint/suspicious/noExplicitAny: axe is injected at runtime
    const r = await (globalThis as any).axe.run(document, { iframes: false });
    return r.violations as { id: string; impact: string | null; nodes: { target: string[] }[] }[];
  });
  return violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

describe("compare (product list)", () => {
  it("ticks 2 products, opens the table full screen with get_product calls, asks, and goes back", async () => {
    const { page, frame } = await open("list");
    const compare = frame.getByRole("button", { name: /^Compare/ });
    await expect(compare.isDisabled()).resolves.toBe(true);
    await frame.getByRole("checkbox", { name: "Compare Fellside Waterproof Jacket", exact: true }).check();
    await frame.getByRole("checkbox", { name: "Compare Fellside Waterproof Jacket (Men's)" }).check();
    await compare.click();
    await expectLog(page, "ui/request-display-mode → fullscreen (now fullscreen)");
    await expectLog(page, 'tools/call → get_product {"id":"nf-001"}');
    await expectLog(page, 'tools/call → get_product {"id":"nf-002"}');
    await expectLog(page, 'tools/call → get_shipping_options {"sku":"NF-001-S","ship_to_country":"GB"}');
    await expect.poll(() => frame.locator(".compare-table").textContent()).toContain("Waterproof rating (mm)");
    await frame.getByRole("button", { name: "Ask about these" }).click();
    await expectLog(
      page,
      "ui/message → Compare Fellside Waterproof Jacket (nf-001) and Fellside Waterproof Jacket (Men's) (nf-002). Which suits me best, and why?",
    );
    await expect.poll(() => frame.locator("#compare-status").textContent()).toBe("Sent to the conversation.");
    await frame.getByRole("button", { name: "Back to results" }).click();
    await expectLog(page, "ui/request-display-mode → inline (now inline)");
    // Ticks survive the round trip.
    await expect(frame.getByRole("button", { name: "Compare 2" }).isEnabled()).resolves.toBe(true);
    await page.close();
  }, 60_000);

  it("caps ticks at 3 and compares 3", async () => {
    const { page, frame } = await open("list");
    const boxes = frame.getByRole("checkbox");
    for (const i of [0, 1, 2]) await boxes.nth(i).check();
    await expect(boxes.nth(3).isDisabled()).resolves.toBe(true);
    await frame.getByRole("button", { name: "Compare 3" }).click();
    await expect.poll(() => frame.locator('.compare-table th[scope="col"]').count()).toBe(3);
    await expect.poll(() => frame.getByRole("heading", { name: "Comparing 3 products" }).count()).toBe(1);
    await page.close();
  }, 60_000);

  it("opens when the assistant calls the show_compare app tool", async () => {
    const { page, frame } = await open("list", "compare=nf-010,nf-011");
    await expectLog(page, 'app tool → show_compare {"ids":["nf-010","nf-011"]}');
    await expect.poll(() => frame.locator(".compare-table").textContent()).toContain("Berth");
    expect(await frame.locator(".compare-table").textContent()).toContain("290.00 GBP");
    await page.close();
  }, 60_000);

  it("works on a host without messages or full screen: no ask button, stays inline", async () => {
    const { page, frame } = await open("list", "host=basic&compare=nf-010,nf-011");
    await expect.poll(() => frame.locator(".compare-table").textContent()).toContain("Berth");
    expect(await frame.getByRole("button", { name: "Ask about these" }).count()).toBe(0);
    expect(await bridgeLog(page)).not.toContain("request-display-mode");
    await page.close();
  }, 60_000);

  it("is keyboard operable: Space ticks, Enter compares", async () => {
    const { page, frame } = await open("list");
    await frame.getByRole("checkbox").nth(0).focus();
    await page.keyboard.press("Space");
    await frame.getByRole("checkbox").nth(1).focus();
    await page.keyboard.press("Space");
    await frame.getByRole("button", { name: "Compare 2" }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => frame.locator(".compare-table").count()).toBe(1);
    // Focus moves to the table heading so screen readers announce the change.
    await expect.poll(() => frame.locator(":focus").getAttribute("id")).toBe("compare-heading");
    await page.close();
  }, 60_000);
});

describe("product card additions", () => {
  it("shows arrival dates and the cut-off from get_shipping_options, and refreshes on size change", async () => {
    const { page, frame } = await open("card", "product=nf-005");
    await expectLog(page, 'tools/call → get_shipping_options {"sku":"NF-005-UK7","ship_to_country":"GB"}');
    await expect.poll(() => frame.locator("#shipping").textContent()).toMatch(/Arrives \w{3} \d+ \w{3}/);
    await frame.getByText("UK 9", { exact: true }).click();
    await expectLog(page, 'tools/call → get_shipping_options {"sku":"NF-005-UK9","ship_to_country":"GB"}');
    await page.close();
  }, 60_000);

  it("Find my size calls recommend_size and can choose the recommended size", async () => {
    const { page, frame } = await open("card", "product=nf-005");
    await frame.getByLabel("Your usual UK size").fill("9");
    await frame.getByRole("button", { name: "Find my size" }).click();
    await expectLog(page, 'tools/call → recommend_size {"product_id":"nf-005","usual_uk_size":"9"}');
    await expect.poll(() => frame.locator("#size-result").textContent()).toContain("Runs about half a size small");
    await frame.getByRole("button", { name: "Choose UK 10" }).click();
    expect(await frame.locator('input[name="variant"]:checked').getAttribute("value")).toBe("NF-005-UK10");
    await page.close();
  }, 60_000);

  it("Find my size asks for the measurement needed and sends it", async () => {
    const { page, frame } = await open("card", "product=nf-009");
    await frame.getByLabel("Your usual UK size").fill("10");
    await frame.getByLabel("Your usual UK size").press("Enter");
    await expect.poll(() => frame.locator("#size-result").textContent()).toContain("I need your back length");
    await frame.getByLabel("Back length (cm)").fill("44");
    await frame.getByRole("button", { name: "Use my measurements" }).click();
    await expectLog(
      page,
      'tools/call → recommend_size {"product_id":"nf-009","usual_uk_size":"10","measurements":{"torso_cm":44}}',
    );
    await expect.poll(() => frame.locator("#size-result").textContent()).toContain("S/M");
    await page.close();
  }, 60_000);

  it("Add to basket creates a basket, adds the SKU and tells the assistant the basket id", async () => {
    const { page, frame } = await open("card", "product=nf-010");
    await frame.getByRole("button", { name: "Add to basket" }).click();
    await expectLog(page, 'tools/call → create_basket {"ship_to_country":"GB"}');
    await expectLog(page, 'tools/call → add_to_basket {"basket_id":"mock-basket-1","sku":"NF-010-STD","quantity":1}');
    await expectLog(page, "ui/update-model-context → The shopper added 1 × Bothy 2 Tent, Standard (NF-010-STD)");
    await expectLog(page, "Latest basket_id: mock-basket-2");
    await expect.poll(() => frame.locator("#basket-result").textContent()).toContain("Added Bothy 2 Tent, Standard");
    // A second add reuses the same basket.
    await frame.getByRole("button", { name: "Add to basket" }).click();
    await expectLog(page, 'tools/call → add_to_basket {"basket_id":"mock-basket-2","sku":"NF-010-STD","quantity":1}');
    expect((await bridgeLog(page))?.match(/create_basket/g)).toHaveLength(1);
    await page.close();
  }, 60_000);
});

describe("basket view", () => {
  it("changes a quantity with update_basket_line and removes a line with quantity 0", async () => {
    const { page, frame } = await open("basket");
    const qty = frame.getByLabel("Quantity of Brew Gas Canister 230g, Standard");
    await qty.fill("4");
    await qty.press("Tab");
    await expectLog(
      page,
      'tools/call → update_basket_line {"basket_id":"mock-basket-1","sku":"NF-017-STD","quantity":4}',
    );
    await expect.poll(() => frame.locator("#basket-status").textContent()).toContain("quantity 4");
    await expectLog(
      page,
      "ui/update-model-context → The shopper set Brew Gas Canister 230g, Standard (NF-017-STD) to quantity 4",
    );
    await frame.getByRole("button", { name: "Remove Bothy 2 Tent, Standard" }).click();
    await expectLog(
      page,
      'tools/call → update_basket_line {"basket_id":"mock-basket-2","sku":"NF-010-STD","quantity":0}',
    );
    await expect.poll(() => frame.getByRole("heading", { name: "Shelter" }).count()).toBe(0);
    await page.close();
  }, 60_000);

  it("under budget: says how much is spare", async () => {
    const { page, frame } = await open("basket");
    await frame.getByLabel("Budget (GBP)").fill("800");
    await frame.getByRole("button", { name: "Check budget" }).click();
    await expect
      .poll(() => frame.locator("#budget-result").textContent())
      .toMatch(/Within budget: .*129\.05 GBP to spare/);
    await page.close();
  }, 60_000);

  it("over budget: finds a cheaper in-stock option for the dearest role and swaps it in", async () => {
    const { page, frame } = await open("basket");
    await frame.getByLabel("Budget (GBP)").fill("600");
    await frame.getByLabel("Budget (GBP)").press("Enter");
    await expect.poll(() => frame.locator("#budget-result").textContent()).toContain("Over budget by 70.95 GBP");
    await expectLog(page, 'tools/call → get_product {"id":"nf-012"}');
    await expectLog(
      page,
      'tools/call → search_products {"query":"camping","filters":{"kit_role":"sleep","in_stock_only":true,"ship_to_country":"GB","currency":"GBP","max_price":180},"limit":20}',
    );
    const swap = frame.getByRole("button", {
      name: "Swap Hearth -5 Sleeping Bag for Hearth Synthetic Sleeping Bag, Regular",
    });
    await swap.waitFor();
    await swap.click();
    await expectLog(page, 'tools/call → add_to_basket {"basket_id":"mock-basket-1","sku":"NF-013-REG","quantity":2}');
    await expectLog(
      page,
      'tools/call → update_basket_line {"basket_id":"mock-basket-2","sku":"NF-012-REG","quantity":0}',
    );
    await expect.poll(() => frame.locator("#budget-result").textContent()).toContain("Within budget");
    await page.close();
  }, 60_000);

  it("Go to checkout calls start_checkout and opens the link through the host", async () => {
    const { page, frame } = await open("basket");
    await frame.getByRole("button", { name: "Go to checkout" }).click();
    await expectLog(page, 'tools/call → start_checkout {"basket_id":"mock-basket-1"}');
    await expectLog(page, "openLink → https://dry-water-8759.fly.dev/checkout?basket=mock-basket-1");
    await expect.poll(() => frame.locator("#basket-status").textContent()).toContain("no payment is taken");
    await page.close();
  }, 60_000);

  it("shows warnings", async () => {
    const { page, frame } = await open("basket", "basket=warnings");
    const text = await frame.locator(".basket").textContent();
    expect(text).toContain("out of stock");
    expect(text).toContain("Only 2 of Bothy 2 Tent left");
    expect(text).toContain("may not arrive by");
    await page.close();
  }, 60_000);

  it("explains an expired basket", async () => {
    const { page, frame } = await open("basket", "basket=expired");
    await expect.poll(() => frame.getByRole("alert").textContent()).toContain("This basket has expired");
    await page.close();
  }, 60_000);
});

describe("accessibility of the new states (axe: no serious or critical issues)", () => {
  for (const theme of ["light", "dark"]) {
    it(`compare table, card with size answer, basket over budget (${theme})`, async () => {
      const list = await open("list", "compare=nf-012,nf-013,nf-010", theme);
      await expect.poll(() => list.frame.locator(".compare-table").textContent()).toContain("Berth");
      expect(await axe(list.page, "product-list.html")).toEqual([]);
      await list.page.close();

      const card = await open("card", "product=nf-005", theme);
      await card.frame.getByLabel("Your usual UK size").fill("9");
      await card.frame.getByRole("button", { name: "Find my size" }).click();
      await card.frame.getByRole("button", { name: "Choose UK 10" }).waitFor();
      await card.frame.getByRole("button", { name: "Add to basket" }).click();
      await card.frame.locator("#basket-result p").first().waitFor();
      expect(await axe(card.page, "product-card.html")).toEqual([]);
      await card.page.close();

      const basket = await open("basket", "", theme);
      await basket.frame.getByLabel("Budget (GBP)").fill("600");
      await basket.frame.getByRole("button", { name: "Check budget" }).click();
      await basket.frame.locator("[data-swap]").first().waitFor();
      expect(await axe(basket.page, "basket.html")).toEqual([]);
      await basket.page.close();

      const warned = await open("basket", "basket=warnings", theme);
      expect(await axe(warned.page, "basket.html")).toEqual([]);
      await warned.page.close();
    }, 90_000);
  }
});
