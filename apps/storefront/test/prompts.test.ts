// The assistant hand-off: Claude's documented install link, the chat links and the first messages.
import { describe, expect, it } from "vitest";
import { CLAUDE_INSTALL, chatUrl, demoPrompt, EXAMPLES, MCP_URL, productPrompt, withTool } from "../src/lib/prompts";

describe("assistant hand-off", () => {
  it("builds Claude's install link in the documented format", () => {
    const u = new URL(CLAUDE_INSTALL);
    expect(u.origin + u.pathname).toBe("https://claude.ai/customize/connectors");
    expect(u.searchParams.get("modal")).toBe("add-custom-connector");
    expect(u.searchParams.get("connectorName")).toBe("Northfield");
    expect(u.searchParams.get("connectorUrl")).toBe(MCP_URL);
    expect(CLAUDE_INSTALL).toContain("connectorUrl=https%3A%2F%2Fdry-water-8759.fly.dev%2Fmcp");
  });

  it("opens chats with the whole message, encoded", () => {
    const m = demoPrompt("jacket", "claude");
    expect(new URL(chatUrl("claude", m)).searchParams.get("q")).toBe(m);
    expect(chatUrl("claude", m).startsWith("https://claude.ai/new?q=")).toBe(true);
    expect(new URL(chatUrl("chatgpt", m)).searchParams.get("q")).toBe(m);
    expect(chatUrl("chatgpt", m).startsWith("https://chatgpt.com/?q=")).toBe(true);
  });

  it("names the tool the way each assistant does", () => {
    expect(demoPrompt("size", "claude")).toMatch(/^Using the Northfield connector: /);
    expect(demoPrompt("size", "chatgpt")).toMatch(/^Using the Northfield plugin: /);
    expect(withTool(EXAMPLES[0]?.body ?? "", "chatgpt")).toMatch(/^Using the Northfield plugin: /);
  });

  it("writes product messages for the product's category and the shopper's market", () => {
    const m = { country: "Ireland", currency: "EUR" };
    const jacket = productPrompt({ title: "Fellside Waterproof Jacket", category: "jackets" }, m);
    expect(jacket).toContain("Fellside Waterproof Jacket");
    expect(jacket).toContain("How waterproof is it");
    expect(jacket).toContain("price in EUR");
    expect(jacket).toContain("ships to Ireland");
    expect(productPrompt({ title: "Bothy 2 Tent", category: "camping" }, m)).toContain("What does it weigh");
    expect(productPrompt({ title: "Tarn Fleece Beanie", category: "accessories" }, m)).toContain("key details");
  });

  it("keeps every message short enough to read before sending, and asks for product links", () => {
    const all = [
      ...(["jacket", "size", "ship", "boot"] as const).map((id) => demoPrompt(id)),
      ...EXAMPLES.map((e) => withTool(e.body, "claude")),
    ];
    for (const p of all) {
      expect(p.length, p).toBeLessThan(450);
      expect(p, p).toMatch(/Link to (each|the|both) product page|Link to both/);
    }
  });
});
