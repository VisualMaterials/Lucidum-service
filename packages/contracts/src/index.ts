// TypeScript mirror of the frozen JSON Schemas in /contracts.
// The schemas are the source of truth. test/contracts.test.ts checks that
// fixture data and sample tool outputs typed here also validate against them.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CATALOG_TOOL_NAMES,
  PLANNED_TOOL_NAMES,
  type PlannedToolName,
  TOOL_NAMES,
  type ToolDefinition,
} from "./browser.ts";

export * from "./browser.ts";

/** Absolute path to the repo's /contracts directory. */
export const CONTRACTS_DIR = join(dirname(fileURLToPath(import.meta.url)), "../../../contracts");

const readJson = (rel: string): unknown => JSON.parse(readFileSync(join(CONTRACTS_DIR, rel), "utf8"));

export function loadToolDefinitions(): ToolDefinition[] {
  return TOOL_NAMES.map((name) => readJson(`tools/${name}.json`) as ToolDefinition);
}

/** The four read-only catalogue tools only. The phase 1 evals offer these, so their results stay comparable. */
export function loadCatalogToolDefinitions(): ToolDefinition[] {
  return CATALOG_TOOL_NAMES.map((name) => readJson(`tools/${name}.json`) as ToolDefinition);
}

export function loadCatalogSchema(): Record<string, unknown> {
  return readJson("catalog.schema.json") as Record<string, unknown>;
}

export function loadErrorSchema(): Record<string, unknown> {
  return readJson("error.schema.json") as Record<string, unknown>;
}

/**
 * Phase 2 tool definitions agreed in spec 01 but not yet served. The server keeps
 * registering loadToolDefinitions() only; specs 03 to 05 promote these as they land
 * (spec 04 has promoted the basket tools).
 */
export function loadPlannedToolDefinitions(): ToolDefinition<PlannedToolName>[] {
  return PLANNED_TOOL_NAMES.map((name) => readJson(`tools/${name}.json`) as ToolDefinition<PlannedToolName>);
}

export function loadDemoAccountsSchema(): Record<string, unknown> {
  return readJson("demo-accounts.schema.json") as Record<string, unknown>;
}
