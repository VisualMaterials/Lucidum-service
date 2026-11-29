#!/usr/bin/env node
// PostToolUse (Edit|Write|MultiEdit): format the edited file with Prettier, then ESLint --fix
// for JS/TS. Remaining lint errors exit 2 so Claude sees them and fixes them.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, relative } from "node:path";
import { block, readStdinJson } from "./lib.mjs";

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const bin = (name) => join(root, "node_modules", ".bin", name);

const input = await readStdinJson().catch(() => ({}));
const file = input.tool_input?.file_path;
if (!file || !existsSync(file)) process.exit(0);
const rel = relative(root, file);
if (rel.startsWith("..") || rel.split("/").includes("node_modules")) process.exit(0);
if (!existsSync(bin("prettier"))) process.exit(0); // deps not installed yet

spawnSync(bin("prettier"), ["--write", "--ignore-unknown", "--log-level", "warn", file], {
  cwd: root,
  stdio: ["ignore", "ignore", "inherit"],
});

if (/\.(c|m)?(j|t)sx?$/.test(file) && existsSync(bin("eslint"))) {
  const res = spawnSync(bin("eslint"), ["--fix", "--no-warn-ignored", file], {
    cwd: root,
    encoding: "utf8",
  });
  if (res.status !== 0) block(`ESLint errors remain in ${rel}:\n${res.stdout}${res.stderr}`);
}
