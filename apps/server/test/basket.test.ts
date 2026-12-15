// Phase 2, spec 04: basket tools, signed handles and the checkout handoff.
import { estimateArrival, loadCatalog } from "@agent-ready/catalog-core";
import type { Basket, Catalog, StartCheckoutOutput } from "@agent-ready/contracts";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it } from "vitest";
import {
  BASKET_MAX_HANDLE_LENGTH,
  BASKET_TTL_MS,
  BasketSigner,
  CHECKOUT_NOTE,
  createServer,
  type LogEntry,
  type ServerConfig,
} from "../src/index.ts";
import { connect, errorOf } from "./helpers.ts";

const SECRET = "test-basket-secret-0123456789abcdef";
/** Monday 7 December 2026, 10:00 in London (GMT): before the 14:00 dispatch cut-off. */
const MONDAY_10AM = Date.parse("2026-12-07T10:00:00Z");

const fixture = loadCatalog();
const clone = (): Catalog => structuredClone(fixture);

/** A clock tests can move, and an MCP client on a server that uses it. */
async function setup(config: ServerConfig = {}) {
  const clock = { now: MONDAY_10AM };
  const ctx = await connect({ basket: { secret: SECRET }, now: () => clock.now, ...config });
  const basketOf = (r: CallToolResult): Basket => {
    expect(r.isError).toBeFalsy();
    return (r.structuredContent as { basket: Basket }).basket;
  };
  const create = async (args: Record<string, unknown> = { ship_to_country: "GB" }) =>
    basketOf(await ctx.call("create_basket", args));
  const add = async (basket_id: string, sku: string, quantity?: number) =>
    basketOf(await ctx.call("add_to_basket", { basket_id, sku, ...(quantity ? { quantity } : {}) }));
  return { ...ctx, clock, basketOf, create, add };
}

describe("create_basket", () => {
  it("starts an empty basket in the market's currency that expires in 24 hours", async () => {
    const { create } = await setup();
    const gb = await create();
    expect(gb).toMatchObject({
      ship_to_country: "GB",
      currency: "GBP",
      lines: [],
      subtotal: { amount: "0.00", currency: "GBP" },
      shipping: null,
      total: { amount: "0.00", currency: "GBP" },
      warnings: [],
      expires_at: "2026-12-08T10:00:00.000Z",
    });
    expect(gb.basket_id).toMatch(/^nfb1\./);
    expect((await create({ ship_to_country: "DE" })).currency).toBe("EUR");
    expect((await create({ ship_to_country: "US" })).currency).toBe("USD");
  });

  it("rejects a country the store does not sell to, and an arrive_by date in the past or not real", async () => {
    const { call } = await setup();
    expect(errorOf(await call("create_basket", { ship_to_country: "JP" })).code).toBe("UNSUPPORTED_COUNTRY");
    expect(errorOf(await call("create_basket", { ship_to_country: "GB", arrive_by: "2026-12-06" })).code).toBe(
      "INVALID_INPUT",
    );
    expect(errorOf(await call("create_basket", { ship_to_country: "GB", arrive_by: "2026-02-30" })).code).toBe(
      "INVALID_INPUT",
    );
  });
});

