// The "Try the MCP" questions and their answers, computed at build time by calling the real tools
// in-process (createServer().callTool): the same code and catalogue the live server uses, so the
// answers can't drift from the catalogue. On the deployed site the panel calls the live server instead.
import { createServer, silentLogger } from "@agent-ready/server";
import type { DemoId } from "@/components/try-mcp-button";
import { catalog, items, photographed } from "./catalog";

export interface Demo {
  id: DemoId;
  ask: string;
  tool: "search_products" | "check_availability" | "get_shipping_options" | "get_product";
  arguments: Record<string, unknown>;
  /** The tool's structuredContent, exactly as the server returned it. */
  result: unknown;
}

const QUESTIONS: Omit<Demo, "result">[] = [
  {
    id: "jacket",
    ask: "Find me a waterproof jacket under £150 that ships to the UK.",
    tool: "search_products",
    arguments: {
      query: "waterproof jacket",
      filters: { category: "jackets", max_price: 150, currency: "GBP", ship_to_country: "GB" },
      limit: 3,
    },
  },
  {
    id: "size",
    ask: "Is the Fellside jacket in stock in medium, delivered to the UK?",
    tool: "check_availability",
    arguments: { sku: "NF-001-M", quantity: 1, ship_to_country: "GB" },
  },
  {
    id: "ship",
    ask: "How fast can the Bothy 2 tent get to Ireland, and what does delivery cost?",
    tool: "get_shipping_options",
    arguments: { sku: "NF-010-STD", ship_to_country: "IE" },
  },
  {
    id: "boot",
    ask: "Tell me about the Scree Mid boot: sizes, weight and what it's made of.",
    tool: "get_product",
    arguments: { id: "nf-005" },
  },
];

/** The demo questions as a shopper would type them, for buttons that open each film. */
export const DEMO_ASKS: { id: DemoId; ask: string }[] = QUESTIONS.map(({ id, ask }) => ({ id, ask }));

export interface DemoData {
  demos: Demo[];
  /** Products with studio photography, so the panel can show their photo. */
  photographed: string[];
  /** Every product's title and category, so the panel can suggest questions about the page it opens on. */
  products: Record<string, { title: string; category: string }>;
}

export async function getDemoData(): Promise<DemoData> {
  const server = createServer({ catalog, rateLimit: false, ui: false, logger: silentLogger });
  const demos: Demo[] = [];
  for (const q of QUESTIONS) {
    const res = await server.callTool(q.tool, q.arguments);
    if (res.isError || !res.structuredContent) throw new Error(`Demo "${q.id}": ${q.tool} returned an error at build`);
    demos.push({ ...q, result: res.structuredContent });
  }
  return {
    demos,
    photographed: photographed.map((p) => p.id),
    products: Object.fromEntries(items.map((i) => [i.id, { title: i.title, category: i.category }])),
  };
}
