// The announcement strip states a delivery promise, so its sentence is checked at fixed instants against
// the real catalogue's dispatch rules (14:00 Europe/London cut-off, weekdays, GB bank holidays).
import { describe, expect, it } from "vitest";
import { deliveryFacts } from "../src/lib/chrome";
import { clock, stripLine } from "../src/lib/strip";

const facts = deliveryFacts();
const at = (iso: string) => Date.parse(iso);

describe("announcement strip", () => {
  it("reads the facts from the catalogue", () => {
    expect(facts.dispatch?.cutoff_local).toBe("14:00");
    expect(facts.markets.find((m) => m.country === "GB")?.nextDay).toBe(true);
    expect(facts.returns).toContain("30 days");
  });

  it("counts down to today's cut-off", () => {
    expect(stripLine(facts, "GB", at("2026-12-07T10:00:00Z"))).toEqual({
      long: "Order in the next 4 h and it arrives Tuesday 8 December, by next-day delivery.",
      short: "Order in 4 h for delivery Tue 8 Dec.",
    });
    expect(stripLine(facts, "GB", at("2026-12-07T13:59:30Z"))?.long).toContain("in the next 1 min");
    expect(stripLine(facts, "GB", at("2026-12-07T11:25:00Z"))?.long).toContain("in the next 2 h 35 min");
  });

  it("names the next cut-off once today's has passed", () => {
    expect(stripLine(facts, "GB", at("2026-12-07T20:00:00Z"))?.long).toBe(
      "Order by 2pm tomorrow and it arrives Wednesday 9 December, by next-day delivery.",
    );
    // Friday evening: next dispatch is Monday
    expect(stripLine(facts, "GB", at("2026-12-11T15:00:00Z"))?.long).toBe(
      "Order by 2pm Monday and it arrives Tuesday 15 December, by next-day delivery.",
    );
  });

  it("skips the bank holidays in the catalogue", () => {
    // Christmas Eve after the cut-off: 25 and 28 December are holidays, so dispatch is Tuesday 29th
    expect(stripLine(facts, "GB", at("2026-12-24T15:00:00Z"))?.long).toBe(
      "Order by 2pm Tuesday and it arrives Wednesday 30 December, by next-day delivery.",
    );
  });

  it("gives other markets their working-day window", () => {
    expect(stripLine(facts, "DE", at("2026-12-07T10:00:00Z"))?.long).toBe(
      "Delivery to Germany in 4 to 7 working days.",
    );
    expect(stripLine(facts, "US", at("2026-12-07T10:00:00Z"))?.long).toBe(
      "Delivery to United States in 6 to 10 working days.",
    );
    expect(stripLine(facts, "XX", at("2026-12-07T10:00:00Z"))).toBeUndefined();
  });

  it("writes times the British way", () => {
    expect(clock("14:00")).toBe("2pm");
    expect(clock("09:30")).toBe("9.30am");
    expect(clock("00:00")).toBe("12am");
  });
});
