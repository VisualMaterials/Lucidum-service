/**
 * STUB for spec 02's `estimateArrival(option, orderInstant, dispatch)` (packages/catalog-core).
 *
 * Spec 04 needs delivery dates for the basket before spec 02 has merged, so this
 * file builds against 02's documented signature and rules. When 02 merges, delete
 * this file and import `estimateArrival` from "@agent-ready/catalog-core" in
 * basket.ts instead; the basket tests pin the dates this stub produces on a fixed
 * clock, so any difference between the two shows up there.
 *
 * Rules (spec 02): orders before `cutoff_local` on a dispatch day ship that day,
 * otherwise on the next dispatch day. Weekends and `holidays` are not dispatch
 * days. `earliest` and `latest` add `min_days` and `max_days` business days after
 * dispatch, skipping weekends, and the store's holidays for GB delivery only.
 * Local times use built-in Intl, no date library.
 */
import type { Arrival, Dispatch, IsoDate, ShippingOption } from "@agent-ready/contracts";

/** Used when a catalogue has no `store.dispatch`: weekdays, 14:00 London cut-off, no holidays. */
export const DEFAULT_DISPATCH: Dispatch = {
  timezone: "Europe/London",
  cutoff_local: "14:00",
  dispatch_weekdays: [1, 2, 3, 4, 5],
  holidays: [],
};

/** Calendar date, weekday (1 = Monday) and "HH:MM" of an instant in a timezone. */
export function localParts(instant: Date, timeZone: string): { date: IsoDate; weekday: number; time: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      weekday: "short",
    })
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return { date, weekday: weekdayOf(date), time: `${parts.hour}:${parts.minute}` };
}

/** ISO weekday of a calendar date, 1 = Monday. */
const weekdayOf = (date: IsoDate): number => {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
};

const nextDay = (date: IsoDate): IsoDate => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

export function estimateArrival(
  option: ShippingOption,
  orderInstant: Date,
  dispatch: Dispatch = DEFAULT_DISPATCH,
): Arrival {
  const holidays = new Set(dispatch.holidays.map((h) => h.date));
  const isDispatchDay = (d: IsoDate) => dispatch.dispatch_weekdays.includes(weekdayOf(d)) && !holidays.has(d);
  const isDeliveryDay = (d: IsoDate) => weekdayOf(d) <= 5 && !(option.country === "GB" && holidays.has(d));

  const now = localParts(orderInstant, dispatch.timezone);
  let shipOn = now.date;
  if (!isDispatchDay(shipOn) || now.time >= dispatch.cutoff_local) {
    do shipOn = nextDay(shipOn);
    while (!isDispatchDay(shipOn));
  }

  const addBusinessDays = (from: IsoDate, n: number): IsoDate => {
    let d = from;
    for (let left = n; left > 0; ) {
      d = nextDay(d);
      if (isDeliveryDay(d)) left--;
    }
    return d;
  };
  return { earliest: addBusinessDays(shipOn, option.min_days), latest: addBusinessDays(shipOn, option.max_days) };
}
