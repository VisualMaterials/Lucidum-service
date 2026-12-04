import type { Arrival, Dispatch, IsoDate, ShippingOption } from "@agent-ready/contracts";

/**
 * Delivery date estimates (phase 2, spec 02). Pure functions, no date library:
 * time zones come from the built-in `Intl` API.
 *
 * Rules:
 * - An order placed before `cutoff_local` on a dispatch day ships that day.
 *   Otherwise it ships on the next dispatch day. A dispatch day is one of
 *   `dispatch_weekdays` that is not in `holidays`. The warehouse is in GB, so
 *   its holidays stop dispatch whatever the destination.
 * - `earliest` and `latest` are `min_days` and `max_days` business days after
 *   dispatch. Business days skip weekends everywhere, and skip `holidays` for
 *   GB deliveries only (we hold no holiday data for other countries).
 * - `min_days: 0` means delivery on the dispatch day.
 * - `order_within` is the cut-off instant on the dispatch day, with the store's
 *   UTC offset on that day, e.g. "2026-12-07T14:00:00+00:00".
 */
export interface ArrivalEstimate {
  estimated_arrival: Arrival;
  /** The next dispatch cut-off. Orders placed before it ship on `dispatch_date`. */
  order_within: string;
  /** The local date the order leaves the warehouse. */
  dispatch_date: IsoDate;
}

/** The only country whose public holidays we apply to delivery days. */
export const HOLIDAY_COUNTRY = "GB";

const DAY_MS = 86_400_000;

/** Calendar date as UTC midnight ms, so date maths has no DST. */
const dateMs = (d: IsoDate): number => {
  const [y, m, day] = d.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, day);
};
const isoOf = (ms: number): IsoDate => new Date(ms).toISOString().slice(0, 10);
const addDays = (d: IsoDate, n: number): IsoDate => isoOf(dateMs(d) + n * DAY_MS);
/** ISO weekday, 1 = Monday ... 7 = Sunday. */
export const isoWeekday = (d: IsoDate): number => new Date(dateMs(d)).getUTCDay() || 7;

const partsFormatters = new Map<string, Intl.DateTimeFormat>();
function wallClock(instant: number, timeZone: string) {
  let f = partsFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    partsFormatters.set(timeZone, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(instant)).map((x) => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    minutes: Number(p.hour) * 60 + Number(p.minute),
    seconds: Number(p.second),
  };
}

/** The local calendar date of an instant in a time zone. */
export function localDate(instant: Date | number, timeZone: string): IsoDate {
  return wallClock(+instant, timeZone).date;
}

/** Offset of a time zone from UTC at an instant, in minutes (Europe/London: 0 in winter, 60 in summer). */
function offsetMinutes(instant: number, timeZone: string): number {
  const w = wallClock(instant, timeZone);
  const asUtc = dateMs(w.date) + w.minutes * 60_000 + w.seconds * 1000;
  return Math.round((asUtc - Math.floor(instant / 1000) * 1000) / 60_000);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** A local wall time on a date, as ISO 8601 with that day's offset. */
export function zonedDateTime(date: IsoDate, hhmm: string, timeZone: string): string {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  const naive = dateMs(date) + (h * 60 + m) * 60_000;
  // Two passes settle the offset, including on DST change days.
  let offset = offsetMinutes(naive, timeZone);
  offset = offsetMinutes(naive - offset * 60_000, timeZone);
  const sign = offset < 0 ? "-" : "+";
  const abs = Math.abs(offset);
  return `${date}T${pad(h)}:${pad(m)}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

const cutoffMinutes = (dispatch: Dispatch): number => {
  const [h, m] = dispatch.cutoff_local.split(":").map(Number) as [number, number];
  return h * 60 + m;
};

/** True if the warehouse dispatches on this local date. */
export function isDispatchDay(date: IsoDate, dispatch: Dispatch): boolean {
  return dispatch.dispatch_weekdays.includes(isoWeekday(date)) && !dispatch.holidays.some((h) => h.date === date);
}

/** Look at most this many days ahead for a dispatch day, so a bad config cannot loop forever. */
const MAX_SCAN_DAYS = 366;

/** The local date an order placed at `orderInstant` is dispatched. */
export function dispatchDate(orderInstant: Date | number, dispatch: Dispatch): IsoDate {
  const now = wallClock(+orderInstant, dispatch.timezone);
  let day = now.date;
  if (isDispatchDay(day, dispatch) && now.minutes < cutoffMinutes(dispatch)) return day;
  for (let i = 0; i < MAX_SCAN_DAYS; i++) {
    day = addDays(day, 1);
    if (isDispatchDay(day, dispatch)) return day;
  }
  throw new Error("No dispatch day within a year: check store.dispatch.");
}

/** `days` business days after `from`, skipping weekends and the given holidays. */
export function addBusinessDays(from: IsoDate, days: number, holidays: ReadonlySet<IsoDate>): IsoDate {
  let day = from;
  let left = days;
  while (left > 0) {
    day = addDays(day, 1);
    if (isoWeekday(day) <= 5 && !holidays.has(day)) left--;
  }
  return day;
}

/** Estimated arrival dates and the dispatch cut-off for one shipping option and one order time. */
export function estimateArrival(
  option: Pick<ShippingOption, "country" | "min_days" | "max_days">,
  orderInstant: Date | number,
  dispatch: Dispatch,
): ArrivalEstimate {
  const shipDay = dispatchDate(orderInstant, dispatch);
  const holidays: ReadonlySet<IsoDate> =
    option.country === HOLIDAY_COUNTRY ? new Set(dispatch.holidays.map((h) => h.date)) : new Set();
  return {
    estimated_arrival: {
      earliest: addBusinessDays(shipDay, option.min_days, holidays),
      latest: addBusinessDays(shipDay, option.max_days, holidays),
    },
    order_within: zonedDateTime(shipDay, dispatch.cutoff_local, dispatch.timezone),
    dispatch_date: shipDay,
  };
}
