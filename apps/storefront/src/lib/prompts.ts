// First messages for a shopper's assistant, and the links that open them in a new chat.
//
// How these are written: name the tool so the assistant reaches for Northfield (Claude calls it a
// connector, ChatGPT a plugin); give a real situation (a trip, a budget, a size); ask for the facts the
// tools actually return (ratings, weight, sizes in stock, price in the shopper's currency, delivery); and
// end with something useful (a recommendation, links to the product pages).
//
// The chat links (claude.ai/new?q=, chatgpt.com/?q=) aren't in either provider's documentation. Taylor
// tested both on 3 December 2026: each opens a new chat with the message in the box. The buttons that
// use them also copy the message, so they still work if a provider changes this.
import type { CatalogItem } from "@agent-ready/contracts/browser";
import type { DemoId } from "@/components/try-mcp-button";

export const MCP_URL = "https://dry-water-8759.fly.dev/mcp";
/**
 * Claude's documented install link: opens Add custom connector with the name and address filled in; the
 * user reviews and confirms (claude.com/docs/connectors/building/directory-vs-custom.md, checked 3 Dec 2026).
 */
export const CLAUDE_INSTALL = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Northfield&connectorUrl=${encodeURIComponent(MCP_URL)}`;

export type Provider = "claude" | "chatgpt";
const TOOL: Record<Provider, string> = { claude: "Northfield connector", chatgpt: "Northfield plugin" };

const DEMO: Record<DemoId, string> = {
  jacket:
    "I'm walking in the Lake District this spring and need a waterproof jacket for under £150, delivered to the UK. Show me what Northfield has, with each jacket's price, waterproof rating, weight and the sizes in stock, then tell me which you'd pick and why. Link to each product page.",
  size: "Is the Fellside Waterproof Jacket in stock in medium, for delivery to the UK? If medium is out, tell me which sizes are available, what it costs, and the delivery options and times. Link to the product page.",
  ship: "I'd like the Bothy 2 Tent delivered to Ireland. What are the delivery options, what does each cost in euros, and how many days does each take? Also tell me what the tent weighs and whether it's in stock. Link to the product page.",
  boot: "Tell me about the Scree Mid Hiking Boot: what it's made of, whether it's waterproof, what a pair weighs, which UK sizes are in stock right now, and the price in pounds. Link to the product page.",
};

export function demoPrompt(id: DemoId, provider: Provider = "claude"): string {
  return `Using the ${TOOL[provider]}: ${DEMO[id]}`;
}

/** A first message about one product, shaped by its category and the shopper's market. */
export function productPrompt(
  item: Pick<CatalogItem, "title" | "category">,
  market: { country: string; currency: string },
  provider: Provider = "claude",
): string {
  const ask: Record<string, string> = {
    jackets: "How waterproof is it, what's it made of, what does it weigh, and which sizes are in stock?",
    footwear: "What's it made of, is it waterproof, what does a pair weigh, and which sizes are in stock?",
    camping: "What does it weigh, what is it designed for, and is it in stock?",
  };
  const question = ask[item.category] ?? "What are the key details (size, weight, materials), and is it in stock?";
  const body = `${question} Then tell me the price in ${market.currency}, whether it ships to ${market.country}, and the delivery options and times.`;
  return `Using the ${TOOL[provider]}: tell me about the ${item.title}. ${body} Link to the product page.`;
}

/** Three first messages for the page the Ask panel opens on (spec §6.1). */
export function pagePrompts(
  page: { product?: { title: string; category: string }; category?: string },
  market: { country: string; currency: string },
  provider: Provider,
): { label: string; text: string }[] {
  const t = TOOL[provider];
  if (page.product) {
    const p = page.product;
    return [
      { label: `About the ${p.title}`, text: productPrompt(p, market, provider) },
      {
        label: "Which size?",
        text: `Using the ${t}: what size should I get in the ${p.title}? Use recommend_size: ask me for the one measurement it needs and tell me how to take it, then give me the size, whether it's in stock for delivery to ${market.country}, and the fit note.`,
      },
      {
        label: "What goes with it?",
        text: `Using the ${t}: what does Northfield sell that goes with the ${p.title}? Use its compatibility details and the compatible_with filter, show each item with its price in ${market.currency} and whether it ships to ${market.country}, and link to each product page.`,
      },
    ];
  }
  if (page.category) {
    const c = page.category.toLowerCase();
    return [
      {
        label: `Pick me the best ${c}`,
        text: `Using the ${t}: I'm walking in the Lake District in the wet. Which of Northfield's ${c} would you pick, and why? Show the price in ${market.currency}, the sizes in stock and delivery to ${market.country}, and link to each product page.`,
      },
      {
        label: "What arrives in time?",
        text: `Using the ${t}: I leave for the hills in five days. Which of Northfield's ${c} can reach me in ${market.country} before then? Use search_products with arrive_by, and show each with its price and delivery dates.`,
      },
      {
        label: "Compare two",
        text: `Using the ${t}: compare two of Northfield's ${c} side by side: price in ${market.currency}, weight, materials, what each is best for and what's in stock. Then tell me which you'd take for a wet weekend.`,
      },
    ];
  }
  return (["jacket", "size", "ship"] as const).map((id) => ({
    label: { jacket: "A jacket under £150", size: "Is it in stock?", ship: "Delivery to Ireland" }[id],
    text: demoPrompt(id, provider),
  }));
}

