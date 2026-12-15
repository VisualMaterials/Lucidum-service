// Store shots for the console's "Where you'll see it" strips (demo console, DC3).
// Usage: STORE_URL=http://127.0.0.1:3000 pnpm site:shots [site-id]
// Reads each site's showcase entries with where "store", a path and an image, opens the
// page in headless Chrome and saves a JPEG next to site.json. In-chat shots come from
// packages/ui (pnpm --filter @agent-ready/ui screenshots) and are only referenced here.
import { mkdirSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { readSiteJson, SITES_DIR } from "@agent-ready/capabilities";
import { chromium } from "playwright";

const store = (process.env.STORE_URL ?? "").replace(/\/$/, "");
if (!store) {
  console.error("Set STORE_URL to a running storefront, for example http://127.0.0.1:3000");
  process.exit(1);
}
const only = process.argv[2];

/** The checkout page needs a basket: build one through the store's own MCP endpoint. */
async function demoBasket(): Promise<string> {
  let id = 0;
  const call = async (name: string, args: Record<string, unknown>) => {
    const res = await fetch(`${store}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name, arguments: args } }),
    });
    const text = await res.text();
    const json = JSON.parse(text.startsWith("{") ? text : (text.split("data: ")[1] ?? "{}"));
    return json.result.structuredContent as { basket: { basket_id: string }; checkout_url?: string };
  };
  let b = await call("create_basket", { ship_to_country: "GB" });
  for (const sku of ["NF-001-S"]) b = await call("add_to_basket", { basket_id: b.basket.basket_id, sku, quantity: 1 });
  const out = await call("start_checkout", { basket_id: b.basket.basket_id });
  return new URL(out.checkout_url ?? "").search;
}

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" },
);
const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 1 });
let made = 0;
for (const id of only ? [only] : readdirSites()) {
  const dir = join(SITES_DIR, id);
  const site = readSiteJson(dir);
  for (const items of Object.values(site.showcase ?? {})) {
    for (const item of items) {
      if (item.where !== "store" || !item.path || !item.image) continue;
      const query = item.path === "/checkout" ? await demoBasket() : "";
      await page.goto(`${store}${item.path}${query}`, { waitUntil: "networkidle" });
      if (item.focus) await page.locator(item.focus).first().scrollIntoViewIfNeeded();
      const file = resolve(dir, item.image);
      mkdirSync(dirname(file), { recursive: true });
      await page.screenshot({ path: file, type: "jpeg", quality: 78 });
      console.log(`✓ ${id}: ${item.image}`);
      made++;
    }
  }
}
await browser.close();
console.log(`${made} shot${made === 1 ? "" : "s"}`);

function readdirSites(): string[] {
  return readdirSync(SITES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
}
