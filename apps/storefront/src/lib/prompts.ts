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

/** What the shopper typed, handed to their assistant as a search_products request (spec §6.6). */
export function searchPrompt(query: string, market: { country: string; currency: string }, provider: Provider): string {
  const q = query.trim().slice(0, 200).replace(/"/g, "'");
  return `Using the ${TOOL[provider]}: search for "${q}" for delivery to ${market.country}. Show me the best matches with the price in ${market.currency}, the sizes in stock and how soon each arrives, then tell me which you'd pick and why. Link to each product page.`;
}
