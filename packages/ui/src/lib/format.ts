import type { Money } from "@agent-ready/contracts";

/**
 * Money is shown exactly as the tool returned it: the decimal string, then the
 * ISO currency code. No parsing, rounding, symbols or conversion.
 */
export function formatMoney(money: Money): string {
  return `${money.amount} ${money.currency}`;
}

export function formatDays(min: number, max: number): string {
  if (min === max) return `${min} ${min === 1 ? "day" : "days"}`;
  return `${min}–${max} days`;
}
