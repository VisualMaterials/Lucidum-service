// The built storefront, served by the real server (spec 06, done criteria 1, 4, 5 and the security gate).
// Needs a build: pnpm --filter @agent-ready/storefront build. Run with: pnpm test:site
import { SECURITY_HEADERS } from "@agent-ready/server";
import { type Browser, chromium, type Page } from "playwright";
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
  account: "/account",
  "field note": "/field-notes/packing-for-a-wet-weekend",
  "not found": "/no-such-page",
};

describe("storefront routes", () => {
  it("serves all 20 product pages", async () => {
    for (let i = 1; i <= 20; i++) {
      const id = `nf-${String(i).padStart(3, "0")}`;
      expect((await fetch(`${base}/products/${id}`)).status, id).toBe(200);
    }
  });

  it("preloads no image a page doesn't show", async () => {
    const preloads = async (path: string) =>
      (await (await fetch(base + path)).text()).match(/<link rel="preload" as="image"[^>]*>/g) ?? [];
    expect(await preloads("/connect")).toEqual([]);
    // A product page preloads its first gallery photo, not the zoom dialog's full-size one.
    const product = await preloads("/products/nf-001");
    expect(product).toHaveLength(1);
    expect(product[0]).toContain('fetchPriority="high"');
  });

  it("keeps three.js out of every page's first load: the hero and the film import it when they run", async () => {
    for (const path of ["/", "/c/jackets", "/products/nf-001"]) {
      const html = await (await fetch(base + path)).text();
      const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1] ?? "");
      expect(scripts.length, path).toBeGreaterThan(0);
      for (const src of scripts) {
        expect(await (await fetch(base + src)).text(), `${path} ${src}`).not.toContain("WebGLRenderer");
      }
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

  it("Ask (Try the MCP): opens from the header, plays, answers a real call and closes, within the CSP", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const w = await watch(page, base);
    await page.goto(`${base}/`, { waitUntil: "networkidle" });
    await page.locator("header").getByRole("button", { name: "Ask", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Try the MCP" });
    await expect.poll(() => dialog.isVisible()).toBe(true);
    await dialog.getByRole("button", { name: /in stock in medium/ }).click();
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

  it("Menu: a modal panel listing every category and product from the catalogue; Escape returns focus", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const w = await watch(page, base);
    await page.goto(`${base}/c/jackets`, { waitUntil: "networkidle" });
    const opener = page.locator("header").getByRole("button", { name: "Menu" });
    await opener.click();
    const menu = page.locator("dialog.menu");
    await expect.poll(() => menu.evaluate((d: HTMLDialogElement) => d.open)).toBe(true);
    const panes = menu.getByRole("navigation", { name: "Shop by category" }).first();
    for (const name of ["Jackets", "Footwear", "Packs", "Camping", "Accessories"]) {
      expect(await panes.getByRole("link", { name: new RegExp(`^${name}`) }).count(), name).toBe(1);
    }
    // the products shown are the catalogue's, and change with the category in focus
    expect(await panes.getByRole("link", { name: "Drover Insulated Parka" }).count()).toBe(1);
    await panes.getByRole("link", { name: /^Camping/ }).focus();
    expect(await panes.getByRole("link", { name: "Bothy 2 Tent" }).count()).toBe(1);
    await page.keyboard.press("Escape");
    await expect.poll(() => menu.evaluate((d: HTMLDialogElement) => d.open)).toBe(false);
    expect(await opener.evaluate((el) => el === document.activeElement)).toBe(true);
    expect(await w.violations()).toEqual([]);
    await page.close();
  }, 30_000);

  it("Announcement strip: states a delivery fact from the catalogue and stays hidden for the session", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`${base}/`, { waitUntil: "networkidle" });
    const strip = page.getByRole("complementary", { name: "Delivery" });
    await expect.poll(() => strip.textContent()).toMatch(/by next-day delivery/);
    await strip.getByRole("button", { name: "Hide this message" }).click();
    expect(await strip.count()).toBe(0);
    await page.goto(`${base}/c/footwear`, { waitUntil: "networkidle" });
    expect(await page.getByRole("complementary", { name: "Delivery" }).count()).toBe(0);
    // another market gets its own window
    const de = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await de.goto(`${base}/?m=DE`, { waitUntil: "networkidle" });
    await expect
      .poll(() => de.getByRole("complementary", { name: "Delivery" }).textContent())
      .toContain("Delivery to Germany in 4 to 7 working days.");
    await de.close();
    await page.close();
  }, 30_000);

  it("Header search and the 404 search both go to the search page", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`${base}/no-such-page`, { waitUntil: "networkidle" });
    await page.getByRole("searchbox", { name: "Search the store" }).last().fill("tent");
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/search\?q=tent/);
    await page.locator("header").getByRole("searchbox").fill("boot");
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/search\?q=boot/);
    await page.close();
  }, 30_000);

  it("Collection: filters by size and price, keeps the view in the URL, and sorts", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const w = await watch(page, base);
    await page.goto(`${base}/c/jackets`, { waitUntil: "networkidle" });
    const names = () => page.locator(".shop-grid .pc-name").allTextContents();
    expect(await names()).toHaveLength(4);
    await page.getByRole("button", { name: "Filter" }).click();
    const drawer = page.getByRole("dialog", { name: "Filter" });
    await drawer.getByRole("button", { name: "M", exact: true }).click();
    await drawer.getByRole("radio", { name: /Up to 150 GBP/ }).check();
    await expect
      .poll(() => drawer.getByRole("button", { name: /^Show \d+ products?$/ }).textContent())
      .toBe("Show 2 products");
    await drawer.getByRole("button", { name: /^Show/ }).click();
    expect(await names()).toEqual(["Fellside Waterproof Jacket (Men's)", "Ridgeway Softshell"]);
    expect(new URL(page.url()).search).toBe("?size=M&max=150");
    await page.getByRole("combobox", { name: "Sort by" }).selectOption("price-asc");
    expect((await names())[0]).toBe("Ridgeway Softshell");
    // the URL restores the same view
    await page.goto(page.url(), { waitUntil: "networkidle" });
    expect(await names()).toEqual(["Ridgeway Softshell", "Fellside Waterproof Jacket (Men's)"]);
    expect(await page.getByRole("button", { name: /Filter/ }).textContent()).toContain("2");
    expect(await w.violations()).toEqual([]);
    expect(w.foreign).toEqual([]);
    await page.close();
  }, 30_000);

  it("Search overlay: instant results from the static index, and Ask instead with the query", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const w = await watch(page, base);
    await page.goto(`${base}/c/footwear`, { waitUntil: "networkidle" });
    const field = page.locator("header").getByRole("searchbox", { name: "Search the store" });
    await field.fill("tent");
    const panel = page.getByRole("region", { name: "Search suggestions" });
    await expect.poll(() => panel.locator(".pc-name").allTextContents()).toEqual(["Bothy 2 Tent", "Bothy 3 Tent"]);
    const claude = panel.getByRole("link", { name: "Ask in Claude" });
    expect(new URL((await claude.getAttribute("href")) ?? "").searchParams.get("q")).toContain('search for "tent"');
    await page.keyboard.press("Escape");
    expect(await panel.isVisible()).toBe(false);
    expect(await w.violations()).toEqual([]);
    expect(w.foreign).toEqual([]);
    await page.close();
  }, 30_000);

  it("Search page: ranks like search_products and offers Ask instead when nothing matches", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`${base}/search?q=waterproof`, { waitUntil: "networkidle" });
    const ids = (await callTool("search_products", { query: "waterproof", limit: 20 })).structuredContent as {
      results: { title: string }[];
    };
    await expect
      .poll(() => page.locator(".shop-grid .pc-name").allTextContents())
      .toEqual(ids.results.map((r) => r.title));
    await page.goto(`${base}/search?q=kayak`, { waitUntil: "networkidle" });
    await expect.poll(() => page.getByText("Ask your assistant instead").count()).toBe(1);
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

  it("Product page: Add to bag writes the shared demo basket, the header counts it, and the tools read it", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const w = await watch(page, base);
    await page.goto(`${base}/products/nf-001`, { waitUntil: "networkidle" });
    // The gallery: every image of the product, each opening full screen.
    await expect.poll(() => page.locator(".gal-grid li").count()).toBe(4);
    await page.getByRole("button", { name: "Enlarge image 2 of 4: Worn" }).click();
    await expect.poll(() => page.locator("dialog.zoom[open]").count()).toBe(1);
    await page.keyboard.press("Escape");
    // M is out of stock: the button says so and can't add.
    await page.getByRole("button", { name: "M (out of stock)" }).click();
    await expect.poll(() => page.locator(".buy-add").textContent()).toBe("Out of stock in M");
    expect(await page.locator(".buy-add").isDisabled()).toBe(true);
    await page.getByRole("button", { name: "L", exact: true }).click();
    await page.getByRole("button", { name: "Add to bag" }).click();
    await expect.poll(() => page.locator(".buy-status").textContent()).toContain("Fellside Waterproof Jacket, L");
    // The bag drawer slides in with the line, delivery and total.
    await expect.poll(() => page.locator("dialog.bag[open]").count()).toBe(1);
    await expect.poll(() => page.getByTestId("bag-total").textContent()).toBe("143.95 GBP");
    await page.getByRole("button", { name: "One more Fellside Waterproof Jacket" }).click();
    await expect.poll(() => page.getByTestId("bag-total").textContent()).toBe("283.95 GBP");
    await page.getByRole("button", { name: "One fewer Fellside Waterproof Jacket" }).click();
    await expect.poll(() => page.getByTestId("bag-total").textContent()).toBe("143.95 GBP");
    await page.keyboard.press("Escape");
    await expect.poll(() => page.locator("dialog.bag[open]").count()).toBe(0);
    // Focus goes back to the button that opened it.
    expect(await page.evaluate(() => document.activeElement?.className)).toBe("buy-add");
    await expect.poll(() => page.locator("header .bag-n").textContent()).toBe("1");
    // The bag is the assistant's basket: the same handle works in get_basket.
    const href = (await page.locator("header .head-bag").getAttribute("href")) ?? "";
    const id = new URL(href, base).searchParams.get("basket") ?? "";
    const viaTool = await callTool("get_basket", { basket_id: id });
    expect(
      (viaTool.structuredContent as { basket: { lines: { sku: string }[] } }).basket.lines.map((l) => l.sku),
    ).toEqual(["NF-001-L"]);
    // The header Bag opens the drawer, which hands the same basket to checkout.
    await page.locator("header .head-bag").click();
    await expect.poll(() => page.locator("dialog.bag[open]").count()).toBe(1);
    await page.getByRole("link", { name: "Go to checkout" }).click();
    await expect.poll(() => page.getByTestId("checkout-total").textContent()).toBe("143.95 GBP");
    expect(await w.violations()).toEqual([]);
    expect(w.foreign).toEqual([]);
    await page.close();
  }, 30_000);

  it("Account: a demo shopper's orders and sizes match the account tools, and an exchange goes to the assistant", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const w = await watch(page, base);
    await page.goto(`${base}/account`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Sign in as Alex/ }).click();
    await expect.poll(() => page.getByRole("heading", { name: "Hello, Alex" }).count()).toBe(1);
    const text = (await page.locator("main").textContent()) ?? "";
    for (const s of ["NF-DEMO-1001", "Scree Mid Hiking Boot", "UK 9", "get_my_orders", "get_my_sizes"]) {
      expect(text).toContain(s);
    }
    // The email in the fixture is never shown.
    expect(text).not.toContain("@example.com");
    // Too small: the suggestion is the next size up in stock, and the call is the tool's own arguments.
    await page.getByRole("button", { name: "Exchange for another size" }).first().click();
    await expect.poll(() => page.locator(".acc-call").textContent()).toContain('new_sku: "NF-005-UK10"');
    const claude = (await page.getByRole("link", { name: "Ask Claude to exchange it" }).getAttribute("href")) ?? "";
    expect(new URL(claude).searchParams.get("q")).toContain('request_exchange with order_id "NF-DEMO-1001"');
    // Keyboard: closing the exchange's page state is not needed; sign out moves focus to the sign-in heading.
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect.poll(() => page.evaluate(() => document.activeElement?.textContent)).toBe("Your account");
    await expect.poll(() => page.getByRole("button", { name: /Sign in as Sam/ }).count()).toBe(1);
    expect(await w.violations()).toEqual([]);
    expect(w.foreign).toEqual([]);
    await page.close();
  }, 30_000);

  it("Field note: every kit line is a real search result for its kit role", async () => {
    const res = await fetch(`${base}/field-notes/packing-for-a-wet-weekend`);
    // React separates adjacent text with <!-- --> markers.
    const html = (await res.text()).replaceAll("<!-- -->", "");
    const tent = await callTool("search_products", {
      query: "two person tent",
      filters: { kit_role: "shelter", ship_to_country: "GB" },
      limit: 2,
    });
    const first = (tent.structuredContent as { results: { title: string }[] }).results[0]?.title ?? "";
    expect(first).not.toBe("");
    expect(html).toContain(first);
    expect(html).toContain("kit_role: &quot;shelter&quot;");
  });

  it("Find my size: the same answer as recommend_size, and it selects that size", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`${base}/products/nf-005`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Find my size" }).click();
    await page.getByLabel("Foot length").fill("258");
    await page.getByRole("button", { name: "Show my size" }).click();
    const tool = (await callTool("recommend_size", { product_id: "nf-005", measurements: { foot_length_mm: 258 } }))
      .structuredContent as { reason: string; recommended: { size: string } };
    await expect.poll(() => page.locator(".sf-result").textContent()).toContain(tool.reason);
    expect(
      await page.getByRole("button", { name: tool.recommended.size, exact: true }).getAttribute("aria-pressed"),
    ).toBe("true");
    await page.close();
  }, 30_000);

  // Every page, and the states a shopper opens: the bag drawer, the Ask panel, an exchange on the account page.
  const AXE: [string, string, ((page: Page) => Promise<void>)?][] = [
    ...Object.entries(PAGES).map(([name, path]): [string, string] => [name, path]),
    [
      "bag drawer open",
      "/products/nf-005",
      async (page) => {
        await page.getByRole("button", { name: "UK 9" }).click();
        await page.getByRole("button", { name: "Add to bag" }).click();
        await page.getByTestId("bag-total").waitFor();
      },
    ],
    [
      "Ask panel open",
      "/c/camping",
      async (page) => {
        await page.getByRole("button", { name: "Ask", exact: true }).click();
        await page.getByRole("button", { name: "Compare two" }).waitFor();
        // The film's cards fade in; axe would measure contrast through a half-faded card.
        await expect
          .poll(() =>
            page.evaluate(() =>
              [...document.querySelectorAll(".f-card")].every((c) => {
                let o = 1;
                for (let e: Element | null = c; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
                return o === 1;
              }),
            ),
          )
          .toBe(true);
      },
    ],
    [
      "account exchange open",
      "/account",
      async (page) => {
        await page.getByRole("button", { name: /Sign in as Alex/ }).click();
        await page.getByRole("button", { name: "Exchange for another size" }).first().click();
        await page.locator(".acc-call").waitFor();
      },
    ],
  ];
  for (const [name, path, open] of AXE) {
    it(`${name}: axe finds no serious or critical issues`, async () => {
      // Reduced motion: the WebGL scenes hold still, so axe reads a settled page (and runs fast without a GPU).
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
      await page.goto(base + path, { waitUntil: "networkidle" });
      await open?.(page);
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
