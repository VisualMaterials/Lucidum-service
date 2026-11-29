#!/usr/bin/env node
// PreToolUse guard: blocks reading/writing .env files and destructive shell commands.
// Exit 0 = allow, exit 2 = block (reason on stderr is fed back to Claude).
import { pathToFileURL } from "node:url";
import { block, isEnvPath, readStdinJson } from "./lib.mjs";

const ENV_IN_SHELL = /(^|[\s'"=/<>|;&(:])\.env(\.[\w.*-]+|\*)?(?=$|[\s'";|&)<>])/g;

/** [pattern, reason] — checked against the whole command string. */
const DESTRUCTIVE = [
  [/\bgit\s+push\b[^;&|]*\s(--force(-with-lease)?\b|-f\b|--mirror\b)/, "force push"],
  [/\bgit\s+push\b[^;&|]*\s(--delete\b|-d\b|\S+\s+:\S+)/, "deleting a remote branch"],
  [/\bgit\s+reset\b[^;&|]*--hard\b/, "git reset --hard"],
  [/\bgit\s+clean\b[^;&|]*\s-\w*f/, "git clean -f"],
  [/\bgit\s+(checkout|restore)\b[^;&|]*\s(--\s+)?\.(\s|$)/, "discarding all working-tree changes"],
  [/\bgit\s+branch\b[^;&|]*\s(-D\b|--delete\s+--force\b)/, "force-deleting a branch"],
  [/\bgit\s+stash\s+(drop|clear)\b/, "dropping stashes"],
  [/\bgit\s+(filter-branch|filter-repo)\b/, "history rewrite"],
  [/\bgit\s+update-ref\s+-d\b/, "deleting a ref"],
  [/\b(mkfs(\.\w+)?|fdisk|parted|wipefs)\b/, "disk formatting"],
  [/\bdd\b[^;&|]*\bof=\/dev\//, "dd to a device"],
  [/>\s*\/dev\/(sd|nvme|disk|hd)/, "writing to a block device"],
  [/\bshred\b/, "shred"],
  [/\bchmod\s+(-\w*R\w*\s+)?[0-7]*777\b/, "chmod 777"],
  [/\b(chmod|chown)\s+-\w*R\w*\s+\S+\s+\/(\s|$)/, "recursive permission change on /"],
  [/:\(\)\s*\{\s*:\|:&\s*\};:/, "fork bomb"],
  [/\bfind\b[^;&|]*\s(-delete\b|-exec\s+rm\b)/, "find -delete"],
  [/\b(drop\s+(table|database|schema)|truncate\s+table)\b/i, "destructive SQL"],
  [/\b(curl|wget)\b[^;&]*\|\s*(sudo\s+)?(ba|z)?sh\b/, "piping a download into a shell"],
  [/\b(npm|pnpm|yarn)\s+publish\b/, "publishing a package"],
  [/\bgh\s+repo\s+delete\b/, "deleting a repository"],
];

/** rm -rf is only allowed on throwaway build output. */
const RM_SAFE_TARGET =
  /^(\.\/)?((packages\/[^/\s]+|contracts|evals)\/)?(node_modules|dist|coverage|\.vitest|\.cache)\/?$|^\/tmp\/\S+/;

function checkRm(command) {
  for (const segment of command.split(/&&|\|\||[;|\n]/)) {
    const tokens = segment.trim().split(/\s+/);
    const at = tokens.findIndex((t) => t === "rm" || t.endsWith("/rm"));
    if (at === -1) continue;
    const args = tokens.slice(at + 1);
    const flags = args.filter((a) => a.startsWith("-"));
    const recursive = flags.some((f) => /^-\w*[rR]/.test(f) || f === "--recursive");
    const force = flags.some((f) => /^-\w*f/.test(f) || f === "--force");
    if (!recursive) continue;
    const targets = args.filter((a) => !a.startsWith("-"));
    const unsafe = targets.filter((t) => !RM_SAFE_TARGET.test(t.replace(/^["']|["']$/g, "")));
    if (unsafe.length > 0 || targets.length === 0) {
      return `recursive rm${force ? " -f" : ""} on ${unsafe.join(" ") || "(no target)"}`;
    }
  }
  return null;
}

export function evaluate(input) {
  const tool = input.tool_name ?? "";
  const ti = input.tool_input ?? {};

  if (["Read", "Edit", "Write", "MultiEdit", "NotebookEdit"].includes(tool)) {
    const p = ti.file_path ?? ti.notebook_path;
    if (isEnvPath(p))
      return `Blocked: ${tool} on ${p}. .env files hold secrets and are off-limits; use .env.example for variable names.`;
  }
  if (tool === "Grep") {
    if (isEnvPath(ti.path) || /(^|\/)\.env(\.|\*|$)/.test(ti.glob ?? "")) {
      if (!/\.env\.(example|sample|template|defaults)$/.test(ti.glob ?? ti.path ?? ""))
        return "Blocked: Grep over .env files. .env files hold secrets and are off-limits.";
    }
  }
  if (tool === "Bash") {
    const cmd = String(ti.command ?? "");
    for (const m of cmd.matchAll(ENV_IN_SHELL)) {
      const suffix = m[2] ?? "";
      if (!/^\.(example|sample|template|defaults)$/.test(suffix))
        return `Blocked: shell command touches .env${suffix}. .env files hold secrets and are off-limits.`;
    }
    for (const [pattern, reason] of DESTRUCTIVE) {
      if (pattern.test(cmd))
        return `Blocked destructive command (${reason}). Ask the user to run it themselves if it is really needed.`;
    }
    const rm = checkRm(cmd);
    if (rm)
      return `Blocked destructive command (${rm}). Only node_modules/dist/coverage or /tmp paths may be removed recursively.`;
  }
  return null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const reason = evaluate(await readStdinJson());
    if (reason) block(reason);
  } catch (err) {
    // Fail closed: a guard that cannot parse its input must not wave commands through.
    block(`Guard hook error (blocking to be safe): ${err instanceof Error ? err.message : err}`);
  }
}
