import type { ToolDefinition, ToolName } from "@agent-ready/contracts";
import { Ajv2020, type ErrorObject, type ValidateFunction } from "ajv/dist/2020.js";
import { ToolFailure } from "./errors.ts";

/**
 * Validates tool arguments against the frozen input schemas in /contracts/tools.
 * The schemas are used as-is, so what Inspector or a host sees in tools/list is
 * exactly what the server enforces.
 */
export function createInputValidators(tools: ToolDefinition[]): (name: ToolName, args: unknown) => void {
  const ajv = new Ajv2020({ strict: true, allErrors: true });
  const validators = new Map<ToolName, ValidateFunction>(tools.map((t) => [t.name, ajv.compile(t.inputSchema)]));

  return (name, args) => {
    const validate = validators.get(name);
    if (!validate) throw new ToolFailure("INVALID_INPUT", `Unknown tool "${name}".`);
    if (validate(args ?? {})) return;
    const problems = (validate.errors ?? []).map(describe);
    throw new ToolFailure("INVALID_INPUT", `Invalid input: ${problems.join("; ")}.`, { problems });
  };
}

function describe(e: ErrorObject): string {
  const path = e.instancePath ? e.instancePath.slice(1).replaceAll("/", ".") : "input";
  switch (e.keyword) {
    case "required":
      return `missing required field "${String(e.params.missingProperty)}"`;
    case "additionalProperties":
      return `${path} has unknown field "${String(e.params.additionalProperty)}"`;
    case "pattern":
      if (e.params.pattern === "^[A-Z]{2}$") {
        return `${path} must be a two-letter upper-case ISO 3166-1 country code, such as "GB" or "US"`;
      }
      return `${path} ${e.message ?? "is invalid"}`;
    default:
      return `${path} ${e.message ?? "is invalid"}`;
  }
}
