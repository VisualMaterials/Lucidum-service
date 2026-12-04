import type { Dispatch } from "@agent-ready/contracts";
import { describe, expect, it } from "vitest";
import { dispatchDate, estimateArrival, isoWeekday, loadCatalog, zonedDateTime } from "../src/index.ts";

// The Northfield fixture's real dispatch rules: Europe/London, 14:00 cut-off, Monday to Friday,
// England and Wales bank holidays 2026 and 2027.
const dispatch = loadCatalog().store.dispatch as Dispatch;

const GB_STANDARD = { country: "GB", min_days: 2, max_days: 4 };
const GB_NEXT_DAY = { country: "GB", min_days: 1, max_days: 1 };
const US_STANDARD = { country: "US", min_days: 6, max_days: 10 };
const DE_STANDARD = { country: "DE", min_days: 4, max_days: 7 };

const at = (iso: string) => new Date(iso);

describe("fixture assumptions", () => {
  it("uses the dispatch rules these tests are written against", () => {
    expect(dispatch.timezone).toBe("Europe/London");
    expect(dispatch.cutoff_local).toBe("14:00");
    expect(dispatch.dispatch_weekdays).toEqual([1, 2, 3, 4, 5]);
    const dates = dispatch.holidays.map((h) => h.date);
    expect(dates).toEqual(
      expect.arrayContaining(["2026-01-01", "2026-08-31", "2026-12-25", "2026-12-28", "2027-01-01"]),
    );
    expect(isoWeekday("2026-12-07")).toBe(1); // Monday
  });
});

