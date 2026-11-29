// A deterministic, NON-MODEL baseline used to test the pipeline end to end
// without an API key: it searches with the shopper's text and recommends the
// top hit. Its numbers say nothing about any model and reports built from it
// are labelled as a pipeline check.
import { parseToolError } from "@agent-ready/contracts";
import type { ModelProvider, ProviderResult, RunInput } from "./provider.ts";

export function scriptedProvider(): ModelProvider {
  return {
    name: "scripted-baseline",
    model: "scripted-baseline",
    async run({ prompt, server }: RunInput): Promise<ProviderResult> {
      const input = { query: prompt.text.slice(0, 200), limit: 3 };
      const out = await server.callTool("search_products", input);
      const top = out.isError ? undefined : (out.structuredContent as { results: Array<{ id: string }> }).results[0];
      return {
        tool_calls: [
          {
            name: "search_products",
            input,
            output: out.isError ? (parseToolError(out) ?? out.content) : out.structuredContent,
            is_error: out.isError,
          },
        ],
        final_answer: `Top search result.\nRECOMMENDED: ${top ? top.id : "none"}`,
        stop_reason: "end_turn",
        usage: null,
        error: null,
      };
    },
  };
}
