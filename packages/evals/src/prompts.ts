import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TOOL_NAMES } from "@agent-ready/contracts";
import { type EvalPrompt, INTENTS } from "./types.ts";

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
  if (!p.expected || !Array.isArray(p.expected.acceptable) || typeof p.expected.allow_none !== "boolean") {
    problems.push("expected");
  } else if (p.expected.acceptable.length === 0 && !p.expected.allow_none) {
    problems.push("expected.allow_none must be true when acceptable is empty");
  }
  if (!Array.isArray(p.expected_tool_calls)) problems.push("expected_tool_calls");
  for (const c of (p.expected_tool_calls ?? []).flatMap((e) => [e, ...(e.or ?? [])])) {
    const names = Array.isArray(c.tool) ? c.tool : [c.tool];
    for (const n of names) if (!(TOOL_NAMES as readonly string[]).includes(n)) problems.push(`unknown tool ${n}`);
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
