// Spec 02 (phase 2): delivery dates, arrive_by, compatible_with and kit_role, on a fixed clock.
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { beforeAll, describe, expect, it } from "vitest";
import { configFromEnv, fixedClock } from "../src/index.ts";
import { connect, errorOf } from "./helpers.ts";

/** Monday 7 December 2026, 10:00 in London: before the 14:00 cut-off. */
const MONDAY = "2026-12-07T10:00:00Z";

type Arrival = { earliest: string; latest: string };
type Summary = {
  id: string;
  score: number;
  in_stock: boolean;
  delivery?: { service: string; estimated_arrival: Arrival };
};
type Search = { results: Summary[]; total_matches: number };
type Shipping = {
  options: {
    service: string;
    min_days: number;
    max_days: number;
    estimated_arrival?: Arrival;
    order_within?: string;
  }[];
};

const out = <T>(r: CallToolResult) => r.structuredContent as T;
const ids = (r: CallToolResult) => out<Search>(r).results.map((p) => p.id);
/** The explanatory note, sent as a second text block beside the JSON. */
const noteOf = (r: CallToolResult) => (r.content[1] as { text?: string } | undefined)?.text;

let ctx: Awaited<ReturnType<typeof connect>>;
beforeAll(async () => {
  ctx = await connect({ clock: fixedClock(MONDAY) });
});

describe("get_shipping_options with delivery dates", () => {
  it("worked example: the Fellside jacket to GB, ordered Monday 7 Dec 2026 at 10:00", async () => {
    const r = out<Shipping>(await ctx.call("get_shipping_options", { sku: "NF-001-S", ship_to_country: "GB" }));
    expect(r.options).toEqual([
      expect.objectContaining({
        service: "Standard",
        estimated_arrival: { earliest: "2026-12-09", latest: "2026-12-11" },
        order_within: "2026-12-07T14:00:00+00:00",
      }),
      expect.objectContaining({
        service: "Next day",
        estimated_arrival: { earliest: "2026-12-08", latest: "2026-12-08" },
        order_within: "2026-12-07T14:00:00+00:00",
      }),
    ]);
  });

  it("gives dates for US and DE options too", async () => {
    const us = out<Shipping>(await ctx.call("get_shipping_options", { sku: "NF-001-S", ship_to_country: "US" }));
    expect(us.options[0]?.estimated_arrival).toEqual({ earliest: "2026-12-15", latest: "2026-12-21" });
    const de = out<Shipping>(await ctx.call("get_shipping_options", { sku: "NF-001-S", ship_to_country: "DE" }));
    expect(de.options[0]?.estimated_arrival).toEqual({ earliest: "2026-12-11", latest: "2026-12-16" });
  });

  it("honours order_date when the clock is fixed", async () => {
    const r = out<Shipping>(
      await ctx.call("get_shipping_options", {
        sku: "NF-001-S",
        ship_to_country: "GB",
        order_date: "2026-12-24T15:00:00Z",
      }),
    );
    expect(r.options.find((o) => o.service === "Next day")).toMatchObject({
      estimated_arrival: { earliest: "2026-12-30", latest: "2026-12-30" },
      order_within: "2026-12-29T14:00:00+00:00",
    });
  });

  it("ignores order_date when the clock is not fixed", async () => {
    const live = await connect({ clock: { now: () => Date.parse(MONDAY), fixed: false } });
    const r = out<Shipping>(
      await live.call("get_shipping_options", {
        sku: "NF-001-S",
        ship_to_country: "GB",
        order_date: "2026-12-24T15:00:00Z",
      }),
    );
    expect(r.options.find((o) => o.service === "Next day")?.estimated_arrival?.latest).toBe("2026-12-08");
  });

  it("leaves dates out for a catalogue with no dispatch rules", async () => {
    const { loadCatalog } = await import("@agent-ready/catalog-core");
    const catalog = loadCatalog();
    const { dispatch: _dropped, ...store } = catalog.store;
    const bare = await connect({ catalog: { ...catalog, store }, clock: fixedClock(MONDAY) });
    const r = out<Shipping>(await bare.call("get_shipping_options", { sku: "NF-001-S", ship_to_country: "GB" }));
    expect(r.options.every((o) => o.estimated_arrival === undefined && o.order_within === undefined)).toBe(true);
    const err = errorOf(
      await bare.call("search_products", {
        query: "jacket",
        filters: { ship_to_country: "GB", arrive_by: "2026-12-11" },
      }),
    );
    expect(err.code).toBe("INVALID_INPUT");
  });
});

