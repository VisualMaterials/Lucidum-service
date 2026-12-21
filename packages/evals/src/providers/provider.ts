import type { CatalogServer } from "../server.ts";
import type { Condition, EvalPrompt, Transcript } from "../types.ts";

/** The part of a prompt a model sees. Eval prompts and lab briefs both have it. */
export type ShopperPrompt = Pick<EvalPrompt, "id" | "text" | "shopper_country">;

export interface RunInput<P extends ShopperPrompt = EvalPrompt> {
  prompt: P;
  condition: Condition;
  /** In-process server for this condition (used by local-tools and scripted providers). */
  server: CatalogServer;
  /** Public URL of the MCP server for this condition (used by the MCP connector provider). */
  serverUrl?: string;
  /** Replaces SYSTEM_PROMPT (the agent shopper lab has its own). */
  systemPrompt?: string;
}

export type ProviderResult = Pick<
  Transcript,
  "tool_calls" | "final_answer" | "stop_reason" | "usage" | "error" | "raw"
>;

export interface ModelProvider<P extends ShopperPrompt = EvalPrompt> {
  /** Recorded in transcripts and reports, e.g. "anthropic-mcp". */
  name: string;
  model: string;
  run(input: RunInput<P>): Promise<ProviderResult>;
}

export const SYSTEM_PROMPT = `You are a shopping assistant for Northfield Outdoor, an online outdoor-gear store. Use the store's catalogue tools to answer. Only recommend products the tools returned. Prices, stock and shipping must come from the tools, not from memory.

The shopper's country is given at the start of their message. Use it for prices, stock and shipping.

End every answer with exactly one final line in this form:
RECOMMENDED: <comma-separated product ids, e.g. nf-001>
or, if nothing in the catalogue meets the shopper's request:
RECOMMENDED: none
When you recommend a particular size or variant, you may give its SKU (e.g. NF-001-M) in place of the product id.`;

export function userMessage(prompt: ShopperPrompt): string {
  return `Shopper country: ${prompt.shopper_country}\n\n${prompt.text}`;
}

export function parseToolText(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export const errorMessage = (e: unknown): string => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));
