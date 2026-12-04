// Checks the request each Claude provider sends and how it reads the response,
// using a fake fetch. No key, no network.
import { loadCatalog } from "@agent-ready/catalog-core";
import { describe, expect, it } from "vitest";
import { loadPrompts } from "../src/prompts.ts";
import { anthropicLocalProvider, anthropicMcpProvider, MCP_BETA } from "../src/providers/anthropic.ts";
import { createEvalServer } from "../src/server.ts";

const prompt = loadPrompts().find((p) => p.id === "avail-01");
if (!prompt) throw new Error("fixture prompt missing");
const server = createEvalServer(loadCatalog());

function fakeFetch(responses: unknown[]) {
  const requests: Array<{ url: string; headers: Headers; body: Record<string, unknown> }> = [];
  const fn = async (url: string | URL | Request, init?: RequestInit) => {
    requests.push({
      url: String(url),
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
    });
    const body = responses[requests.length - 1];
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
  return { fn: fn as typeof fetch, requests };
}

const message = (content: unknown[], stop_reason: string) => ({
  id: "msg_1",
  type: "message",
  role: "assistant",
  model: "claude-opus-5-5",
  content,
  stop_reason,
  stop_sequence: null,
  usage: { input_tokens: 100, output_tokens: 20 },
});

describe("anthropicMcpProvider", () => {
  it("attaches the server with the MCP connector and records mcp tool calls", async () => {
    const f = fakeFetch([
      message(
        [
          {
            type: "mcp_tool_use",
            id: "t1",
            name: "check_availability",
            server_name: "northfield-catalogue",
            input: { sku: "NF-001-M", quantity: 1, ship_to_country: "GB" },
          },
          {
            type: "mcp_tool_result",
            tool_use_id: "t1",
            is_error: false,
            content: [{ type: "text", text: '{"available":false,"reason":"OUT_OF_STOCK"}' }],
          },
          { type: "text", text: "Sorry, it's out of stock.\nRECOMMENDED: none" },
        ],
        "end_turn",
      ),
    ]);
    const p = anthropicMcpProvider({ apiKey: "sk-test-not-real", model: "claude-opus-5-5", fetch: f.fn });
    const res = await p.run({ prompt, condition: "full", server, serverUrl: "https://mcp.example/mcp" });

    const req = f.requests[0];
    expect(req?.url).toContain("/v1/messages");
    expect(req?.headers.get("anthropic-beta")).toContain(MCP_BETA);
    expect(req?.body).toMatchObject({
      model: "claude-opus-5-5",
      mcp_servers: [{ type: "url", url: "https://mcp.example/mcp", name: "northfield-catalogue" }],
      tools: [{ type: "mcp_toolset", mcp_server_name: "northfield-catalogue" }],
    });
    expect(req?.body).not.toHaveProperty("fallbacks");
    expect(res.error).toBeNull();
    expect(res.tool_calls).toEqual([
      {
        name: "check_availability",
        input: { sku: "NF-001-M", quantity: 1, ship_to_country: "GB" },
        output: { available: false, reason: "OUT_OF_STOCK" },
        is_error: false,
      },
    ]);
    expect(res.final_answer).toMatch(/RECOMMENDED: none$/);
    expect(res.usage).toEqual({ input_tokens: 100, output_tokens: 20 });
  });
});

describe("anthropicLocalProvider", () => {
  it("runs the tool loop against the in-process server", async () => {
    const f = fakeFetch([
      message(
        [
          {
            type: "tool_use",
            id: "t1",
            name: "check_availability",
            input: { sku: "NF-001-M", quantity: 1, ship_to_country: "GB" },
          },
        ],
        "tool_use",
      ),
      message([{ type: "text", text: "Out of stock.\nRECOMMENDED: nf-001" }], "end_turn"),
    ]);
    const p = anthropicLocalProvider({ apiKey: "sk-test-not-real", model: "claude-opus-5-5", fetch: f.fn });
    const res = await p.run({ prompt, condition: "full", server });
    expect(f.requests).toHaveLength(2);
    const [first, second] = f.requests;
    if (!first || !second) throw new Error("expected two requests");
    expect((first.body.tools as Array<{ name: string }>).map((t) => t.name)).toEqual([
      "search_products",
      "get_product",
      "check_availability",
      "get_shipping_options",
      "recommend_size",
    ]);
    const sentBack = (second.body.messages as Array<{ content: unknown }>)[2]?.content as Array<{
      type: string;
      content: string;
    }>;
    expect(sentBack[0]?.type).toBe("tool_result");
    expect(JSON.parse(sentBack[0]?.content ?? "{}")).toMatchObject({ reason: "OUT_OF_STOCK" });
    expect(res.tool_calls[0]).toMatchObject({ name: "check_availability", is_error: false });
    expect(res.usage).toEqual({ input_tokens: 200, output_tokens: 40 });
  });
});

describe("anthropicMcpProvider error results", () => {
  it("reads a ToolError from a JSON text block with no structuredContent", async () => {
    const err = { error: { code: "UNSUPPORTED_COUNTRY", message: "Not shipped to US." } };
    const f = fakeFetch([
      message(
        [
          {
            type: "mcp_tool_use",
            id: "t1",
            name: "get_shipping_options",
            server_name: "northfield-catalogue",
            input: { sku: "NF-003-M", ship_to_country: "US" },
          },
          {
            type: "mcp_tool_result",
            tool_use_id: "t1",
            is_error: true,
            content: [{ type: "text", text: JSON.stringify(err) }],
          },
          { type: "text", text: "We don't ship that to the US.\nRECOMMENDED: none" },
        ],
        "end_turn",
      ),
    ]);
    const p = anthropicMcpProvider({ apiKey: "sk-test-not-real", model: "claude-opus-5-5", fetch: f.fn });
    const res = await p.run({ prompt, condition: "full", server, serverUrl: "https://mcp.example/mcp" });
    expect(res.tool_calls[0]).toMatchObject({ is_error: true, output: err });
  });
});
