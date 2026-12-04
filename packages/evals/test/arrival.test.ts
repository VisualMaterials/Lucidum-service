// The deadline grader's arrival dates, through spec 02's estimateArrival. These cases follow spec 02's done
// criterion 1, and pin the fixed-clock dates every gem prompt note relies on.
import { loadCatalog } from "@agent-ready/catalog-core";
import type { Dispatch } from "@agent-ready/contracts";
import { describe, expect, it } from "vitest";
import { EVAL_CLOCK, estimateArrivalDates as est } from "../src/arrival.ts";

const dispatch = loadCatalog().store.dispatch as Dispatch;
const gb = (min: number, max: number) => ({ country: "GB", min_days: min, max_days: max });
const at = (iso: string) => new Date(iso);

describe("estimateArrivalDates (spec 02)", () => {
  it("fixed clock is a Monday morning in London, before the cut-off", () => {
    expect(EVAL_CLOCK).toBe("2026-12-07T10:00:00Z");
    expect(new Date(EVAL_CLOCK).getUTCDay()).toBe(1);
  });

  it("before the cut-off ships the same day (spec 02 worked example: Fellside on the fixed clock)", () => {
    expect(est(gb(2, 4), at(EVAL_CLOCK), dispatch)).toEqual({ earliest: "2026-12-09", latest: "2026-12-11" });
    expect(est(gb(1, 1), at(EVAL_CLOCK), dispatch)).toEqual({ earliest: "2026-12-08", latest: "2026-12-08" });
  });

  it("after the cut-off ships the next dispatch day", () => {
    expect(est(gb(1, 1), at("2026-12-07T14:00:00Z"), dispatch).latest).toBe("2026-12-09");
  });

  it("Friday after the cut-off ships Monday", () => {
    expect(est(gb(1, 1), at("2026-12-11T15:00:00Z"), dispatch).latest).toBe("2026-12-15");
  });

  it("uses London local time, not UTC, in summer time", () => {
    // 13:30 UTC is 14:30 BST on 1 July 2026: after the cut-off.
    expect(est(gb(1, 1), at("2026-07-01T13:30:00Z"), dispatch).latest).toBe("2026-07-03");
    expect(est(gb(1, 1), at("2026-07-01T12:30:00Z"), dispatch).latest).toBe("2026-07-02");
  });

  it("skips a bank holiday Monday for dispatch and for GB delivery", () => {
    // Fri 28 Aug 2026 after cut-off; Mon 31 Aug is the Summer bank holiday.
    expect(est(gb(1, 1), at("2026-08-28T15:00:00Z"), dispatch).latest).toBe("2026-09-02");
  });

  it("Christmas and New Year 2026: holidays skipped for GB, weekends only elsewhere", () => {
    // Thu 24 Dec before cut-off: dispatch 24 Dec. GB skips 25 (Fri), 28 (Mon), 1 Jan (Fri).
    const order = at("2026-12-24T10:00:00Z");
    expect(est(gb(2, 4), order, dispatch)).toEqual({ earliest: "2026-12-30", latest: "2027-01-04" });
    expect(est({ country: "DE", min_days: 4, max_days: 7 }, order, dispatch)).toEqual({
      earliest: "2026-12-30",
      latest: "2027-01-04",
    });
    expect(est({ country: "DE", min_days: 1, max_days: 1 }, order, dispatch).latest).toBe("2026-12-25");
  });

  it("US and DE options on the fixed clock", () => {
    expect(est({ country: "US", min_days: 6, max_days: 10 }, at(EVAL_CLOCK), dispatch)).toEqual({
      earliest: "2026-12-15",
      latest: "2026-12-21",
    });
    expect(est({ country: "DE", min_days: 4, max_days: 7 }, at(EVAL_CLOCK), dispatch)).toEqual({
      earliest: "2026-12-11",
      latest: "2026-12-16",
    });
  });
});

describe("in-process eval server on the fixed clock", () => {
  it("returns the same arrival dates the grader computes, and filters by arrive_by", async () => {
    const before = process.env.CLOCK_FIXED;
    process.env.CLOCK_FIXED = EVAL_CLOCK;
    try {
      const { createEvalServer } = await import("../src/server.ts");
      const server = createEvalServer(loadCatalog());
      const r = await server.callTool("get_shipping_options", { sku: "NF-001-S", ship_to_country: "GB" });
      const options = (r.structuredContent as { options: Array<{ service: string; estimated_arrival: unknown }> })
        .options;
      expect(options.find((o) => o.service === "Standard")?.estimated_arrival).toEqual(
        est(gb(2, 4), at(EVAL_CLOCK), dispatch),
      );
      const s = await server.callTool("search_products", {
        query: "boot",
        filters: { ship_to_country: "DE", arrive_by: "2026-12-11" },
      });
      expect((s.structuredContent as { results: unknown[] }).results).toEqual([]);
    } finally {
      if (before === undefined) delete process.env.CLOCK_FIXED;
      else process.env.CLOCK_FIXED = before;
    }
  });
});