describe("search_products arrive_by", () => {
  it("keeps products that can arrive in time and says which option makes it (fastest)", async () => {
    const r = await ctx.call("search_products", {
      query: "jacket",
      filters: { ship_to_country: "GB", arrive_by: "2026-12-08" },
    });
    expect(ids(r)).toEqual(["nf-001", "nf-002", "nf-003", "nf-004"]);
    for (const p of out<Search>(r).results) {
      expect(p.delivery).toEqual({
        service: "Next day",
        estimated_arrival: { earliest: "2026-12-08", latest: "2026-12-08" },
      });
    }
    expect(noteOf(r)).toBeUndefined();
  });

  it("drops products that do not ship there or cannot make the date", async () => {
    // US Standard from Monday 7 Dec: 15 to 21 Dec. The parka (nf-003) does not ship to the US.
    const inTime = await ctx.call("search_products", {
      query: "jacket",
      filters: { ship_to_country: "US", arrive_by: "2026-12-21" },
    });
    expect(ids(inTime)).toEqual(["nf-001", "nf-002", "nf-004"]);
    expect(out<Search>(inTime).results[0]?.delivery).toEqual({
      service: "Standard",
      estimated_arrival: { earliest: "2026-12-15", latest: "2026-12-21" },
    });
  });

  it("drops products with no variant in stock", async () => {
    // Bothy 3 (nf-011) has no stock; Bothy 2 (nf-010) has.
    expect(ids(await ctx.call("search_products", { query: "tent" }))).toEqual(["nf-010", "nf-011"]);
    expect(
      ids(
        await ctx.call("search_products", {
          query: "tent",
          filters: { ship_to_country: "GB", arrive_by: "2026-12-11" },
        }),
      ),
    ).toEqual(["nf-010"]);
  });

  it("answers an impossible date with an empty result and a note, not an error", async () => {
    const r = await ctx.call("search_products", {
      query: "jacket",
      filters: { ship_to_country: "US", arrive_by: "2026-12-20" },
    });
    expect(r.isError).toBeFalsy();
    expect(out<Search>(r)).toEqual({ results: [], total_matches: 0 });
    expect(noteOf(r)).toBe(
      "Nothing matching can arrive in US by 2026-12-20. The soonest is Fellside Waterproof Jacket (nf-001) " +
        "by Standard, arriving 2026-12-15 to 2026-12-21.",
    );
    // Today itself is allowed, and nothing arrives the same day.
    const today = await ctx.call("search_products", {
      query: "jacket",
      filters: { ship_to_country: "GB", arrive_by: "2026-12-07" },
    });
    expect(out<Search>(today).results).toEqual([]);
    expect(noteOf(today)).toMatch(/arriving 2026-12-08 to 2026-12-08\.$/);
  });

  it("rejects arrive_by without ship_to_country, in the past, or not a real date", async () => {
    const noCountry = errorOf(
      await ctx.call("search_products", { query: "jacket", filters: { arrive_by: "2026-12-11" } }),
    );
    expect(noCountry.code).toBe("INVALID_INPUT");
    expect(noCountry.message).toMatch(/needs ship_to_country/);

    const past = errorOf(
      await ctx.call("search_products", {
        query: "jacket",
        filters: { ship_to_country: "GB", arrive_by: "2026-12-06" },
      }),
    );
    expect(past.code).toBe("INVALID_INPUT");
    expect(past.message).toMatch(/in the past\. Today is 2026-12-07/);

    const unreal = errorOf(
      await ctx.call("search_products", {
        query: "jacket",
        filters: { ship_to_country: "GB", arrive_by: "2027-02-30" },
      }),
    );
    expect(unreal.code).toBe("INVALID_INPUT");
  });

  it("does not change scores or order: filters only include or exclude", async () => {
    const plain = out<Search>(
      await ctx.call("search_products", { query: "jacket", filters: { ship_to_country: "GB" } }),
    );
    const dated = out<Search>(
      await ctx.call("search_products", {
        query: "jacket",
        filters: { ship_to_country: "GB", arrive_by: "2026-12-08" },
      }),
    );
    expect(dated.results.map((p) => [p.id, p.score])).toEqual(plain.results.map((p) => [p.id, p.score]));
  });
});

