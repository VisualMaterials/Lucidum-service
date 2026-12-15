// Spec 06, done criterion 6: hostile catalogue values reach every page and come out as text, never markup.
// Builds the real site from a copy of the catalogue with injection payloads in every free-text field,
// then checks the HTML, the CSP build rules and the running pages in Chromium.
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { NORTHFIELD_FIXTURE_PATH } from "@agent-ready/catalog-core";
import { loadSite } from "@agent-ready/server";
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STOREFRONT, serveSite, watch } from "./helpers";

const PAYLOAD = `"><script>window.__pwned=1</script><img src=x onerror="window.__pwned=2"><svg onload="window.__pwned=3">{{7*7}}\${7*7}`;
const WORK = join(STOREFRONT, "node_modules", ".cache", "hostile");
const DIST = "node_modules/.cache/hostile/build"; // relative to the storefront: Next wants distDir inside the app
const BUILD = join(STOREFRONT, DIST);

type Json = Record<string, unknown>;
const poison = (v: string) => `${v} ${PAYLOAD}`;

function hostileCatalogue(): string {
  const cat = JSON.parse(readFileSync(NORTHFIELD_FIXTURE_PATH, "utf8")) as { store: Json; items: Json[] };
  cat.store.name = poison(String(cat.store.name));
  for (const item of cat.items) {
    for (const k of ["title", "brand", "description", "image_alt", "returns_policy"]) item[k] = poison(String(item[k]));
    item.tags = (item.tags as string[]).map(poison);
    item.attributes = Object.fromEntries(
      Object.entries(item.attributes as Json).map(([k, v]) => [k, poison(String(v))]),
    );
    for (const v of item.variants as Json[]) {
      v.title = poison(String(v.title));
      v.options = Object.fromEntries(Object.entries(v.options as Json).map(([k, o]) => [k, poison(String(o))]));
    }
    for (const s of item.shipping as Json[]) s.service = poison(String(s.service));
  }
  mkdirSync(WORK, { recursive: true });
  const path = join(WORK, "catalog.json");
  writeFileSync(path, JSON.stringify(cat));
  return path;
}

function htmlFiles(dir: string, out: string[] = []): string[] {
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, d.name);
    if (d.isDirectory()) htmlFiles(p, out);
    else if (d.name.endsWith(".html")) out.push(p);
  }
  return out;
}

let browser: Browser;
let base: string;
let close: () => Promise<void>;

beforeAll(async () => {
  const catalog = hostileCatalogue();
  execFileSync("pnpm", ["exec", "next", "build"], {
    cwd: STOREFRONT,
    env: { ...process.env, STOREFRONT_CATALOG: catalog, STOREFRONT_DIST: DIST, NEXT_TELEMETRY_DISABLED: "1" },
    stdio: "pipe",
  });
  ({ base, close } = await serveSite(BUILD));
  browser = await chromium.launch();
}, 240_000);
afterAll(async () => {
  await browser?.close();
  await close?.();
});

describe("hostile catalogue", () => {
  it("never emits the payload as markup on any page", () => {
    const files = htmlFiles(BUILD);
    expect(files.length).toBeGreaterThan(25);
    for (const f of files) {
      const html = readFileSync(f, "utf8");
      expect(html, f).not.toContain("<script>window.__pwned");
      expect(html, f).not.toContain("<img src=x");
      expect(html, f).not.toContain("<svg onload");
    }
    // and the values did reach the pages, escaped
    const product = readFileSync(join(BUILD, "products", "nf-001.html"), "utf8");
    expect(product).toContain("&lt;script&gt;window.__pwned=1&lt;/script&gt;");
  });

  it("still passes the CSP build rules (no inline styles, hashable scripts)", () => {
    expect(() => loadSite(BUILD)).not.toThrow();
  });

  for (const path of [
    "/",
    "/c/jackets",
    "/products/nf-001",
    "/products/nf-002",
    "/search?q=jacket",
    "/connect",
    "/account",
    "/field-notes/packing-for-a-wet-weekend",
  ]) {
    it(`${path}: nothing executes, no CSP violations, no other origins`, async () => {
      const page = await browser.newPage();
      const dialogs: string[] = [];
      page.on("dialog", (d) => {
        dialogs.push(d.message());
        void d.dismiss();
      });
      const w = await watch(page, base);
      await page.goto(base + path, { waitUntil: "networkidle" });
      if (path === "/") {
        // The home page opens the panel from the assistant band (spec §5.1 item 6).
        await page
          .getByRole("button", { name: /See the answer/ })
          .first()
          .click();
        await page.waitForTimeout(1500);
      }
      if (path === "/account") {
        // The exchange panel shows the catalogue's size names, rendered in the browser.
        await page.getByRole("button", { name: /Sign in as Alex/ }).click();
        await page.getByRole("button", { name: "Exchange for another size" }).first().click();
        await expect.poll(() => page.locator(".acc-xp").textContent()).toContain("<script>window.__pwned");
      }
      expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
      expect(dialogs).toEqual([]);
      expect(await w.violations()).toEqual([]);
      expect(w.foreign).toEqual([]);
      await page.close();
    }, 60_000);
  }
});
