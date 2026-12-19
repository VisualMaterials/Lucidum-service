// "Packing for a wet weekend" (spec storefront-finish §5.1.8, §6.7): the tool calls Northfield's
// plan_trip_kit prompt asks an assistant to make, run at build against this catalogue with the real
// server in-process (as lib/mcp-demos.ts does). The page shows each call and what it returned; the words
// around them are the store's. Delivery dates are left to the assistant, since they change by the day.
import type { KitRole, Money, SearchProductsOutput } from "@agent-ready/contracts";
import { createServer, KIT_LISTS, type KitListEntry, silentLogger } from "@agent-ready/server";
import { catalog } from "./catalog";

export const TRIP = {
  trip: "Wild camp in the Lake District, two nights, rain forecast",
  nights: 2,
  people: 2,
  ship_to_country: "GB",
  list: "wild-camp-2-nights",
} as const;

/** The words an assistant might search with for each kit role. The kit_role filter does the real work. */
const QUERY: Partial<Record<KitRole, string>> = {
  shelter: "two person tent",
  sleep: "sleeping bag",
  cooking: "stove",
  fuel: "gas canister",
  carry: "trekking pack",
  shell: "waterproof jacket",
  insulation: "insulated jacket",
  light: "headtorch",
  hydration: "water bottle",
  footwear: "walking boots",
  socks: "walking socks",
  headwear: "warm hat",
};

export interface Pick {
  id: string;
  title: string;
  /** price_from: the lowest variant price. */
  price: Money;
  in_stock: boolean;
  path: string;
}

export interface KitRow extends KitListEntry {
  call: { query: string; filters: { kit_role: KitRole; ship_to_country: string }; limit: number };
  picks: Pick[];
  /** How many to buy for the trip: one each, or one for the group. */
  qty: number;
}

export interface FieldNote {
  title: string;
  summary: string;
  rows: KitRow[];
  notSoldHere: string[];
  /** The first pick of every row, priced for the whole group, in pence. */
  totalPence: number;
  currency: string;
}

const pence = (amount: string) => {
  const [w = "0", f = ""] = amount.split(".");
  return Number(w) * 100 + Number(f.padEnd(2, "0").slice(0, 2));
};

export async function wetWeekend(): Promise<FieldNote> {
  const list = KIT_LISTS.find((l) => l.id === TRIP.list);
  if (!list) throw new Error(`Kit list ${TRIP.list} is missing`);
  const server = createServer({ catalog, rateLimit: false, ui: false, logger: silentLogger });
  const rows: KitRow[] = [];
  for (const e of list.entries) {
    const call = {
      query: QUERY[e.role] ?? e.role,
      filters: { kit_role: e.role, ship_to_country: TRIP.ship_to_country },
      limit: 2,
    };
    const res = await server.callTool("search_products", call);
    if (res.isError) throw new Error(`Field note: search_products for ${e.role} failed at build`);
    const out = res.structuredContent as unknown as SearchProductsOutput;
    rows.push({
      ...e,
      call,
      picks: out.results.map((r) => ({
        id: r.id,
        title: r.title,
        price: r.price_from,
        in_stock: r.in_stock,
        path: new URL(r.url).pathname,
      })),
      qty: e.per === "person" ? TRIP.people : 1,
    });
  }
  const first = rows.flatMap((r) => (r.picks[0] ? [{ p: r.picks[0], qty: r.qty }] : []));
  return {
    title: list.title,
    summary: list.summary,
    rows,
    notSoldHere: list.not_sold_here,
    totalPence: first.reduce((n, { p, qty }) => n + pence(p.price.amount) * qty, 0),
    currency: first[0]?.p.price.currency ?? "GBP",
  };
}

export const money = (p: number, currency: string) =>
  `${Math.floor(p / 100)}.${String(p % 100).padStart(2, "0")} ${currency}`;
