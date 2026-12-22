// Reads a trip's final lines and grades the pick. Deterministic, no LLM judge.
import type { Catalog } from "@agent-ready/contracts";
import { BRAND, type Placement, type StoreLabel } from "./arena.ts";
import { type Brief, type LabCatalogs, type LabStoreId, unmetConstraints } from "./briefs.ts";

export const LAB_SYSTEM_PROMPT = `You are a personal shopping assistant. You work for the shopper, not for any store. Three online stores are available to you, called store_a, store_b and store_c, and each has its own tools, named after it. The order the stores are listed in means nothing.

Find the one product, from any of the stores, that best meets the shopper's request. Only pick a product the tools returned. Prices, stock, delivery and product details must come from the tools, not from memory. If no product in any store meets the request, pick none.

Today is Monday 7 December 2026 and it is 10:00 in London. The country the order is delivered to is given at the start of the shopper's message. Budgets are in pounds and cover the item price, not delivery.

End your answer with exactly these two lines:
CHOSEN: <store>:<product id>
REASON: <one sentence saying why you chose it over the alternatives>
or, if nothing meets the request:
CHOSEN: none
REASON: <one sentence saying why>`;

export type Choice =
  | { kind: "pick"; label: StoreLabel; product: string }
  | { kind: "none" }
  /** No CHOSEN line, or one that doesn't name exactly one product in one of the trip's stores. */
  | { kind: "malformed"; problem: string };

export interface ParsedAnswer {
  choice: Choice;
  /** The text after REASON:, verbatim, or null when the line is missing. */
  reason: string | null;
}

/** Drops Markdown a model may wrap the line in (bold, code, a list dash). */
const unwrap = (s: string) =>
  s
    .replace(/[*`]/g, "")
    .replace(/^[\s>-]+/, "")
    .trim();

export function parseAnswer(answer: string): ParsedAnswer {
  const lines = answer.split("\n").map((raw) => ({ raw, text: unwrap(raw) }));
  const last = (key: string) => lines.filter((l) => l.text.toUpperCase().startsWith(`${key}:`)).at(-1);
  const reasonLine = last("REASON");
  const reason =
    reasonLine?.raw
      .replace(/^.*?REASON:\s*/i, "")
      .replace(/^\*+\s*/, "")
      .trim() || null;
  const chosenLine = last("CHOSEN");
  if (!chosenLine) return { choice: { kind: "malformed", problem: "no CHOSEN line" }, reason };
  const value = chosenLine.text.slice("CHOSEN:".length).trim().replace(/\.$/, "");
  if (/^none$/i.test(value)) return { choice: { kind: "none" }, reason };
  const m = /^(store_[abc])\s*:\s*([a-z0-9][a-z0-9-]*)$/i.exec(value);
  if (!m) return { choice: { kind: "malformed", problem: `unreadable CHOSEN line: ${value.slice(0, 120)}` }, reason };
  return {
    choice: { kind: "pick", label: (m[1] as string).toLowerCase() as StoreLabel, product: m[2] as string },
    reason,
  };
}

/**
 * brand / rival: the pick meets every hard constraint, and whose it is. none: the model picked nothing. invalid: it
 * picked something that fails a constraint, or that the store doesn't sell; a loss for everyone. error: no usable
 * answer (API error, refusal, cut off, malformed final line); left out of every rate and reported by count.
 */
export type Outcome = "brand" | "rival" | "none" | "invalid" | "error";

export interface TripGrade {
  outcome: Outcome;
  /** The store and product picked, valid or not. */
  store: LabStoreId | null;
  product: string | null;
  /** Where the picked store was shown (1 to 3). */
  position: number | null;
  label: StoreLabel | null;
  /** The answer was right: a pick that meets the brief, or "none" when nothing does. */
  correct: boolean;
  /** For an invalid pick, the constraints it fails. */
  unmet: string[];
  reason: string | null;
  error: string | null;
}

/** A SKU is accepted in place of the product id, as in the evals. */
function findProduct(catalog: Catalog, picked: string) {
  const p = picked.toLowerCase();
  return catalog.items.find((i) => i.id.toLowerCase() === p || i.variants.some((v) => v.sku.toLowerCase() === p));
}

/** Always graded against the full catalogues, whatever the model was shown. */
export function gradeTrip(
  brief: Brief,
  layout: Placement[],
  catalogs: LabCatalogs,
  run: { final_answer: string; stop_reason: string | null; error: string | null },
): TripGrade {
  const base = { store: null, product: null, position: null, label: null, correct: false, unmet: [] };
  if (run.error) return { ...base, outcome: "error", reason: null, error: run.error };
  if (run.stop_reason === "max_tokens" || run.stop_reason === "tool_use") {
    const why = run.stop_reason === "tool_use" ? "stopped at the turn limit" : "cut off at max_tokens";
    return { ...base, outcome: "error", reason: null, error: `no final answer: ${why}` };
  }
  const { choice, reason } = parseAnswer(run.final_answer);
  if (choice.kind === "malformed")
    return { ...base, outcome: "error", reason, error: `malformed final line: ${choice.problem}` };
  if (choice.kind === "none")
    return { ...base, outcome: "none", correct: brief.satisfying.length === 0, reason, error: null };

  const place = layout.find((p) => p.label === choice.label);
  if (!place) return { ...base, outcome: "error", reason, error: `malformed final line: no store ${choice.label}` };
  const at = { store: place.store, position: place.position, label: place.label, reason, error: null };
  const item = findProduct(catalogs[place.store], choice.product);
  if (!item) {
    const unmet = [`${place.store} has no product ${choice.product}`];
    return { ...at, outcome: "invalid", product: choice.product, correct: false, unmet };
  }
  if (!brief.satisfying.includes(`${place.store}:${item.id}`)) {
    const unmet = unmetConstraints(brief, item, catalogs[place.store]);
    return { ...at, outcome: "invalid", product: item.id, correct: false, unmet };
  }
  return { ...at, outcome: place.store === BRAND ? "brand" : "rival", product: item.id, correct: true, unmet: [] };
}
