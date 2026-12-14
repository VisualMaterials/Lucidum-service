// Every tool, prompt, resource and skill the server serves belongs to exactly one capability in the
// registry, so nothing is left unswitchable by accident (demo console spec, DC1).

import { CAPABILITIES, loadSitePacks, resolve, servesName, servesResource } from "@agent-ready/capabilities";
import { loadCatalog } from "@agent-ready/catalog-core";
import { TOOL_NAMES } from "@agent-ready/contracts";
import { UI_RESOURCES } from "@agent-ready/ui";
import { describe, expect, it } from "vitest";
import { guideDocs } from "../src/guides.ts";
import { listPrompts } from "../src/prompts.ts";
import { SKILL_NAMES } from "../src/skills.ts";

const must = <T>(v: T | undefined): T => {
  if (v === undefined) throw new Error("missing");
  return v;
};

const catalog = loadCatalog();
const all = resolve({}, catalog);
const onlyOne = (id: string) => resolve(Object.fromEntries(CAPABILITIES.map((c) => [c.id, c.id === id])), catalog);

describe("capability registry covers the server", () => {
  it.each([...TOOL_NAMES])("tool %s belongs to exactly one capability", (tool) => {
    expect(CAPABILITIES.filter((c) => c.provides.tools?.includes(tool))).toHaveLength(1);
  });

  it("covers every prompt, UI resource, guide and skill when everything is on", () => {
    for (const p of listPrompts().prompts) expect(servesName(all.prompts, p.name)).toBe(true);
    for (const r of UI_RESOURCES) expect(servesResource(all, r.uri)).toBe(true);
    for (const g of guideDocs(catalog)) expect(servesResource(all, g.uri)).toBe(true);
    for (const s of SKILL_NAMES) {
      expect(servesName(all.skills, s)).toBe(true);
      expect(servesResource(all, `skill://${s}/SKILL.md`)).toBe(true);
    }
  });

  it("gives each resource kind to one capability only", () => {
    const owners = (uri: string) =>
      CAPABILITIES.filter((c) => c.status !== "planned" && servesResource(onlyOne(c.id), uri) && c.id !== "catalogue");
    expect(owners(must(UI_RESOURCES[0]).uri).map((c) => c.id)).toEqual(["in-chat-views"]);
    expect(owners(must(guideDocs(catalog)[0]).uri).map((c) => c.id)).toEqual(["guides"]);
    expect(owners(`skill://${SKILL_NAMES[0]}/SKILL.md`).map((c) => c.id)).toEqual(["skill"]);
  });

  it("names the Northfield pack's prompts and skills exactly as the server defines them", () => {
    const nf = must(loadSitePacks().find((p) => p.json.id === "northfield"));
    expect(nf.json.prompts).toEqual(listPrompts().prompts.map((p) => p.name));
    expect(nf.json.skills).toEqual([...SKILL_NAMES]);
  });
});
