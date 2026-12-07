"use client";
// "Ask your assistant instead" (spec §6.6): the shopper's own words, shown as the tool call their assistant
// would make, and links that open a new chat with the message ready. Nothing runs on this page.
import { countryLabel, currencyFor } from "@/lib/format";
import { chatUrl, searchPrompt } from "@/lib/prompts";
import { useMarket } from "./market";

export function AskInstead({ query, compact = false }: { query: string; compact?: boolean }) {
  const country = useMarket();
  const market = { country: countryLabel(country), currency: currencyFor(country) };
  const q = query.trim().slice(0, 200);
  if (!q) return null;
  return (
    <div className={`ask-instead ${compact ? "compact" : ""}`}>
      <p className="ai-h">Ask your assistant instead</p>
      <p className="ai-call">
        <span className="sr-only">Your assistant would call search_products with the query {q}.</span>
        <span aria-hidden="true">
          search_products({"{"} query: "{q}", ship_to_country: "{country}" {"}"})
        </span>
      </p>
      <p className="ai-links">
        <a
          href={chatUrl("claude", searchPrompt(q, market, "claude"))}
          target="_blank"
          rel="noopener noreferrer"
          className="link"
        >
          Ask in Claude
        </a>
        <a
          href={chatUrl("chatgpt", searchPrompt(q, market, "chatgpt"))}
          target="_blank"
          rel="noopener noreferrer"
          className="link"
        >
          Ask in ChatGPT
        </a>
        <span className="ai-note">ChatGPT not yet tested with this store</span>
      </p>
    </div>
  );
}
