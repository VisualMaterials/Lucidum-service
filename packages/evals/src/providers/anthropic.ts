// Claude runners. The API key is read from ANTHROPIC_API_KEY by the caller and
// passed in; nothing here reads or stores secrets.
//
// No server-side refusal fallback is configured on purpose: a fallback would
// answer with a different model and blur which model the report measures. A
// refusal is recorded as stop_reason "refusal" and counts as a failed run.

import { parseToolError } from "@agent-ready/contracts";
import Anthropic from "@anthropic-ai/sdk";
import { DEFAULT_MAX_TOKENS } from "../budget.ts";
import type { ToolCallRecord } from "../types.ts";
import {
  errorMessage,
  type ModelProvider,
  type ProviderResult,
  parseToolText,
  type RunInput,
  SYSTEM_PROMPT,
  userMessage,
} from "./provider.ts";

export const MCP_BETA = "mcp-client-2025-11-20";
const MCP_SERVER_NAME = "northfield-catalogue";
const MAX_CONTINUATIONS = 4; // pause_turn resumes (MCP) or tool rounds beyond the first (local) are capped
const MAX_LOCAL_ROUNDS = 10;

export interface AnthropicOptions {
  apiKey: string;
  model: string;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
  /** max_tokens per request (default DEFAULT_MAX_TOKENS). The budget guard assumes this on every turn. */
  maxTokens?: number;
  /** Optional bearer token the MCP connector sends to the server (spec 02 auth mode "oauth"). */
  mcpAuthToken?: string;
  /** Test hook: replaces the HTTP client so tests can inspect requests without a key or network. */
  fetch?: typeof fetch;
}

const makeClient = (o: AnthropicOptions) =>
  new Anthropic({ apiKey: o.apiKey, maxRetries: 2, ...(o.fetch ? { fetch: o.fetch } : {}) });

const textOf = (blocks: Array<{ type: string; text?: string }>): string =>
  blocks
    .filter((b) => b.type === "text")
    .map((b) => b.text ?? "")
    .join("\n")
    .trim();

/**
 * Spec 03's main runner: the server is attached with the Messages API MCP
 * connector, so Anthropic calls the tools server-side. Needs a server URL that
 * Anthropic can reach (deployed, or tunnelled from a local `pnpm dev`).
 */
export function anthropicMcpProvider(opts: AnthropicOptions): ModelProvider {
  const client = makeClient(opts);
  return {
    name: "anthropic-mcp",
    model: opts.model,
    async run({ prompt, serverUrl }: RunInput): Promise<ProviderResult> {
      if (!serverUrl) throw new Error("anthropic-mcp needs a server URL for this condition");
      const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: userMessage(prompt) }];
      const raw: unknown[] = [];
      const calls = new Map<string, ToolCallRecord>();
      const usage = { input_tokens: 0, output_tokens: 0 };
      let answer = "";
      let stop: string | null = null;
      try {
        for (let i = 0; i <= MAX_CONTINUATIONS; i++) {
          const res = await client.beta.messages.create({
            model: opts.model,
            max_tokens: opts.maxTokens ?? DEFAULT_MAX_TOKENS,
            betas: [MCP_BETA],
            system: SYSTEM_PROMPT,
            messages,
            mcp_servers: [
              {
                type: "url",
                url: serverUrl,
                name: MCP_SERVER_NAME,
                ...(opts.mcpAuthToken ? { authorization_token: opts.mcpAuthToken } : {}),
              },
            ],
            tools: [{ type: "mcp_toolset", mcp_server_name: MCP_SERVER_NAME }],
            ...(opts.effort ? { output_config: { effort: opts.effort } } : {}),
          });
          raw.push(res);
          usage.input_tokens += res.usage.input_tokens;
          usage.output_tokens += res.usage.output_tokens;
          for (const block of res.content) {
            if (block.type === "mcp_tool_use") {
              calls.set(block.id, { name: block.name, input: block.input, output: null, is_error: false });
            } else if (block.type === "mcp_tool_result") {
              const call = calls.get(block.tool_use_id);
              if (call) {
                const blocks =
                  typeof block.content === "string" ? [{ type: "text", text: block.content }] : block.content;
                call.output = block.is_error
                  ? (parseToolError({ isError: true, content: blocks }) ?? textOf(blocks))
                  : parseToolText(textOf(blocks));
                call.is_error = block.is_error;
              }
            }
          }
          answer = textOf(res.content as Array<{ type: string; text?: string }>);
          stop = res.stop_reason;
          if (res.stop_reason !== "pause_turn") break;
          messages.push({ role: "assistant", content: res.content });
        }
        return { tool_calls: [...calls.values()], final_answer: answer, stop_reason: stop, usage, error: null, raw };
      } catch (e) {
        return {
          tool_calls: [...calls.values()],
          final_answer: answer,
          stop_reason: stop,
          usage,
          error: errorMessage(e),
          raw,
        };
      }
    },
  };
}

/**
 * Same model, but the four tools are passed as client tools and executed
 * in-process against the CatalogServer. Useful before the server is deployed;
 * reports record which transport was used.
 */
export function anthropicLocalProvider(opts: AnthropicOptions): ModelProvider {
  const client = makeClient(opts);
  return {
    name: "anthropic-local-tools",
    model: opts.model,
    async run({ prompt, server }: RunInput): Promise<ProviderResult> {
      const tools: Anthropic.Tool[] = server.listTools().map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.inputSchema as Anthropic.Tool.InputSchema,
      }));
      const messages: Anthropic.MessageParam[] = [{ role: "user", content: userMessage(prompt) }];
      const raw: unknown[] = [];
      const calls: ToolCallRecord[] = [];
      const usage = { input_tokens: 0, output_tokens: 0 };
      let answer = "";
      let stop: string | null = null;
      try {
        for (let round = 0; round < MAX_LOCAL_ROUNDS; round++) {
          const res = await client.messages.create({
            model: opts.model,
            max_tokens: opts.maxTokens ?? DEFAULT_MAX_TOKENS,
            system: SYSTEM_PROMPT,
            tools,
            messages,
            ...(opts.effort ? { output_config: { effort: opts.effort } } : {}),
          });
          raw.push(res);
          usage.input_tokens += res.usage.input_tokens;
          usage.output_tokens += res.usage.output_tokens;
          answer = textOf(res.content as Array<{ type: string; text?: string }>);
          stop = res.stop_reason;
          if (res.stop_reason !== "tool_use") break;
          messages.push({ role: "assistant", content: res.content });
          const results: Anthropic.ToolResultBlockParam[] = [];
          for (const block of res.content) {
            if (block.type !== "tool_use") continue;
            const out = await server.callTool(block.name, block.input);
            const output = out.isError ? (parseToolError(out) ?? out.content) : out.structuredContent;
            calls.push({ name: block.name, input: block.input, output, is_error: out.isError });
            results.push({
              type: "tool_result",
              tool_use_id: block.id,
              content: out.content.map((c) => c.text).join("\n"),
              is_error: out.isError,
            });
          }
          messages.push({ role: "user", content: results });
        }
        return { tool_calls: calls, final_answer: answer, stop_reason: stop, usage, error: null, raw };
      } catch (e) {
        return { tool_calls: calls, final_answer: answer, stop_reason: stop, usage, error: errorMessage(e), raw };
      }
    },
  };
}
