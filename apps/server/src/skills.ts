import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Skills over MCP (extension "io.modelcontextprotocol/skills", SEP-2640), implemented
 * by hand: SDK 1.32.2 has no helper. The server declares the extension in its
 * capabilities, answers skills/list and skills/get, and serves each file through
 * resources/read. No directoryRead. The extension's examples use protocol revision
 * 2026-07-28; this server speaks 2025-11-25 (the SDK's latest), so the extension
 * is declared in initialize's capabilities rather than server/discover.
 * https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/extensions/skills/overview.mdx
 */
export const SKILLS_EXTENSION = "io.modelcontextprotocol/skills";
export const SKILLS_DIR = join(dirname(fileURLToPath(import.meta.url)), "../skills");

/** Cache hints the extension requires on list and get results. */
const CACHE = { resultType: "complete", ttlMs: 300_000, cacheScope: "public" } as const;

export interface SkillFile {
  uri: string;
  mimeType: string;
  bytes: Buffer;
}

export interface Skill {
  uri: string;
  frontmatter: Record<string, string>;
  files: SkillFile[];
}

/** Single-line `key: value` YAML frontmatter, which is all the served skills use. */
export function parseFrontmatter(text: string): Record<string, string> {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!m?.[1]) throw new Error("SKILL.md must begin with YAML frontmatter");
  const out: Record<string, string> = {};
  for (const line of m[1].split("\n")) {
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!kv?.[1]) throw new Error(`unsupported frontmatter line: ${line}`);
    out[kv[1]] = kv[2] ?? "";
  }
  return out;
}

/** Load one skill directory. Only SKILL.md today; supporting files would join the manifest here. */
export function loadSkill(name: string, dir: string = SKILLS_DIR): Skill {
  const bytes = readFileSync(join(dir, name, "SKILL.md"));
  const frontmatter = parseFrontmatter(bytes.toString("utf8"));
  if (frontmatter.name !== name || !frontmatter.description) {
    throw new Error(`skill ${name}: frontmatter needs name "${name}" and a description`);
  }
  const uri = `skill://${name}/SKILL.md`;
  return { uri, frontmatter, files: [{ uri, mimeType: "text/markdown", bytes }] };
}

export const SKILL_NAMES = ["northfield-fitting"] as const;

export function skillEntry(skill: Skill) {
  return {
    uri: skill.uri,
    frontmatter: skill.frontmatter,
    resources: skill.files.map((f) => ({
      uri: f.uri,
      digest: `sha256:${createHash("sha256").update(f.bytes).digest("hex")}`,
      size: f.bytes.length,
    })),
  };
}

export function listSkillsResult(skills: Skill[]) {
  return { ...CACHE, skills: skills.map(skillEntry) };
}

export function getSkillResult(skills: Skill[], uri: string) {
  const skill = skills.find((s) => s.uri === uri);
  return skill ? { ...CACHE, skill: skillEntry(skill) } : undefined;
}
