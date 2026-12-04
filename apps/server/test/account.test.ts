// Spec 05: the account tools over the fictional demo accounts, called in-process.
import { ACCOUNT_TOOL_NAMES, type GetMyOrdersOutput, type RequestExchangeOutput } from "@agent-ready/contracts";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, it } from "vitest";
import { createServer, type ServerConfig } from "../src/index.ts";
import { checkResult, connect, errorOf } from "./helpers.ts";

const RESOURCE = {
  resource: "https://shop.example/mcp",
  authorizationServer: "https://shop.example",
  scope: "account",
};
const mixed = (extra: Partial<ServerConfig> = {}): ServerConfig => ({
  auth: { mode: "mixed", verifier: { verify: async () => null }, resource: RESOURCE },
  ...extra,
});
/** 7 Dec 2026, 10:00 UTC: the phase 2 fixed clock (spec 02). */
const FIXED = Date.parse("2026-12-07T10:00:00Z");

function app(now = FIXED) {
  const server = createServer({ ...mixed(), rateLimit: false, logger: () => {}, ui: false, now: () => now });
  return async (name: (typeof ACCOUNT_TOOL_NAMES)[number], args: Record<string, unknown>, subject?: string) => {
    const r = await server.callTool(name, args, subject ? { subject } : {});
    checkResult(name, r);
    return r;
  };
}
const out = <T>(r: CallToolResult) => r.structuredContent as T;
const exchange = (r: CallToolResult) => out<RequestExchangeOutput>(r);

describe("tools/list with sign-in configured", () => {
  it("lists the account tools with per-tool auth policy; catalogue tools stay public", async () => {
    const { client } = await connect(mixed());
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual([
      "search_products",
      "get_product",
      "check_availability",
      "get_shipping_options",
      "recommend_size",
      ...ACCOUNT_TOOL_NAMES,
    ]);
    for (const t of tools) {
      const expected = (ACCOUNT_TOOL_NAMES as readonly string[]).includes(t.name)
        ? [{ type: "oauth2", scopes: ["account"] }]
        : [{ type: "noauth" }];
      expect(t._meta?.securitySchemes).toEqual(expected);
    }
    // The UI resource links from spec 04 survive alongside securitySchemes.
    expect(tools.find((t) => t.name === "search_products")?._meta?.ui).toEqual({
      resourceUri: "ui://catalog/product-list",
    });
  });

  it("does not serve account tools when sign-in is off", async () => {
    const server = createServer({ rateLimit: false, logger: () => {}, ui: false });
    const r = await server.callTool("get_my_orders", {}, { subject: "demo-alex" });
    expect(errorOf(r)).toMatchObject({ code: "INVALID_INPUT", message: 'Unknown tool "get_my_orders".' });
  });
});

describe("signed out", () => {
  it.each(ACCOUNT_TOOL_NAMES)("%s asks for sign-in, with the challenge ChatGPT reads", async (name) => {
    const call = app();
    const args =
      name === "request_exchange"
        ? { order_id: "NF-DEMO-1001", sku: "NF-005-UK9", new_sku: "NF-005-UK10", reason: "too_small" }
        : {};
    const r = await call(name, args);
    expect(errorOf(r).code).toBe("AUTH_REQUIRED");
    const challenge = (r._meta?.["mcp/www_authenticate"] as string[] | undefined)?.[0];
    expect(challenge).toContain('resource_metadata="https://shop.example/.well-known/oauth-protected-resource/mcp"');
    expect(challenge).toContain('scope="account"');
  });

  it("a verified token for an unknown account is asked to sign in again", async () => {
    const r = await app()("get_my_sizes", {}, "demo-nobody");
    expect(errorOf(r).code).toBe("AUTH_REQUIRED");
  });
});

describe("get_my_orders and get_my_sizes", () => {
  it("returns only the signed-in shopper's orders, newest first, with a limit", async () => {
    const call = app();
    const alex = out<GetMyOrdersOutput>(await call("get_my_orders", {}, "demo-alex"));
    expect(alex.orders.map((o) => o.order_id)).toEqual(["NF-DEMO-1001", "NF-DEMO-0987"]);
    const sam = out<GetMyOrdersOutput>(await call("get_my_orders", { limit: 1 }, "demo-sam"));
    expect(sam.orders.map((o) => o.order_id)).toEqual(["NF-DEMO-1012"]);
  });

  it("returns saved sizes per size chart", async () => {
    const r = await app()("get_my_sizes", {}, "demo-sam");
    expect(r.structuredContent).toEqual({
      saved_sizes: [
        { size_chart: "mens-tops", size: "L" },
        { size_chart: "footwear", size: "UK 8" },
      ],
    });
  });
});

