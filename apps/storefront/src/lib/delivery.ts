// The delivery promise on the product page (spec §6.2): each shipping option for the shopper's country,
// with its arrival dates worked out from the catalogue's dispatch rules (the spec 02 estimator, the same
// one get_shipping_options uses). Pure, so it is tested at fixed instants.
import { estimateArrival, localDate } from "@agent-ready/catalog-core/arrival";
import type { Dispatch, Money, ShippingOption } from "@agent-ready/contracts/browser";
import { countryLabel } from "./format";
import { clock } from "./strip";

const day = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );

/** "Thu 10 Dec", or "Thu 10 Dec – Mon 14 Dec". */
export const arrivalRange = (earliest: string, latest: string) =>
  earliest === latest ? day(earliest) : `${day(earliest)} – ${day(latest)}`;

export interface DeliveryOption {
  service: string;
  price: Money;
  arrives: string;
}

export interface DeliveryPromise {
  /** "Order by 2pm today" / "Order by 2pm tomorrow" / "Order by 2pm Monday". */
  orderBy: string;
  /** Fastest first. */
  options: DeliveryOption[];
}

/** The promise for one item, one country, at one instant; undefined when it doesn't ship there. */
export function deliveryPromise(
  shipping: ShippingOption[],
  country: string,
  dispatch: Dispatch,
  now: number,
): DeliveryPromise | undefined {
  const here = shipping.filter((s) => s.country === country).sort((a, b) => a.max_days - b.max_days);
  const first = here[0];
  if (!first) return undefined;
  const est = estimateArrival(first, now, dispatch);
  const tz = dispatch.timezone;
  const when =
    est.dispatch_date === localDate(now, tz)
      ? "today"
      : est.dispatch_date === localDate(now + 86_400_000, tz)
        ? "tomorrow"
        : new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(
            new Date(`${est.dispatch_date}T00:00:00Z`),
          );
  return {
    orderBy: `Order by ${clock(dispatch.cutoff_local)} ${when}`,
    options: here.map((s) => {
      const a = estimateArrival(s, now, dispatch).estimated_arrival;
      return { service: s.service, price: s.price, arrives: arrivalRange(a.earliest, a.latest) };
    }),
  };
}

/** The same promise stated as rules, for the static HTML before the clock is read. */
export function deliveryRule(shipping: ShippingOption[], country: string): DeliveryOption[] {
  return shipping
    .filter((s) => s.country === country)
    .sort((a, b) => a.max_days - b.max_days)
    .map((s) => ({
      service: s.service,
      price: s.price,
      arrives:
        s.min_days === s.max_days
          ? `${s.max_days} working day${s.max_days === 1 ? "" : "s"}`
          : `${s.min_days}–${s.max_days} working days`,
    }));
}

export const shipsToLine = (shipping: ShippingOption[]) =>
  [...new Set(shipping.map((s) => s.country))].map(countryLabel).join(", ");