describe("add_to_basket, update_basket_line and get_basket", () => {
  it("builds a 3-item basket with prices, the cheapest shipping and real dates", async () => {
    const { create, add } = await setup();
    let b = await create();
    b = await add(b.basket_id, "NF-010-STD"); // Bothy 2 Tent
    b = await add(b.basket_id, "NF-017-STD", 2); // Brew Gas Canister
    b = await add(b.basket_id, "NF-015-STD"); // Lantern 400 Headtorch
    expect(
      b.lines.map((l) => [l.sku, l.title, l.quantity, l.unit_price.amount, l.line_total.amount, l.kit_role]),
    ).toEqual([
      ["NF-010-STD", "Bothy 2 Tent", 1, "290.00", "290.00", "shelter"],
      ["NF-017-STD", "Brew Gas Canister 230g", 2, "7.00", "14.00", "fuel"],
      ["NF-015-STD", "Lantern 400 Headtorch", 1, "45.00", "45.00", "light"],
    ]);
    expect(b.subtotal.amount).toBe("349.00");
    // One parcel: Standard at the dearest line's price (the tent's 6.95), arriving when the slowest would.
    // Ordered Monday before the cut-off, so dispatched Monday: 2 to 4 working days.
    expect(b.shipping).toEqual({
      service: "Standard",
      price: { amount: "6.95", currency: "GBP" },
      estimated_arrival: { earliest: "2026-12-09", latest: "2026-12-11" },
    });
    expect(b.total.amount).toBe("355.95");
    expect(b.warnings).toEqual([]);
  });

  it("returns a new handle on every change and adds to an existing line", async () => {
    const { create, add } = await setup();
    const empty = await create();
    const one = await add(empty.basket_id, "NF-017-STD");
    const three = await add(one.basket_id, "NF-017-STD", 2);
    expect(new Set([empty.basket_id, one.basket_id, three.basket_id]).size).toBe(3);
    expect(three.lines).toHaveLength(1);
    expect(three.lines[0]?.quantity).toBe(3);
  });

  it("changes a quantity, removes a line with 0, and says when a SKU is not in the basket", async () => {
    const { create, add, call, basketOf } = await setup();
    let b = await add((await create()).basket_id, "NF-017-STD");
    b = await add(b.basket_id, "NF-015-STD");
    b = basketOf(await call("update_basket_line", { basket_id: b.basket_id, sku: "NF-017-STD", quantity: 4 }));
    expect(b.lines.find((l) => l.sku === "NF-017-STD")?.line_total.amount).toBe("28.00");
    b = basketOf(await call("update_basket_line", { basket_id: b.basket_id, sku: "NF-017-STD", quantity: 0 }));
    expect(b.lines.map((l) => l.sku)).toEqual(["NF-015-STD"]);
    const missing = await call("update_basket_line", { basket_id: b.basket_id, sku: "NF-017-STD", quantity: 1 });
    expect(errorOf(missing).code).toBe("NOT_FOUND");
    // get_basket reads the same basket back.
    expect(basketOf(await call("get_basket", { basket_id: b.basket_id })).lines).toEqual(b.lines);
  });

  it("chooses a faster service when arrive_by needs it, and warns when nothing is in time", async () => {
    const { create, add } = await setup();
    const tuesday = await add((await create({ ship_to_country: "GB", arrive_by: "2026-12-08" })).basket_id, "NF-001-S");
    expect(tuesday.arrive_by).toBe("2026-12-08");
    expect(tuesday.shipping).toMatchObject({
      service: "Next day",
      price: { amount: "9.95" },
      estimated_arrival: { earliest: "2026-12-08", latest: "2026-12-08" },
    });
    expect(tuesday.warnings).toEqual([]);

    const today = await add((await create({ ship_to_country: "GB", arrive_by: "2026-12-07" })).basket_id, "NF-001-S");
    expect(today.shipping?.service).toBe("Standard");
    expect(today.warnings.map((w) => w.code)).toEqual(["MISSES_ARRIVE_BY"]);
  });

  it("adds an out-of-stock or short item with a warning, not an error", async () => {
    const { create, add } = await setup();
    let b = await add((await create()).basket_id, "NF-001-M"); // stock 0
    b = await add(b.basket_id, "NF-010-STD", 3); // stock 2
    expect(b.lines.map((l) => [l.sku, l.in_stock])).toEqual([
      ["NF-001-M", false],
      ["NF-010-STD", false],
    ]);
    expect(b.warnings.map((w) => [w.code, w.sku])).toEqual([
      ["OUT_OF_STOCK", "NF-001-M"],
      ["INSUFFICIENT_STOCK", "NF-010-STD"],
    ]);
  });

  it("refuses an item that does not ship to the basket's country, and unknown SKUs", async () => {
    const { create, call } = await setup();
    const us = await create({ ship_to_country: "US" });
    const canister = await call("add_to_basket", { basket_id: us.basket_id, sku: "NF-017-STD" }); // GB only
    expect(errorOf(canister)).toMatchObject({ code: "UNSUPPORTED_COUNTRY", details: { ships_to: ["GB"] } });
    expect(errorOf(await call("add_to_basket", { basket_id: us.basket_id, sku: "NF-999-X" })).code).toBe("NOT_FOUND");
  });

  it("enforces 20 lines and 1 to 10 per line, within a 2,048-character handle", async () => {
    const { create, add, call } = await setup();
    const skus = fixture.items.flatMap((i) => i.variants.map((v) => v.sku)).filter((s) => s !== "NF-017-STD");
    let b = await create();
    for (const sku of skus.slice(0, 20)) b = await add(b.basket_id, sku, 10);
    expect(b.lines).toHaveLength(20);
    expect(b.basket_id.length).toBeLessThanOrEqual(BASKET_MAX_HANDLE_LENGTH);
    const twentyFirst = await call("add_to_basket", { basket_id: b.basket_id, sku: skus[20] });
    expect(errorOf(twentyFirst).code).toBe("INVALID_INPUT");
    const eleventh = await call("add_to_basket", { basket_id: b.basket_id, sku: skus[0] });
    expect(errorOf(eleventh).code).toBe("INVALID_INPUT");
    const tooMany = await call("add_to_basket", { basket_id: b.basket_id, sku: skus[0], quantity: 11 });
    expect(errorOf(tooMany).code).toBe("INVALID_INPUT");
  });
});

