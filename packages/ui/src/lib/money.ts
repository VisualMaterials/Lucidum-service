// Exact comparisons on the decimal strings tools return. Amounts are turned
// into whole minor units (pence, cents) so nothing is ever rounded; the views
// still show the strings exactly as returned.
import type { Currency, Money } from "@agent-ready/contracts";

const AMOUNT = /^(\d+)\.(\d{2})$/;

/** "49.00" → 4900. Undefined for anything that is not a two-place decimal string. */
export function toMinorUnits(amount: string): number | undefined {
  const match = AMOUNT.exec(amount);
  if (!match) return undefined;
  return Number(match[1]) * 100 + Number(match[2]);
}

/** 4900 → "49.00". Only used for the shopper's own budget and the gap to it. */
export function fromMinorUnits(minor: number): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(minor));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/**
 * The shopper's budget as typed ("400", "400.5", "£400.00") → a Money in the
 * basket's currency, or undefined if it is not a positive amount.
 */
export function parseBudget(input: string, currency: Currency): Money | undefined {
  const cleaned = input
    .trim()
    .replace(/^[£$€]/, "")
    .replace(/,/g, "");
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return undefined;
  const minor = Number(match[1]) * 100 + Number((match[2] ?? "0").padEnd(2, "0"));
  if (minor <= 0) return undefined;
  return { amount: fromMinorUnits(minor), currency };
}

/** Negative when a < b. Undefined if currencies differ or an amount is malformed. */
export function compareMoney(a: Money, b: Money): number | undefined {
  if (a.currency !== b.currency) return undefined;
  const x = toMinorUnits(a.amount);
  const y = toMinorUnits(b.amount);
  if (x === undefined || y === undefined) return undefined;
  return x - y;
}
