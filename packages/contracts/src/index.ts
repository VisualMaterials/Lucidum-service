// TypeScript mirror of the frozen JSON Schemas in /contracts.
// The schemas are the source of truth. test/contracts.test.ts checks that
// fixture data and sample tool outputs typed here also validate against them.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TOOL_NAMES, type ToolDefinition } from "./browser.ts";

export * from "./browser.ts";

/** Absolute path to the repo's /contracts directory. */
export const CONTRACTS_DIR = join(dirname(fileURLToPath(import.meta.url)), "../../../contracts");

const readJson = (rel: string): unknown => JSON.parse(readFileSync(join(CONTRACTS_DIR, rel), "utf8"));

export function loadToolDefinitions(): ToolDefinition[] {
  return TOOL_NAMES.map((name) => readJson(`tools/${name}.json`) as ToolDefinition);
}

export function loadCatalogSchema(): Record<string, unknown> {
  return readJson("catalog.schema.json") as Record<string, unknown>;
}

export function loadErrorSchema(): Record<string, unknown> {
  return readJson("error.schema.json") as Record<string, unknown>;
}