describe("basket handles", () => {
  it("expire 24 hours after the basket was created, however often it changes", async () => {
    const { create, add, call, clock } = await setup();
    const b = await create();
    clock.now += BASKET_TTL_MS - 1000;
    const later = await add(b.basket_id, "NF-017-STD");
    expect(later.expires_at).toBe(b.expires_at);
    clock.now += 2000;
    const expired = await call("get_basket", { basket_id: later.basket_id });
    expect(errorOf(expired).code).toBe("BASKET_EXPIRED");
  });

  it("reject a tampered handle, one signed with another secret, and junk", async () => {
    const { create, add, call } = await setup();
    const b = await add((await create()).basket_id, "NF-017-STD");
    const [prefix, payload = "", sig] = b.basket_id.split(".");
    // Raise the quantity inside the payload, keeping the old signature.
    const forged = Buffer.from(
      Buffer.from(payload, "base64url").toString("utf8").replace('"NF-017-STD",1', '"NF-017-STD",9'),
    ).toString("base64url");
    const tampered = `${prefix}.${forged}.${sig}`;
    const otherSecret = new BasketSigner("another-secret-0123456789abcdefghij").encode({
      ship_to_country: "GB",
      created_at: MONDAY_10AM,
      lines: [{ sku: "NF-017-STD", quantity: 1 }],
    });
    for (const basket_id of [tampered, otherSecret, "nope", `${b.basket_id}x`, "nfb1..", "x".repeat(2048)]) {
      const r = await call("get_basket", { basket_id });
      expect(errorOf(r).code).toBe("INVALID_INPUT");
      expect(errorOf(r).message).toMatch(/not valid/);
    }
  });

  it("never carry prices: a price change in the catalogue shows on the next read", async () => {
    const { create, add } = await setup();
    const b = await add((await create()).basket_id, "NF-017-STD", 2);
    expect(b.lines[0]?.unit_price.amount).toBe("7.00");
    expect(b.basket_id).not.toContain("7.00");
    expect(Buffer.from(b.basket_id.split(".")[1] ?? "", "base64url").toString()).not.toMatch(/7\.00|price/);

    const repriced = clone();
    const canister = repriced.items.find((i) => i.id === "nf-017")?.variants[0];
    if (!canister) throw new Error("fixture changed");
    canister.prices = canister.prices.map((p) => (p.currency === "GBP" ? { ...p, amount: "8.50" } : p));
    const other = await setup({ catalog: repriced });
    const again = other.basketOf(await other.call("get_basket", { basket_id: b.basket_id }));
    expect(again.lines[0]?.unit_price.amount).toBe("8.50");
    expect(again.subtotal.amount).toBe("17.00");
  });

  it("warn when a basket line stops shipping to the country, with no shipping offered", async () => {
    const { create, add } = await setup();
    const b = await add((await create({ ship_to_country: "IE" })).basket_id, "NF-015-STD");
    const changed = clone();
    const torch = changed.items.find((i) => i.id === "nf-015");
    if (!torch) throw new Error("fixture changed");
    torch.shipping = torch.shipping.filter((s) => s.country !== "IE");
    const other = await setup({ catalog: changed });
    const again = other.basketOf(await other.call("get_basket", { basket_id: b.basket_id }));
    expect(again.warnings.map((w) => w.code)).toEqual(["UNSUPPORTED_COUNTRY"]);
    expect(again.shipping).toBeNull();
  });
});

