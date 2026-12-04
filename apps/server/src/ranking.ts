import type { CatalogItem } from "@agent-ready/contracts";

/**
 * Search ranking: a transparent, keyword-based score. No hidden boosting.
 *
 *   score(item, query) = Σ over distinct query terms t of  max { w(f) : field f of item contains t }
 *
 * Field weights w(f):
 *
 *   | field                | weight |
 *   | -------------------- | ------ |
 *   | title                | 3      |
 *   | tags                 | 2      |
 *   | category             | 2      |
 *   | brand                | 1      |
 *   | attribute values     | 1      |
 *   | description          | 1      |
 *
 * Terms: the query and each field are lower-cased and split on anything that is
 * not a letter or digit. Single letters and a short stop-word list are dropped.
 * A trailing "s" is removed from words longer than three letters (not "ss"), so
 * "boots" matches "boot". Matching is on whole terms, not substrings.
 *
 * Each query term counts once, at the weight of the best field it appears in.
 * Items scoring 0 are not matches. Results sort by score, highest first; ties
 * break by product id ascending so output is deterministic.
 *
 * Filters (category, price, stock, ship-to country, arrive_by, compatible_with,
 * kit_role) only include or exclude an item. They never change its score. Stock does not affect ranking: whether
 * in-stock items should rank higher is an open question for Taylor (spec 02,
 * open question 1), so ranking stays purely by relevance until that is decided.
 */
export const FIELD_WEIGHTS = {
  title: 3,
  tags: 2,
  category: 2,
  brand: 1,
  attributes: 1,
  description: 1,
} as const;

type Field = keyof typeof FIELD_WEIGHTS;

export const STOP_WORDS: ReadonlySet<string> = new Set([
  "a",
  "an",
  "and",
  "any",
  "for",
  "i",
  "in",
  "is",
  "me",
  "my",
  "of",
  "on",
  "or",
  "some",
  "the",
  "to",
  "with",
]);

export function terms(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (!raw || STOP_WORDS.has(raw)) continue;
    if (raw.length === 1 && !/\p{N}/u.test(raw)) continue;
    out.push(stem(raw));
  }
  return out;
}

function stem(term: string): string {
  return term.length > 3 && term.endsWith("s") && !term.endsWith("ss") ? term.slice(0, -1) : term;
}

function fieldTerms(item: CatalogItem): Record<Field, Set<string>> {
  return {
    title: new Set(terms(item.title)),
    tags: new Set(item.tags.flatMap(terms)),
    category: new Set(terms(item.category)),
    brand: new Set(terms(item.brand)),
    attributes: new Set(Object.values(item.attributes).flatMap(terms)),
    description: new Set(terms(item.description)),
  };
}

const FIELDS = Object.keys(FIELD_WEIGHTS) as Field[];

export function score(item: CatalogItem, query: string): number {
  const queryTerms = new Set(terms(query));
  if (queryTerms.size === 0) return 0;
  const fields = fieldTerms(item);
  let total = 0;
  for (const t of queryTerms) {
    let best = 0;
    for (const f of FIELDS) if (fields[f].has(t)) best = Math.max(best, FIELD_WEIGHTS[f]);
    total += best;
  }
  return total;
}

/** Score every item, drop non-matches, sort by score desc then id asc. */
export function rank<T extends CatalogItem>(items: readonly T[], query: string): { item: T; score: number }[] {
  return items
    .map((item) => ({ item, score: score(item, query) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || (a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0));
}
