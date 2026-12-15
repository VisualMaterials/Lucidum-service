// The product page's delivery promise names dates, so it is checked at fixed instants against the real
// catalogue's dispatch rules (14:00 Europe/London cut-off, weekdays, GB bank holidays).
import { describe, expect, it } from "vitest";
import { catalog, getItem } from "../src/lib/catalog";
import { deliveryPromise, deliveryRule } from "../src/lib/delivery";

const dispatch = catalog.store.dispatch;
const jacket = getItem("nf-001");
const at = (iso: string) => Date.parse(iso);

describe("delivery promise", () => {
  it("before the cut-off: ships today, fastest option first", () => {
    if (!jacket || !dispatch) throw new Error("fixture");
    expect(deliveryPromise(jacket.shipping, "GB", dispatch, at("2026-12-07T10:00:00Z"))).toEqual({
      orderBy: "Order by 2pm today",
      options: [
        { service: "Next day", price: { amount: "9.95", currency: "GBP" }, arrives: "Tue 8 Dec" },
        { service: "Standard", price: { amount: "3.95", currency: "GBP" }, arrives: "Wed 9 Dec – Fri 11 Dec" },
      ],
    });
  });

  it("after the cut-off and over a weekend: names the next dispatch day", () => {
    if (!jacket || !dispatch) throw new Error("fixture");
    expect(deliveryPromise(jacket.shipping, "GB", dispatch, at("2026-12-07T15:00:00Z"))?.orderBy).toBe(
      "Order by 2pm tomorrow",
    );
    const friday = deliveryPromise(jacket.shipping, "GB", dispatch, at("2026-12-11T16:00:00Z"));
    expect(friday?.orderBy).toBe("Order by 2pm Monday");
    expect(friday?.options[0]?.arrives).toBe("Tue 15 Dec");
  });

  it("says nothing it can't keep: no option for a country it doesn't ship to", () => {
    if (!jacket || !dispatch) throw new Error("fixture");
    expect(deliveryPromise(jacket.shipping, "JP", dispatch, at("2026-12-07T10:00:00Z"))).toBeUndefined();
    expect(deliveryRule(jacket.shipping, "US")).toEqual([
      { service: "Standard", price: { amount: "14.00", currency: "USD" }, arrives: "6–10 working days" },
    ]);
  });
});