describe("start_checkout", () => {
  it("returns the store's checkout link for the basket and says no payment is taken", async () => {
    const { create, add, call } = await setup();
    const b = await add((await create()).basket_id, "NF-017-STD");
    const r = await call("start_checkout", { basket_id: b.basket_id });
    const out = r.structuredContent as unknown as StartCheckoutOutput;
    const url = new URL(out.checkout_url);
    expect(url.origin).toBe(new URL(fixture.store.base_url).origin);
    expect(url.pathname).toBe("/checkout");
    expect(url.searchParams.get("basket")).toBe(out.basket.basket_id);
    expect(out.note).toBe(CHECKOUT_NOTE);
    expect(out.note).toMatch(/no payment is taken/);
  });

  it("keeps a site's path prefix (/s/<id>) in the checkout link", async () => {
    const site = clone();
    site.store.base_url = "https://example.test/s/sorrel-and-fig";
    const { create, add, call } = await setup({ catalog: site });
    const b = await add((await create()).basket_id, "NF-017-STD");
    const out = (await call("start_checkout", { basket_id: b.basket_id }))
      .structuredContent as unknown as StartCheckoutOutput;
    expect(new URL(out.checkout_url).pathname).toBe("/s/sorrel-and-fig/checkout");
  });

  it("refuses an empty basket", async () => {
    const { create, call } = await setup();
    const r = await call("start_checkout", { basket_id: (await create()).basket_id });
    expect(errorOf(r).code).toBe("INVALID_INPUT");
  });
});

describe("basket dates agree with spec 02's estimateArrival", () => {
  const gb = fixture.items[0]?.shipping.find((s) => s.country === "GB" && s.service === "Standard");
  const dispatch = fixture.store.dispatch;
  if (!gb || !dispatch) throw new Error("fixture changed");
  it("ships today before the cut-off and on the next dispatch day after it", () => {
    expect(estimateArrival(gb, new Date("2026-12-07T10:00:00Z"), dispatch).estimated_arrival).toEqual({
      earliest: "2026-12-09",
      latest: "2026-12-11",
    });
    // Friday after the cut-off: dispatched Monday.
    expect(estimateArrival(gb, new Date("2026-12-11T15:00:00Z"), dispatch).estimated_arrival).toEqual({
      earliest: "2026-12-16",
      latest: "2026-12-18",
    });
  });
  it("skips GB bank holidays over Christmas", () => {
    // Dispatched Wed 23 Dec; Fri 25 and Mon 28 Dec are holidays.
    expect(estimateArrival(gb, new Date("2026-12-23T09:00:00Z"), dispatch).estimated_arrival).toEqual({
      earliest: "2026-12-29",
      latest: "2026-12-31",
    });
  });
});