describe("request_exchange", () => {
  const boots = { order_id: "NF-DEMO-1001", sku: "NF-005-UK9", new_sku: "NF-005-UK10", reason: "too_small" };

  it("accepts a swap inside the window with a simulated reference, and says nothing was sent", async () => {
    const r = exchange(await app()("request_exchange", boots, "demo-alex"));
    expect(r).toMatchObject({ accepted: true, reason_code: "ACCEPTED", order_id: "NF-DEMO-1001" });
    expect(r.reference).toMatch(/^DEMO-EXCH-[0-9A-F]{6}$/);
    expect(r.message).toContain("by 2026-12-24"); // delivered 24 Nov + 30 days
    expect(r.message).toContain("nothing has been stored or sent");
    expect(r.message).toContain("Fit note:");
    // Same request, same reference: nothing is stored, so it is derived, not counted.
    expect(exchange(await app()("request_exchange", boots, "demo-alex")).reference).toBe(r.reference);
  });

  it("points out a size that goes the wrong way for the reason", async () => {
    const r = exchange(await app()("request_exchange", { ...boots, new_sku: "NF-005-UK7" }, "demo-alex"));
    expect(r.accepted).toBe(true);
    // From recommend_size (spec 03): Alex's saved footwear size UK 9, and the boot runs small.
    expect(r.message).toContain(
      "the suggested size is UK 10 (NF-005-UK10), from your saved size (UK 9) and the fit note",
    );
  });

  it("refuses outside the returns window with a clear message", async () => {
    const lateClock = Date.parse("2026-12-25T09:00:00Z");
    const r = exchange(await app(lateClock)("request_exchange", boots, "demo-alex"));
    expect(r).toMatchObject({ accepted: false, reference: null, reason_code: "OUTSIDE_RETURNS_WINDOW" });
    expect(r.message).toBe(
      "The 30-day exchange window for order NF-DEMO-1001 closed on 2026-12-24 (delivered 2026-11-24).",
    );
  });

  it("uses the shop's local date for the last day (Europe/London)", async () => {
    // 23:30 UTC on 24 Dec is still 24 Dec in London: inside the window.
    const r = exchange(await app(Date.parse("2026-12-24T23:30:00Z"))("request_exchange", boots, "demo-alex"));
    expect(r.accepted).toBe(true);
  });

  it("refuses an out-of-stock size and names one in stock", async () => {
    const r = exchange(await app()("request_exchange", { ...boots, new_sku: "NF-005-UK8" }, "demo-alex"));
    expect(r).toMatchObject({ accepted: false, reason_code: "NEW_SKU_OUT_OF_STOCK" });
    expect(r.message).toContain("UK 10 (NF-005-UK10) is in stock");
  });

  it("falls back to the next size when recommend_size points the other way", async () => {
    // too_big from UK 9: recommend_size (saved UK 9, runs small) says UK 10, the wrong way.
    const r = exchange(
      await app()("request_exchange", { ...boots, new_sku: "NF-005-UK10", reason: "too_big" }, "demo-alex"),
    );
    expect(r.message).toContain("the suggested size is UK 7 (NF-005-UK7), the next size down in stock");
  });

  it("refuses a different product", async () => {
    const r = exchange(await app()("request_exchange", { ...boots, new_sku: "NF-002-L" }, "demo-alex"));
    expect(r).toMatchObject({ accepted: false, reason_code: "DIFFERENT_PRODUCT" });
  });

  it("treats another shopper's order like one that does not exist", async () => {
    const call = app();
    const r = exchange(
      await call(
        "request_exchange",
        { order_id: "NF-DEMO-1012", sku: "NF-008-GRN", new_sku: "NF-005-UK10", reason: "other" },
        "demo-alex",
      ),
    );
    expect(r).toMatchObject({ accepted: false, reason_code: "NOT_IN_ORDER" });
    expect(r.message).toBe("There is no order NF-DEMO-1012 on your account.");
    const missing = exchange(await call("request_exchange", { ...boots, order_id: "NF-DEMO-9999" }, "demo-alex"));
    expect(missing.message).toBe("There is no order NF-DEMO-9999 on your account.");
  });

  it("refuses an item that is not in the order", async () => {
    const r = exchange(await app()("request_exchange", { ...boots, sku: "NF-005-UK8" }, "demo-alex"));
    expect(r).toMatchObject({ accepted: false, reason_code: "NOT_IN_ORDER" });
  });

  it("rejects the same SKU and an unknown SKU as errors", async () => {
    const call = app();
    expect(errorOf(await call("request_exchange", { ...boots, new_sku: "NF-005-UK9" }, "demo-alex")).code).toBe(
      "INVALID_INPUT",
    );
    expect(errorOf(await call("request_exchange", { ...boots, new_sku: "NF-999-X" }, "demo-alex")).code).toBe(
      "NOT_FOUND",
    );
    expect(errorOf(await call("request_exchange", { ...boots, reason: "bored" }, "demo-alex")).code).toBe(
      "INVALID_INPUT",
    );
  });
});
