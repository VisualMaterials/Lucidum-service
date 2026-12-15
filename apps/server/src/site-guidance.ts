import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { MARKDOWN } from "./guides.ts";
import { type PromptDef, type PromptSpec, promptFromSpec } from "./prompts.ts";
import { loadSkill, parseFrontmatter, type Skill } from "./skills.ts";

/**
 * Prompts, guides and skills for a demo-console site other than Northfield
 * (specs/sites/sorrel-and-fig.md, section 7). They come from the site pack, not from code:
 *
 *   sites/<id>/prompts.json          PromptSpec[]
 *   sites/<id>/guides/<name>.md      frontmatter `title` and `description`, then Markdown
 *   sites/<id>/skills/<name>/SKILL.md
 *
 * Anything missing means none of that kind, never Northfield's.
 */
export interface SiteGuide {
  uri: string;
  name: string;
  title: string;
  description: string;
  mimeType: string;
  text: string;
}

export interface SiteGuidance {
  prompts: PromptDef[];
  guides: SiteGuide[];
  skills: Skill[];
}

const PROMPT_NAME = /^[a-z][a-z0-9_]*$/;

function readPrompts(file: string): PromptDef[] {
  if (!existsSync(file)) return [];
  const specs = JSON.parse(readFileSync(file, "utf8")) as PromptSpec[];
  if (!Array.isArray(specs)) throw new Error("prompts.json must be an array");
  return specs.map((s, i) => {
    if (!PROMPT_NAME.test(s?.name ?? "") || !s.title || !s.description || !Array.isArray(s.template)) {
      throw new Error(`prompts.json entry ${i}: needs name, title, description and template lines`);
    }
    const known = new Set((s.arguments ?? []).map((a) => a.name));
    for (const [, k] of s.template.join("\n").matchAll(/\{([a-z_]+)\}/g)) {
      if (!known.has(k as string)) throw new Error(`prompt ${s.name}: template uses {${k}}, which is not an argument`);
    }
    return promptFromSpec({ ...s, arguments: s.arguments ?? [] });
  });
}

function readGuides(dir: string, siteId: string): SiteGuide[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((f) => {
      const raw = readFileSync(join(dir, f), "utf8");
      const fm = parseFrontmatter(raw);
      if (!fm.title || !fm.description) throw new Error(`guide ${f}: frontmatter needs title and description`);
      const name = basename(f, ".md");
      return {
        uri: `${siteId}://guides/${name}`,
        name,
        title: fm.title,
        description: fm.description,
        mimeType: MARKDOWN,
        text: raw.replace(/^---\n[\s\S]*?\n---\n/, "").trimStart(),
      };
    });
}

function readSkills(dir: string): Skill[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
    .map((name) => loadSkill(name, dir));
}

export function loadSiteGuidance(packDir: string, siteId: string): SiteGuidance {
  return {
    prompts: readPrompts(join(packDir, "prompts.json")),
    guides: readGuides(join(packDir, "guides"), siteId),
    skills: readSkills(join(packDir, "skills")),
  };
}