describe("search_products compatible_with", () => {
  it("finds the gas that fits a stove, and the stove that takes a gas", async () => {
    expect(ids(await ctx.call("search_products", { query: "gas", filters: { compatible_with: "nf-016" } }))).toEqual([
      "nf-017",
    ]);
    expect(ids(await ctx.call("search_products", { query: "stove", filters: { compatible_with: "nf-017" } }))).toEqual([
      "nf-016",
    ]);
  });

  it("never returns the product itself", async () => {
    expect(
      ids(await ctx.call("search_products", { query: "camping", filters: { compatible_with: "nf-016" } })),
    ).toEqual(["nf-017"]);
  });

  it("returns nothing for a product with no compatibility data", async () => {
    const r = await ctx.call("search_products", { query: "jacket", filters: { compatible_with: "nf-001" } });
    expect(out<Search>(r)).toEqual({ results: [], total_matches: 0 });
  });

  it("rejects an unknown product id", async () => {
    const err = errorOf(await ctx.call("search_products", { query: "gas", filters: { compatible_with: "nf-999" } }));
    expect(err.code).toBe("NOT_FOUND");
  });
});

describe("search_products kit_role", () => {
  it("matches the role exactly", async () => {
    expect(ids(await ctx.call("search_products", { query: "jacket", filters: { kit_role: "shell" } }))).toEqual([
      "nf-001",
      "nf-002",
    ]);
    expect(ids(await ctx.call("search_products", { query: "jacket", filters: { kit_role: "insulation" } }))).toEqual([
      "nf-003",
    ]);
    expect(ids(await ctx.call("search_products", { query: "jacket", filters: { kit_role: "fuel" } }))).toEqual([]);
  });
});

describe("filters combined", () => {
  it("fuel that fits the stove, delivered to GB by tomorrow", async () => {
    const r = await ctx.call("search_products", {
      query: "camping",
      filters: { kit_role: "fuel", compatible_with: "nf-016", ship_to_country: "GB", arrive_by: "2026-12-08" },
    });
    expect(out<Search>(r).results).toEqual([
      expect.objectContaining({
        id: "nf-017",
        delivery: { service: "Next day", estimated_arrival: { earliest: "2026-12-08", latest: "2026-12-08" } },
      }),
    ]);
  });

  it("the same gas to Germany: it does not ship there, so the result is empty with a note", async () => {
    const r = await ctx.call("search_products", {
      query: "camping",
      filters: { kit_role: "fuel", compatible_with: "nf-016", ship_to_country: "DE", arrive_by: "2026-12-31" },
    });
    expect(out<Search>(r).results).toEqual([]);
    expect(noteOf(r)).toMatch(/No in-stock item that matches the search and filters ships there\./);
  });

  it("with the phase 1 filters: price, category and stock", async () => {
    expect(
      ids(
        await ctx.call("search_products", {
          query: "jacket",
          filters: { kit_role: "shell", max_price: 100, ship_to_country: "GB", arrive_by: "2026-12-11" },
        }),
      ),
    ).toEqual([]);
    expect(
      ids(
        await ctx.call("search_products", {
          query: "camping",
          filters: {
            category: "camping",
            kit_role: "sleep",
            in_stock_only: true,
            ship_to_country: "GB",
            arrive_by: "2026-12-11",
          },
        }),
      ),
    ).toEqual(expect.arrayContaining(["nf-012", "nf-013"]));
  });
});

describe("get_product", () => {
  it("returns kit_role, fit and compatibility", async () => {
    const stove = out<{ product: Record<string, unknown> }>(await ctx.call("get_product", { id: "nf-016" })).product;
    expect(stove.kit_role).toBe("cooking");
    expect(stove.compatibility).toEqual({ provides: [], requires: ["gas:screw-thread"] });
    const boot = out<{ product: Record<string, unknown> }>(await ctx.call("get_product", { id: "nf-005" })).product;
    expect(boot.kit_role).toBe("footwear");
    expect(boot.fit).toMatchObject({ size_chart: expect.any(String), note: expect.any(String) });
  });
});

describe("CLOCK_FIXED", () => {
  it("is off by default and pins the clock when set", () => {
    expect(configFromEnv({}).server.clock).toBeUndefined();
    const clock = configFromEnv({ CLOCK_FIXED: MONDAY }).server.clock;
    expect(clock?.fixed).toBe(true);
    expect(clock?.now()).toBe(Date.parse(MONDAY));
  });

  it("rejects a value that is not an ISO instant", () => {
    expect(() => configFromEnv({ CLOCK_FIXED: "next monday" })).toThrow(/CLOCK_FIXED/);
  });
});
