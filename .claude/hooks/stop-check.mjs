#!/usr/bin/env node
// Stop hook: refuse to finish while typecheck or tests fail.
// Guarded by stop_hook_active so a failure blocks at most once per stop attempt (no loops).
import { spawnSync } from "node:child_process";
import { block, readStdinJson } from "./lib.mjs";

const input = await readStdinJson().catch(() => ({}));
if (input.stop_hook_active) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const tail = (s, n = 60) => s.trim().split("\n").slice(-n).join("\n");

for (const script of ["typecheck", "test"]) {
  const res = spawnSync("pnpm", ["-s", script], { cwd: root, encoding: "utf8" });
  if (res.error || res.status !== 0) {
    const out = res.error ? String(res.error) : tail(`${res.stdout}\n${res.stderr}`);
    block(
      `\`pnpm ${script}\` failed. Fix it before finishing (or explain why it cannot be fixed):\n${out}`,
    );
  }
}