describe("estimateArrival", () => {
  it("ships the same day when ordered before the cut-off (worked example, Monday 7 Dec 2026)", () => {
    const order = at("2026-12-07T10:00:00Z");
    expect(estimateArrival(GB_STANDARD, order, dispatch)).toEqual({
      estimated_arrival: { earliest: "2026-12-09", latest: "2026-12-11" },
      order_within: "2026-12-07T14:00:00+00:00",
      dispatch_date: "2026-12-07",
    });
    expect(estimateArrival(GB_NEXT_DAY, order, dispatch).estimated_arrival).toEqual({
      earliest: "2026-12-08",
      latest: "2026-12-08",
    });
  });

  it("ships the next dispatch day at or after the cut-off", () => {
    expect(dispatchDate(at("2026-12-07T13:59:59Z"), dispatch)).toBe("2026-12-07");
    const after = estimateArrival(GB_NEXT_DAY, at("2026-12-07T14:00:00Z"), dispatch);
    expect(after.dispatch_date).toBe("2026-12-08");
    expect(after.order_within).toBe("2026-12-08T14:00:00+00:00");
    expect(after.estimated_arrival).toEqual({ earliest: "2026-12-09", latest: "2026-12-09" });
  });

  it("rolls a Friday order after the cut-off, and a weekend order, to Monday", () => {
    const friday = estimateArrival(GB_STANDARD, at("2026-12-11T15:00:00Z"), dispatch);
    expect(friday.dispatch_date).toBe("2026-12-14");
    expect(friday.estimated_arrival).toEqual({ earliest: "2026-12-16", latest: "2026-12-18" });
    expect(estimateArrival(GB_NEXT_DAY, at("2026-12-11T15:00:00Z"), dispatch).estimated_arrival.latest).toBe(
      "2026-12-15",
    );
    expect(dispatchDate(at("2026-12-12T09:00:00Z"), dispatch)).toBe("2026-12-14");
  });

  it("reads the cut-off in UK local time during British Summer Time", () => {
    // 12:30 UTC is 13:30 BST: before the cut-off. 13:30 UTC is 14:30 BST: after it.
    expect(dispatchDate(at("2026-08-28T12:30:00Z"), dispatch)).toBe("2026-08-28");
    expect(estimateArrival(GB_NEXT_DAY, at("2026-08-28T12:30:00Z"), dispatch).order_within).toBe(
      "2026-08-28T14:00:00+01:00",
    );
    expect(dispatchDate(at("2026-08-28T13:30:00Z"), dispatch)).not.toBe("2026-08-28");
  });

  it("skips a bank holiday Monday for dispatch and for GB delivery days", () => {
    // Summer bank holiday: Monday 31 Aug 2026.
    const late = estimateArrival(GB_NEXT_DAY, at("2026-08-28T13:30:00Z"), dispatch);
    expect(late.dispatch_date).toBe("2026-09-01");
    expect(late.order_within).toBe("2026-09-01T14:00:00+01:00");
    expect(late.estimated_arrival.latest).toBe("2026-09-02");
    // Dispatched on the Friday, next day delivery skips the weekend and the holiday.
    expect(estimateArrival(GB_NEXT_DAY, at("2026-08-28T12:30:00Z"), dispatch).estimated_arrival).toEqual({
      earliest: "2026-09-01",
      latest: "2026-09-01",
    });
  });

  it("applies GB holidays to GB delivery only: US counts the bank holiday as a delivery day", () => {
    expect(estimateArrival(US_STANDARD, at("2026-08-28T12:30:00Z"), dispatch).estimated_arrival).toEqual({
      earliest: "2026-09-07",
      latest: "2026-09-11",
    });
  });

  it("handles Christmas 2026: Christmas Day and the Boxing Day substitute (Mon 28 Dec)", () => {
    // Christmas Eve after the cut-off: no dispatch until Tuesday 29 Dec.
    const eve = at("2026-12-24T15:00:00Z");
    expect(estimateArrival(GB_NEXT_DAY, eve, dispatch)).toEqual({
      estimated_arrival: { earliest: "2026-12-30", latest: "2026-12-30" },
      order_within: "2026-12-29T14:00:00+00:00",
      dispatch_date: "2026-12-29",
    });
    // Standard crosses New Year's Day 2027 (a Friday): 30, 31 Dec, then 4 and 5 Jan.
    expect(estimateArrival(GB_STANDARD, eve, dispatch).estimated_arrival).toEqual({
      earliest: "2026-12-31",
      latest: "2027-01-05",
    });
    // US skips weekends only, so 1 Jan counts.
    expect(estimateArrival(US_STANDARD, eve, dispatch).estimated_arrival).toEqual({
      earliest: "2027-01-06",
      latest: "2027-01-12",
    });
  });

  it("counts GB holidays as delivery days for DE, but not for GB, from the same dispatch", () => {
    const eveMorning = at("2026-12-24T10:00:00Z"); // dispatched Thursday 24 Dec
    expect(estimateArrival(DE_STANDARD, eveMorning, dispatch)).toMatchObject({
      dispatch_date: "2026-12-24",
      estimated_arrival: { earliest: "2026-12-30", latest: "2027-01-04" },
    });
    // Same 2 to 4 days, two countries: GB skips 25 Dec, 28 Dec and 1 Jan; DE skips only weekends.
    expect(estimateArrival(GB_STANDARD, eveMorning, dispatch).estimated_arrival).toEqual({
      earliest: "2026-12-30",
      latest: "2027-01-04",
    });
    expect(estimateArrival({ ...GB_STANDARD, country: "DE" }, eveMorning, dispatch).estimated_arrival).toEqual({
      earliest: "2026-12-28",
      latest: "2026-12-30",
    });
    expect(estimateArrival(GB_NEXT_DAY, eveMorning, dispatch).estimated_arrival.latest).toBe("2026-12-29");
  });

  it("handles New Year's Day 2026 and 2027 as non-dispatch days", () => {
    expect(dispatchDate(at("2025-12-31T15:00:00Z"), dispatch)).toBe("2026-01-02");
    expect(estimateArrival(GB_NEXT_DAY, at("2025-12-31T15:00:00Z"), dispatch).estimated_arrival.latest).toBe(
      "2026-01-05",
    );
    expect(dispatchDate(at("2026-12-31T15:00:00Z"), dispatch)).toBe("2027-01-04");
    expect(estimateArrival(GB_NEXT_DAY, at("2026-12-31T15:00:00Z"), dispatch).estimated_arrival.latest).toBe(
      "2027-01-05",
    );
  });

  it("gives one date when min_days equals max_days, and the dispatch day when both are 0", () => {
    const { estimated_arrival } = estimateArrival(
      { country: "GB", min_days: 3, max_days: 3 },
      at("2026-12-07T10:00:00Z"),
      dispatch,
    );
    expect(estimated_arrival.earliest).toBe(estimated_arrival.latest);
    expect(estimated_arrival.latest).toBe("2026-12-10");
    expect(
      estimateArrival({ country: "GB", min_days: 0, max_days: 0 }, at("2026-12-07T10:00:00Z"), dispatch)
        .estimated_arrival,
    ).toEqual({ earliest: "2026-12-07", latest: "2026-12-07" });
  });

  it("refuses dispatch rules with no dispatch day rather than looping", () => {
    const none: Dispatch = { ...dispatch, dispatch_weekdays: [] };
    expect(() => dispatchDate(at("2026-12-07T10:00:00Z"), none)).toThrow(/No dispatch day/);
  });
});

describe("zonedDateTime", () => {
  it("writes the UK offset for the day, in winter and in summer", () => {
    expect(zonedDateTime("2026-12-07", "14:00", "Europe/London")).toBe("2026-12-07T14:00:00+00:00");
    expect(zonedDateTime("2026-06-01", "14:00", "Europe/London")).toBe("2026-06-01T14:00:00+01:00");
    // Clocks went forward at 01:00 UTC on Sunday 29 March 2026.
    expect(zonedDateTime("2026-03-29", "14:00", "Europe/London")).toBe("2026-03-29T14:00:00+01:00");
    expect(zonedDateTime("2026-12-07", "09:30", "America/New_York")).toBe("2026-12-07T09:30:00-05:00");
  });
});
