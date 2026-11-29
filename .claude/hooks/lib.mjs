// Shared helpers for Claude Code hooks. Plain Node ESM, no dependencies.
import { basename } from "node:path";

export async function readStdinJson() {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  return raw.trim() ? JSON.parse(raw) : {};
}

/** Templates are safe to read; everything else named .env / .env.* is a secret. */
const ENV_TEMPLATE = /^\.env\.(example|sample|template|defaults)$/;

export function isEnvPath(p) {
  if (typeof p !== "string" || p === "") return false;
  const name = basename(p);
  return /^\.env(\..+)?$/.test(name) && !ENV_TEMPLATE.test(name);
}

/** Exit 2 = block; stderr is shown to Claude. */
export function block(message) {
  process.stderr.write(`${message}\n`);
  process.exit(2);
}
