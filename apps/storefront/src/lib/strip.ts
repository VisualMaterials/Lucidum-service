// The announcement strip's sentence (spec §4.4.1): pure, so it is tested at fixed instants.
import { estimateArrival, localDate } from "@agent-ready/catalog-core/arrival";
import type { DeliveryFacts } from "./chrome";
import { countryLabel } from "./format";

const longDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );

const weekday = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

/** "14:00" -> "2pm", "09:30" -> "9.30am" (British style). */
export function clock(hhmm: string) {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${h12}${suffix}` : `${h12}.${String(m).padStart(2, "0")}${suffix}`;
}

function remaining(ms: number) {
  const mins = Math.max(1, Math.floor(ms / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export interface StripLine {
  long: string;
  /** For small screens: the same fact in fewer words. */
  short: string;
}

/** The sentence for one market at one instant. Exported for the tests. */
export function stripLine(facts: DeliveryFacts, country: string, now: number): StripLine | undefined {
  const market = facts.markets.find((m) => m.country === country);
  if (!market) return undefined;
  if (market.nextDay && facts.dispatch) {
    const tz = facts.dispatch.timezone;
    const est = estimateArrival({ country, min_days: 1, max_days: 1 }, now, facts.dispatch);
    const arrives = est.estimated_arrival.earliest;
    const left = Date.parse(est.order_within) - now;
    if (est.dispatch_date === localDate(now, tz) && left > 0) {
      return {
        long: `Order in the next ${remaining(left)} and it arrives ${longDate(arrives)}, by next-day delivery.`,
        short: `Order in ${remaining(left)} for delivery ${shortDate(arrives)}.`,
      };
    }
    // Past today's cut-off (or not a dispatch day): name the next cut-off, then the day it arrives.
    const cutoff = clock(facts.dispatch.cutoff_local);
    const when = est.dispatch_date === localDate(now + 86_400_000, tz) ? "tomorrow" : weekday(est.dispatch_date);
    return {
      long: `Order by ${cutoff} ${when} and it arrives ${longDate(arrives)}, by next-day delivery.`,
      short: `Order by ${cutoff} ${when} for delivery ${shortDate(arrives)}.`,
    };
  }
  if (market.max > 0) {
    const span = market.min === market.max ? `${market.max}` : `${market.min} to ${market.max}`;
    const line = `Delivery to ${countryLabel(country)} in ${span} working days.`;
    return { long: line, short: line };
  }
  return undefined;
}
