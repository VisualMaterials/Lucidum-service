// A NON-MODEL shopper for testing the lab end to end without an API key: it searches every store with the brief's text
// and picks the in-stock hit with the highest search score. Its picks say nothing about any model, and reports built
// from it are labelled as a pipeline check.
import { parseToolError } from "@agent-ready/contracts";
import type { ToolCallRecord } from "../types.ts";
import type { LabProvider } from "./run.ts";

interface Hit {
  id: string;
  score: number;
  in_stock: boolean;
}

export function scriptedShopper(): LabProvider {
  return {
    name: "scripted-shopper",
    model: "scripted-shopper",
    async run({ prompt, server }) {
      const tool_calls: ToolCallRecord[] = [];
      let best: { store: string; hit: Hit } | undefined;
      for (const { name } of server.listTools().filter((t) => t.name.endsWith("__search_products"))) {
        const input = { query: prompt.text.slice(0, 200), limit: 5 };
        const out = await server.callTool(name, input);
        const output = out.isError ? (parseToolError(out) ?? out.content) : out.structuredContent;
        tool_calls.push({ name, input, output, is_error: out.isError });
        if (out.isError) continue;
        for (const hit of (out.structuredContent as { results: Hit[] }).results)
          if (hit.in_stock && hit.score > (best?.hit.score ?? 0)) best = { store: name.split("__")[0] ?? "", hit };
      }
      return {
        tool_calls,
        final_answer: `CHOSEN: ${best ? `${best.store}:${best.hit.id}` : "none"}\nREASON: Highest search score.`,
        stop_reason: "end_turn",
        usage: null,
        error: null,
      };
    },
  };
}
