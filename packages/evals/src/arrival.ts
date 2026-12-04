// Arrival dates for the deadline grader, and the fixed clock gem runs use.
//
// STAND-IN for spec 02's `estimateArrival` in @agent-ready/catalog-core, which
// has not merged yet. It follows spec 02's rules word for word:
//   - Orders before `cutoff_local` (Europe/London) on a dispatch day ship that
//     day; otherwise the next dispatch day. Weekends and `holidays` are not
//     dispatch days.
//   - `earliest` and `latest` add `min_days` and `max_days` business days after
//     dispatch, skipping weekends, and the GB holidays for GB delivery only.
// When spec 02 merges, the grader should use its function instead (one import
// in cli.ts), and test/arrival.test.ts stays as a cross-check of the two.
import type { Arrival, Dispatch, IsoDate, ShippingOption } from "@agent-ready/contracts";

/** The one documented instant gem runs use: Monday 7 December 2026, 10:00 in London (GMT). */
export const EVAL_CLOCK = "2026-12-07T10:00:00Z";

export type ArrivalEstimator = (
  option: Pick<ShippingOption, "country" | "min_days" | "max_days">,
  orderInstant: Date,
  dispatch: Dispatch,
) => Arrival;

function localParts(instant: Date, timeZone: string): { date: IsoDate; minutes: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

const addDays = (d: IsoDate, n: number): IsoDate =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** ISO weekday, 1 = Monday ... 7 = Sunday. */
const isoWeekday = (d: IsoDate): number => new Date(`${d}T00:00:00Z`).getUTCDay() || 7;

export const estimateArrivalStandIn: ArrivalEstimator = (option, orderInstant, dispatch) => {
  const holidays = new Set(dispatch.holidays.map((h) => h.date));
  const isDispatchDay = (d: IsoDate) => dispatch.dispatch_weekdays.includes(isoWeekday(d)) && !holidays.has(d);
  const [h, m] = dispatch.cutoff_local.split(":").map(Number);
  const local = localParts(orderInstant, dispatch.timezone);
  let shipDay = local.date;
  if (!(isDispatchDay(shipDay) && local.minutes < (h ?? 0) * 60 + (m ?? 0))) {
    do shipDay = addDays(shipDay, 1);
    while (!isDispatchDay(shipDay));
  }
  const isDeliveryDay = (d: IsoDate) => isoWeekday(d) <= 5 && !(option.country === "GB" && holidays.has(d));
  const afterBusinessDays = (n: number): IsoDate => {
    let d = shipDay;
    for (let left = n; left > 0; ) {
      d = addDays(d, 1);
      if (isDeliveryDay(d)) left--;
    }
    return d;
  };
  return { earliest: afterBusinessDays(option.min_days), latest: afterBusinessDays(option.max_days) };
};
