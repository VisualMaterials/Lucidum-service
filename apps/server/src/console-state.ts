// Live switch state for the demo console (DC2): one JSON file of per-site overrides, plus an
// append-only change log. The repo's site packs hold the defaults; this file holds only what the
// operator changed. Writes go to a temp file and are renamed into place, so a crash mid-write leaves
// the previous state readable. No visitor data is stored.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type CapabilityId, isCapabilityId, type Switches } from "@agent-ready/capabilities";

export interface ChangeEntry {
  ts: string;
  site: string;
  action: "set" | "reset" | "preset";
  preset?: string;
  /** How the change was made: through the private port or a signed-in session on the public one (DC6). */
  via?: "private" | "signed-in";
  before: Switches;
  after: Switches;
}

type StateFile = { version: 1; sites: Record<string, Switches> };

export interface ConsoleState {
  /** False when the state file can't be written: switches then stay at the packs' defaults. */
  readonly writable: boolean;
  get(site: string): Switches;
  set(
    site: string,
    switches: Switches,
    action?: ChangeEntry["action"],
    preset?: string,
    via?: ChangeEntry["via"],
  ): Switches;
  reset(site: string, via?: ChangeEntry["via"]): void;
  changes(site?: string, limit?: number): ChangeEntry[];
}

const clean = (s: unknown): Switches => {
  if (!s || typeof s !== "object") return {};
  return Object.fromEntries(
    Object.entries(s as Record<string, unknown>).filter(([k, v]) => isCapabilityId(k) && typeof v === "boolean"),
  ) as Switches;
};

/** In-memory state, for tests and for running without a state file. */
export function memoryState(): ConsoleState {
  const sites: Record<string, Switches> = {};
  const log: ChangeEntry[] = [];
  return {
    writable: false,
    get: (site) => ({ ...sites[site] }),
    set(site, switches, action = "set", preset, via) {
      const before = { ...sites[site] };
      sites[site] = { ...before, ...clean(switches) };
      log.push({
        ts: new Date().toISOString(),
        site,
        action,
        ...(preset ? { preset } : {}),
        ...(via ? { via } : {}),
        before,
        after: { ...sites[site] },
      });
      return { ...sites[site] };
    },
    reset(site, via) {
      const before = { ...sites[site] };
      delete sites[site];
      log.push({ ts: new Date().toISOString(), site, action: "reset", ...(via ? { via } : {}), before, after: {} });
    },
    changes: (site, limit = 50) =>
      log
        .filter((c) => !site || c.site === site)
        .slice(-limit)
        .reverse(),
  };
}

/**
 * State backed by `path` (e.g. /data/console-state.json on a Fly volume) and `<dir>/console-changes.jsonl`.
 * If the folder can't be created or written, returns a read-only state that serves the defaults.
 */
export function fileState(path: string): ConsoleState {
  const logPath = join(dirname(path), "console-changes.jsonl");
  let data: StateFile = { version: 1, sites: {} };
  let writable = true;
  try {
    mkdirSync(dirname(path), { recursive: true });
    if (existsSync(path)) {
      const raw = JSON.parse(readFileSync(path, "utf8")) as Partial<StateFile>;
      for (const [site, sw] of Object.entries(raw.sites ?? {})) data.sites[site] = clean(sw);
    }
    // Probe that the folder takes writes (the temp file is reused by every save).
    writeFileSync(`${path}.tmp`, "");
  } catch {
    writable = false;
  }

  const save = (entry: ChangeEntry, next: StateFile) => {
    if (!writable) throw new Error("console state is read-only");
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`);
    renameSync(tmp, path); // atomic on one filesystem: readers see the old file or the new one
    data = next;
    appendFileSync(logPath, `${JSON.stringify(entry)}\n`);
  };

  return {
    get writable() {
      return writable;
    },
    get: (site) => ({ ...data.sites[site] }),
    set(site, switches, action = "set", preset, via) {
      const before = { ...data.sites[site] };
      const after = { ...before, ...clean(switches) };
      save(
        {
          ts: new Date().toISOString(),
          site,
          action,
          ...(preset ? { preset } : {}),
          ...(via ? { via } : {}),
          before,
          after,
        },
        { version: 1, sites: { ...data.sites, [site]: after } },
      );
      return { ...after };
    },
    reset(site, via) {
      const before = { ...data.sites[site] };
      const { [site]: _gone, ...rest } = data.sites;
      save(
        { ts: new Date().toISOString(), site, action: "reset", ...(via ? { via } : {}), before, after: {} },
        { version: 1, sites: rest },
      );
    },
    changes(site, limit = 50) {
      if (!existsSync(logPath)) return [];
      const lines = readFileSync(logPath, "utf8").trim().split("\n").filter(Boolean);
      const out: ChangeEntry[] = [];
      for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
        try {
          const e = JSON.parse(lines[i] ?? "") as ChangeEntry;
          if (!site || e.site === site) out.push(e);
        } catch {
          // A torn last line from a crash: skip it.
        }
      }
      return out;
    },
  };
}

export type { CapabilityId };
