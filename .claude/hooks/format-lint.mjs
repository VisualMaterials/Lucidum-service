#!/usr/bin/env node
// PostToolUse (Edit|Write|MultiEdit): format and lint the edited file with Biome.
// Remaining lint errors exit 2 so Claude sees them and fixes them.
// Markdown is skipped (biome.json excludes it) so specs and CLAUDE.md stay as written.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, relative } from "node:path";
import { block, readStdinJson } from "./lib.mjs";

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const biome = join(root, "node_modules", ".bin", "biome");

const input = await readStdinJson().catch(() => ({}));
const file = input.tool_input?.file_path;
if (!file || !existsSync(file)) process.exit(0);
const rel = relative(root, file);
if (rel.startsWith("..") || rel.split("/").includes("node_modules")) process.exit(0);
if (!/\.(c|m)?(j|t)sx?$|\.jsonc?$|\.css$/.test(file)) process.exit(0);
if (!existsSync(biome)) process.exit(0); // deps not installed yet

const res = spawnSync(biome, ["check", "--write", "--no-errors-on-unmatched", file], { cwd: root, encoding: "utf8" });
if (res.status !== 0) block(`Biome errors remain in ${rel}:\n${res.stdout}${res.stderr}`);
