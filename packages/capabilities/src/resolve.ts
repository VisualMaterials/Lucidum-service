// Turns a site's switches into the effective set the server serves (demo console spec, section 4).
import type { Catalog } from "@agent-ready/contracts";
import { CAPABILITIES, type Capability, type CapabilityId, capability, type Level } from "./registry.ts";

/** A site's switches: true = on. Capabilities left out take their default (see `defaultSwitches`). */
export type Switches = Partial<Record<CapabilityId, boolean>>;

export type OffReason =
  | { kind: "switched-off" }
  | { kind: "planned" }
  | { kind: "missing-data"; reason: string }
  | { kind: "needs"; capability: CapabilityId }
  | { kind: "unavailable"; reason: string };

export interface Effective {
  /** Capabilities that are on, in registry order. */
  on: CapabilityId[];
  /** Why each other capability is off. */
  off: Partial<Record<CapabilityId, OffReason>>;
  /** True when "data-quality" is off: serve the degraded catalogue. */
  degraded: boolean;
  /** What the on capabilities provide, flattened. Names and URI prefixes as in the registry. */
  tools: string[];
  prompts: string[];
  resources: string[];
  skills: string[];
  storeSurfaces: string[];
}

/** Everything built is on by default: this is what the deployed Northfield server serves today. */
export const defaultSwitches = (): Required<Switches> =>
  Object.fromEntries(CAPABILITIES.map((c) => [c.id, c.status !== "planned"])) as Required<Switches>;

/**
 * Resolve switches against the registry and, if given, the site's catalogue.
 * - floor capabilities are always on;
 * - planned capabilities are always off;
 * - a capability whose data check fails is off, with the reason;
 * - a capability whose dependency is off is off too (applied until nothing changes).
 */
export function resolve(
  switches: Switches,
  catalog?: Catalog,
  /** Capabilities this server can't offer for the site, with why (e.g. sign-in only at the root URL). */
  unavailable: Partial<Record<CapabilityId, string>> = {},
): Effective {
  const want = { ...defaultSwitches(), ...switches };
  const off: Effective["off"] = {};
  const on = new Set<CapabilityId>();

  for (const c of CAPABILITIES) {
    if (c.status === "planned") {
      off[c.id] = { kind: "planned" };
      continue;
    }
    if (c.status !== "floor" && !want[c.id]) {
      off[c.id] = { kind: "switched-off" };
      continue;
    }
    const why = unavailable[c.id];
    if (why && c.status !== "floor") {
      off[c.id] = { kind: "unavailable", reason: why };
      continue;
    }
    const failed = catalog ? c.requiresData.map((check) => check(catalog)).find((r) => !r.ok) : undefined;
    if (failed && !failed.ok) {
      off[c.id] = { kind: "missing-data", reason: failed.reason };
      continue;
    }
    on.add(c.id);
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const id of [...on]) {
      const missing = capability(id).dependsOn.find((d) => !on.has(d));
      if (missing) {
        on.delete(id);
        off[id] = { kind: "needs", capability: missing };
        changed = true;
      }
    }
  }

  const list = CAPABILITIES.filter((c) => on.has(c.id));
  const flat = (key: keyof Capability["provides"]) => [...new Set(list.flatMap((c) => c.provides[key] ?? []))];
  return {
    on: list.map((c) => c.id),
    off,
    degraded: !on.has("data-quality"),
    tools: flat("tools"),
    prompts: flat("prompts"),
    resources: flat("resources"),
    skills: flat("skills"),
    storeSurfaces: flat("storeSurfaces"),
  };
}

/** True if a resource URI is provided by the effective set (exact URI or a prefix ending in "/"). */
export function servesResource(eff: Pick<Effective, "resources">, uri: string): boolean {
  if (uri.startsWith("skill://")) return eff.resources.includes("*skills*");
  if (!uri.startsWith("ui://") && eff.resources.includes("*guides*")) return true;
  return eff.resources.some((r) => r === uri || (r.endsWith("/") && uri.startsWith(r)));
}

/** True if a prompt (or skill) name is provided: listed by name, or `"*"` for all of the site's own. */
export const servesName = (list: readonly string[], name: string) => list.includes("*") || list.includes(name);

/** The ladder presets: each turns on every built capability up to and including its level. */
export interface Preset {
  id: string;
  name: string;
  level: Level;
  switches: Required<Switches>;
}

const upTo = (level: Level): Required<Switches> =>
  Object.fromEntries(CAPABILITIES.map((c) => [c.id, c.status !== "planned" && c.level <= level])) as Required<Switches>;

export const PRESETS: readonly Preset[] = ([1, 2, 3, 4, 5] as const).map((level) => ({
  id: `l${level}`,
  name: `L${level} ${["Readable", "Visual", "Guided", "Personal", "Transactional"][level - 1]}`,
  level,
  switches: upTo(level),
}));

export const preset = (id: string): Preset | undefined => PRESETS.find((p) => p.id === id);
