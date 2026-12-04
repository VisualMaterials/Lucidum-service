// Delivery dates and dispatch cut-offs, as the tools return them. The views
// never compute an arrival date; they only format `estimated_arrival` and
// count down to `order_within`.
import type { Arrival, IsoDate, ShippingOption } from "@agent-ready/contracts";

/** The store's dispatch timezone (fixture `store.dispatch.timezone`). */
export const STORE_TIMEZONE = "Europe/London";

function isoDateToUtc(date: IsoDate): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  const parsed = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/** "2026-12-09" → "Wed 9 Dec". A calendar date, so formatted in UTC to avoid any shift. */
export function formatDate(date: IsoDate): string {
  const d = isoDateToUtc(date);
  if (!d) return date;
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    d,
  );
}

/** "Wed 9 Dec" or "Wed 9 – Fri 11 Dec" style range (always shows both ends in full). */
export function formatArrival(arrival: Arrival): string {
  if (arrival.earliest === arrival.latest) return formatDate(arrival.earliest);
  return `${formatDate(arrival.earliest)} – ${formatDate(arrival.latest)}`;
}

/** The option that arrives soonest (by latest, then earliest date). Only options with dates count. */
export function fastestOption(
  options: readonly ShippingOption[],
): (ShippingOption & { estimated_arrival: Arrival }) | undefined {
  let best: (ShippingOption & { estimated_arrival: Arrival }) | undefined;
  for (const option of options) {
    const a = option.estimated_arrival;
    if (!a) continue;
    const b = best?.estimated_arrival;
    if (!b || a.latest < b.latest || (a.latest === b.latest && a.earliest < b.earliest)) {
      best = option as ShippingOption & { estimated_arrival: Arrival };
    }
  }
  return best;
}

/** "3 h 20 min", "45 min", "1 min". */
export function formatDuration(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** "Mon 7 Dec, 14:00" in the store's timezone. */
export function formatCutoff(instant: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: STORE_TIMEZONE,
  })
    .format(instant)
    .replace(/ at /, ", ");
}

/**
 * "Order within 3 h 20 min for Wed 9 Dec" from the fastest option's cut-off.
 * Over a day away it names the cut-off instead ("Order by Mon 7 Dec, 14:00 for …").
 * Undefined when the option has no cut-off or arrival, or the cut-off has passed.
 */
export function cutoffMessage(option: ShippingOption, now: Date): string | undefined {
  if (!option.order_within || !option.estimated_arrival) return undefined;
  const cutoff = new Date(option.order_within);
  if (Number.isNaN(cutoff.getTime())) return undefined;
  const ms = cutoff.getTime() - now.getTime();
  if (ms <= 0) return undefined;
  const when = ms < 24 * 60 * 60_000 ? `Order within ${formatDuration(ms)}` : `Order by ${formatCutoff(cutoff)}`;
  return `${when} for ${formatArrival(option.estimated_arrival)} with ${option.service}`;
}
