// Arrival dates for the deadline grader, and the fixed clock gem runs use.
// The grader uses spec 02's `estimateArrival` from @agent-ready/catalog-core,
// the same function the server uses for `estimated_arrival` and `arrive_by`, so
// the grade and the tool output cannot disagree.
import { estimateArrival } from "@agent-ready/catalog-core";
import type { Arrival, Dispatch, ShippingOption } from "@agent-ready/contracts";

/** The one documented instant gem runs use: Monday 7 December 2026, 10:00 in London (GMT). */
export const EVAL_CLOCK = "2026-12-07T10:00:00Z";

export type ArrivalEstimator = (
  option: Pick<ShippingOption, "country" | "min_days" | "max_days">,
  orderInstant: Date,
  dispatch: Dispatch,
) => Arrival;

/** Spec 02's estimate, reduced to the arrival dates the grader reads. */
export const estimateArrivalDates: ArrivalEstimator = (option, orderInstant, dispatch) =>
  estimateArrival(option, orderInstant, dispatch).estimated_arrival;