/** Example questions for the Connect page: each opens in Claude or ChatGPT with the message ready to send. */
export const EXAMPLES: { body: string; see: string }[] = [
  { body: DEMO.jacket, see: "A shortlist with prices, ratings and sizes, and a pick" },
  { body: DEMO.size, see: "Stock for that size, the price and delivery" },
  {
    body: "Compare the Hearth -5 and Hearth Synthetic sleeping bags for a spring camping trip in the Lake District, where nights get down to about 2°C. Give me each bag's comfort and limit temperatures, weight, fill and price, and tell me which you'd take. Link to both.",
    see: "Both bags side by side, and which suits 2°C",
  },
  { body: DEMO.ship, see: "Delivery options, costs and days, plus weight and stock" },
];
export const withTool = (body: string, provider: Provider) => `Using the ${TOOL[provider]}: ${body}`;

export const chatUrl = (provider: Provider, prompt: string) =>
  provider === "claude"
    ? `https://claude.ai/new?q=${encodeURIComponent(prompt)}`
    : `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`;

/**
 * The bag, handed to the shopper's assistant (spec §6.8): the same signed basket handle, so the assistant
 * picks up these exact lines with get_basket, can change them, and ends with start_checkout's link.
 */
export function bagPrompt(basketId: string, country: string, provider: Provider): string {
  return `Using the ${TOOL[provider]}: open my basket with get_basket (basket_id "${basketId}"). Check that everything is in stock and tell me when it would arrive in ${country}. If something in it needs a part I haven't got, such as fuel for a stove, suggest one that fits with its price, but don't add it unless I say so. Then give me the checkout link from start_checkout.`;
}

/** "Plan your own" from the field note (spec §6.7): the plan_trip_kit steps, as a first message. */
export function tripPrompt(country: string, provider: Provider): string {
  return `Using the ${TOOL[provider]}: help me plan kit for a trip. I'll tell you where, how many nights, how many of us and the day we leave; delivery to ${country}. Start from one of Northfield's kit lists if one fits, skip anything I already own, and search once for each thing we still need, so it arrives the day before we go. Use recommend_size for anything that comes in sizes. Show each item with its price and delivery dates, then the total. Ask me about the trip first.`;
}

export const EXCHANGE_REASONS = {
  too_small: "It's too small",
  too_big: "It's too big",
  not_as_expected: "It's not what I expected",
  other: "Another reason",
} as const;
export type ExchangeReason = keyof typeof EXCHANGE_REASONS;

/** An exchange from the account page, for the shopper's assistant to make with request_exchange (spec §6.9). */
export function exchangePrompt(
  x: { orderId: string; title: string; from: string; to: string; sku: string; newSku: string; reason: ExchangeReason },
  provider: Provider,
): string {
  return `Using the ${TOOL[provider]}: I'd like to exchange the ${x.title} (${x.from}) from order ${x.orderId} for ${x.to}. Reason: ${EXCHANGE_REASONS[x.reason].toLowerCase()}. Sign me in to my Northfield account if you need to, then call request_exchange with order_id "${x.orderId}", sku "${x.sku}", new_sku "${x.newSku}" and reason "${x.reason}". Tell me whether it's accepted, the reference, and what I need to send back by when.`;
}

/** What the shopper typed, handed to their assistant as a search_products request (spec §6.6). */
export function searchPrompt(query: string, market: { country: string; currency: string }, provider: Provider): string {
  const q = query.trim().slice(0, 200).replace(/"/g, "'");
  return `Using the ${TOOL[provider]}: search for "${q}" for delivery to ${market.country}. Show me the best matches with the price in ${market.currency}, the sizes in stock and how soon each arrives, then tell me which you'd pick and why. Link to each product page.`;
}
