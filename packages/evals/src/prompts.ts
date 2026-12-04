import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { KIT_ROLES, PLANNED_TOOL_NAMES, TOOL_NAMES } from "@agent-ready/contracts";
import { type EvalPrompt, INTENTS, isGemIntent } from "./types.ts";

const EXPECTABLE_TOOLS: readonly string[] = [...TOOL_NAMES, ...PLANNED_TOOL_NAMES];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
export const PROMPTS_DIR = join(REPO_ROOT, "evals/prompts");

/** Load every *.jsonl file in `dir`, in file-name order. Throws on a malformed line. */
export function loadPrompts(dir: string = PROMPTS_DIR): EvalPrompt[] {
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".jsonl"))
    .sort();
  const prompts: EvalPrompt[] = [];
  for (const file of files) {
    const lines = readFileSync(join(dir, file), "utf8").split("\n");
    lines.forEach((line, i) => {
      if (line.trim() === "") return;
      const where = `${file}:${i + 1}`;
      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch (e) {
        throw new Error(`${where}: invalid JSON (${(e as Error).message})`);
      }
      prompts.push(checkPrompt(parsed, where));
    });
  }
  const ids = prompts.map((p) => p.id);
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dupes.length > 0) throw new Error(`duplicate prompt ids: ${dupes.join(", ")}`);
  return prompts;
}

function checkPrompt(value: unknown, where: string): EvalPrompt {
  const p = value as EvalPrompt;
  const problems: string[] = [];
  if (typeof p.id !== "string" || p.id === "") problems.push("id");
  if (!INTENTS.includes(p.intent)) problems.push(`intent (${String(p.intent)})`);
  if (typeof p.text !== "string" || p.text === "") problems.push("text");
  if (typeof p.shopper_country !== "string" || !/^[A-Z]{2}$/.test(p.shopper_country)) problems.push("shopper_country");
  const gem = INTENTS.includes(p.intent) && isGemIntent(p.intent);
  // Gem prompts may leave `acceptable` out; the spec 03 prompts must have it.
  const acceptableOk = Array.isArray(p.expected?.acceptable) || (gem && p.expected?.acceptable === undefined);
  if (!p.expected || !acceptableOk || typeof p.expected.allow_none !== "boolean") {
    problems.push("expected");
  } else if (!gem && p.expected.acceptable?.length === 0 && !p.expected.allow_none) {
    problems.push("expected.allow_none must be true when acceptable is empty");
  }
  if (gem && p.expected) problems.push(...checkGemExpected(p.expected));
  if (!Array.isArray(p.expected_tool_calls)) problems.push("expected_tool_calls");
  for (const c of (p.expected_tool_calls ?? []).flatMap((e) => [e, ...(e.or ?? [])])) {
    const names = Array.isArray(c.tool) ? c.tool : [c.tool];
    for (const n of names) if (!EXPECTABLE_TOOLS.includes(n)) problems.push(`unknown tool ${n}`);
  }
  for (const re of p.answer_patterns ?? []) {
    try {
      new RegExp(re, "i");
    } catch {
      problems.push(`bad answer pattern ${re}`);
    }
  }
  if (typeof p.notes !== "string") problems.push("notes");
  if (problems.length > 0) throw new Error(`${where}: invalid prompt: ${problems.join(", ")}`);
  return p;
}

/** Shape checks for the gem fields; whether they agree with the fixture is tested in prompts.test.ts. */
function checkGemExpected(e: EvalPrompt["expected"]): string[] {
  const problems: string[] = [];
  const ids = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === "string" && /^nf-\d+$/.test(x));
  const roles = (v: unknown) => Array.isArray(v) && v.every((x) => (KIT_ROLES as readonly string[]).includes(x));
  if (e.arrive_by !== undefined && !(typeof e.arrive_by === "string" && DATE.test(e.arrive_by)))
    problems.push("expected.arrive_by");
  if (e.roles !== undefined && !roles(e.roles)) problems.push("expected.roles");
  if (e.already_owned !== undefined && !roles(e.already_owned)) problems.push("expected.already_owned");
  if (e.sku !== undefined && !(typeof e.sku === "string" && /^NF-\d+-[A-Z0-9]+$/.test(e.sku)))
    problems.push("expected.sku");
  if (e.ask !== undefined && typeof e.ask !== "boolean") problems.push("expected.ask");
  if (e.ask === true) {
    if (typeof e.fit_product !== "string") problems.push("expected.fit_product is needed with ask");
    try {
      new RegExp(e.ask_pattern ?? "", "i");
      if (!e.ask_pattern) problems.push("expected.ask_pattern is needed with ask");
    } catch {
      problems.push("expected.ask_pattern");
    }
  }
  if (e.must_include !== undefined && !ids(e.must_include)) problems.push("expected.must_include");
  if (e.must_exclude !== undefined && !ids(e.must_exclude)) problems.push("expected.must_exclude");
  if (e.budget_gbp !== undefined && !(typeof e.budget_gbp === "number" && e.budget_gbp > 0))
    problems.push("expected.budget_gbp");
  const checks = [
    e.arrive_by,
    e.roles ?? e.already_owned,
    e.sku ?? (e.ask ? true : undefined),
    e.must_include ?? e.must_exclude,
    e.budget_gbp,
  ];
  if (checks.every((c) => c === undefined)) problems.push("gem prompt switches on no gem check");
  return problems;
}