describe("GET /api/basket", () => {
  const closers: (() => Promise<void>)[] = [];
  afterEach(async () => {
    while (closers.length) await closers.pop()?.();
  });
  async function start(config: ServerConfig = {}) {
    const logs: LogEntry[] = [];
    const app = createServer({ basket: { secret: SECRET }, ...config, logger: (e) => logs.push(e) });
    const { url, close } = await app.listen(0);
    closers.push(close);
    const r = await app.callTool("create_basket", { ship_to_country: "GB" });
    const created = (r.structuredContent as { basket: Basket }).basket;
    const r2 = await app.callTool("add_to_basket", { basket_id: created.basket_id, sku: "NF-010-STD" });
    const basket = (r2.structuredContent as { basket: Basket }).basket;
    return { base: url.replace(/\/mcp$/, ""), logs, basket };
  }

  it("returns the basket and nothing else, never cached", async () => {
    const { base, basket, logs } = await start();
    const res = await fetch(`${base}/api/basket?basket=${encodeURIComponent(basket.basket_id)}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    const body = (await res.json()) as { basket: Basket };
    expect(Object.keys(body)).toEqual(["basket"]);
    expect(body.basket.lines.map((l) => l.sku)).toEqual(["NF-010-STD"]);
    expect(body.basket.basket_id).toBe(basket.basket_id);
    // The handle is not logged: only the path.
    const line = logs.find((l) => l.event === "http_request");
    expect(line).toMatchObject({ path: "/api/basket", status: 200 });
    expect(JSON.stringify(logs)).not.toContain(basket.basket_id);
  });

  it("returns 400 for a missing, bad or expired handle", async () => {
    let now = MONDAY_10AM;
    const { base, basket } = await start({ now: () => now });
    for (const q of ["", "?basket=", "?basket=nope", `?basket=${basket.basket_id.slice(0, -2)}`]) {
      const res = await fetch(`${base}/api/basket${q}`);
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("INVALID_INPUT");
    }
    now += BASKET_TTL_MS + 1;
    const res = await fetch(`${base}/api/basket?basket=${encodeURIComponent(basket.basket_id)}`);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("BASKET_EXPIRED");
  });

  it("allows only the configured storefront origin, and GET or POST only", async () => {
    const { base, basket } = await start({ basket: { secret: SECRET, allowedOrigin: "http://localhost:3001" } });
    const url = `${base}/api/basket?basket=${encodeURIComponent(basket.basket_id)}`;
    const ok = await fetch(url, { headers: { origin: "http://localhost:3001" } });
    expect(ok.headers.get("access-control-allow-origin")).toBe("http://localhost:3001");
    const other = await fetch(url, { headers: { origin: "https://evil.example" } });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
    const preflight = await fetch(url, { method: "OPTIONS", headers: { origin: "http://localhost:3001" } });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-methods")).toBe("GET, POST");
    const strangerPreflight = await fetch(url, { method: "OPTIONS", headers: { origin: "https://evil.example" } });
    expect(strangerPreflight.status).toBe(405);
    expect(strangerPreflight.headers.get("access-control-allow-origin")).toBeNull();
    const del = await fetch(url, { method: "DELETE" });
    expect(del.status).toBe(405);
  });
});

describe("POST /api/basket", () => {
  const closers: (() => Promise<void>)[] = [];
  afterEach(async () => {
    while (closers.length) await closers.pop()?.();
  });
  async function start(config: ServerConfig = {}) {
    const logs: LogEntry[] = [];
    const app = createServer({ basket: { secret: SECRET }, ...config, logger: (e) => logs.push(e) });
    const { url, close } = await app.listen(0);
    closers.push(close);
    const base = url.replace(/\/mcp$/, "");
    const post = async (body: unknown, type = "application/json") => {
      const res = await fetch(`${base}/api/basket`, {
        method: "POST",
        headers: { "content-type": type },
        body: typeof body === "string" ? body : JSON.stringify(body),
      });
      return { status: res.status, body: (await res.json()) as { basket?: Basket; error?: { code: string } } };
    };
    return { app, post, logs };
  }

  it("creates, adds to and updates the same basket the tools use", async () => {
    const { app, post, logs } = await start();
    const created = await post({ action: "create", ship_to_country: "GB" });
    expect(created.status).toBe(200);
    expect(Object.keys(created.body)).toEqual(["basket"]);
    const id0 = created.body.basket?.basket_id ?? "";
    const added = await post({ action: "add", basket_id: id0, sku: "NF-010-STD", quantity: 2 });
    expect(added.body.basket?.lines.map((l) => [l.sku, l.quantity])).toEqual([["NF-010-STD", 2]]);
    // The handle works in the MCP tools too: the site's basket is the assistant's basket.
    const viaTool = await app.callTool("get_basket", { basket_id: added.body.basket?.basket_id });
    expect((viaTool.structuredContent as { basket: Basket }).basket.lines[0]?.quantity).toBe(2);
    const removed = await post({
      action: "update",
      basket_id: added.body.basket?.basket_id,
      sku: "NF-010-STD",
      quantity: 0,
    });
    expect(removed.body.basket?.lines).toEqual([]);
    expect(JSON.stringify(logs)).not.toContain(id0);
  });

  it("rejects what the tools reject, with their error codes", async () => {
    const { post } = await start();
    const { body } = await post({ action: "create", ship_to_country: "GB" });
    const id = body.basket?.basket_id ?? "";
    const cases: [unknown, string][] = [
      [{ action: "create", ship_to_country: "XX" }, "UNSUPPORTED_COUNTRY"],
      [{ action: "add", basket_id: id, sku: "NF-999-NOPE" }, "NOT_FOUND"],
      [{ action: "add", basket_id: id, sku: "NF-010-STD", quantity: 0 }, "INVALID_INPUT"],
      [{ action: "add", basket_id: "nope", sku: "NF-010-STD" }, "INVALID_INPUT"],
      [{ action: "checkout", basket_id: id }, "INVALID_INPUT"],
      [{ action: "create", ship_to_country: "GB", extra: "field" }, "INVALID_INPUT"],
    ];
    for (const [input, code] of cases) {
      const res = await post(input);
      expect(res.status, JSON.stringify(input)).toBe(400);
      expect(res.body.error?.code, JSON.stringify(input)).toBe(code);
    }
    expect((await post("{not json")).status).toBe(400);
    expect((await post({ action: "create", ship_to_country: "GB" }, "text/plain")).status).toBe(400);
    expect((await post({ action: "create", ship_to_country: "GB", pad: "x".repeat(5000) })).status).toBe(413);
  });
});
