import { loadErrorSchema, loadToolDefinitions, parseToolError, type ToolName } from "@agent-ready/contracts";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { type CallToolResult, CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { Ajv2020 } from "ajv/dist/2020.js";
import { expect } from "vitest";
import { createServer, type LogEntry, type ServerConfig } from "../src/index.ts";

const ajv = new Ajv2020({ strict: true, allErrors: true });
const outputValidators = new Map(loadToolDefinitions().map((t) => [t.name, ajv.compile(t.outputSchema)]));
const errorValidator = ajv.compile(loadErrorSchema());

/** Claude's tool-result limit is 25,000 tokens. A token covers at least one byte, so bytes bound tokens. */
export const MAX_RESULT_BYTES = 25_000;
export const largestResultBytes = { value: 0 };

/** Assert a result matches the contract (output schema, or error schema when isError) and the size limit. */
export function checkResult(name: ToolName, result: CallToolResult): void {
  const bytes = Buffer.byteLength(JSON.stringify(result));
  largestResultBytes.value = Math.max(largestResultBytes.value, bytes);
  expect(bytes).toBeLessThan(MAX_RESULT_BYTES);
  if (result.isError) {
    // Errors: no structuredContent, one text block holding a ToolError as JSON.
    expect(result.structuredContent).toBeUndefined();
    expect(result.content).toHaveLength(1);
    const text = (result.content[0] as { text?: string }).text ?? "";
    expect(errorValidator(JSON.parse(text))).toBe(true);
    expect(parseToolError(result)).toBeDefined();
    expect(text).not.toMatch(/\bat .+\.(ts|js):\d+/); // no stack traces
    return;
  }
  const validate = outputValidators.get(name);
  const ok = validate?.(result.structuredContent);
  expect(validate?.errors ?? []).toEqual([]);
  expect(ok).toBe(true);
  expect(JSON.stringify(result)).not.toMatch(/\bat .+\.(ts|js):\d+/); // no stack traces
}

/** An in-process MCP client connected to a fresh server, plus the server's log lines. */
export async function connect(config: ServerConfig = {}) {
  const logs: LogEntry[] = [];
  const app = createServer({ rateLimit: false, ...config, logger: (e) => logs.push(e) });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await app.createMcpServer({ clientKey: "test" }).connect(serverSide);
  const client = new Client({ name: "test-client", version: "0.0.0" });
  await client.connect(clientSide);

  // Raw tools/call request so checkResult sees exactly what the server sent:
  // output schema on success, error schema (in the text block) on isError.
  const call = async (name: ToolName, args: Record<string, unknown>): Promise<CallToolResult> => {
    const result = await client.request(
      { method: "tools/call", params: { name, arguments: args } },
      CallToolResultSchema,
    );
    checkResult(name, result);
    return result;
  };
  return { app, client, call, logs };
}

export const errorOf = (r: CallToolResult) => {
  const parsed = parseToolError(r);
  if (!parsed) throw new Error("expected a ToolError result");
  return parsed.error;
};
