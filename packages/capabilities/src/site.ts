// Site packs (demo console spec, section 5): sites/<id>/site.json plus the files it points at.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { loadAcpFeed, loadCatalog, loadDemoAccounts, loadShopifyExport } from "@agent-ready/catalog-core";
import { type Catalog, CONTRACTS_DIR, type DemoAccounts } from "@agent-ready/contracts";
import { Ajv2020 } from "ajv/dist/2020.js";
import { CAPABILITIES, type CapabilityId, isCapabilityId } from "./registry.ts";
import { resolve, type Switches } from "./resolve.ts";

export interface ShowcaseItem {
  where: "chat" | "store";
  label: string;
  image?: string;
  path?: string;
  focus?: string;
  prompt?: string;
  tool?: string;
}

export interface SiteScene {
  id: string;
  name: string;
  preset: string;
  beats: { prompt: string; shows: string }[];
}

/** site.json, as written. Paths are relative to its folder. */
export interface SiteJson {
  id: string;
  name: string;
  fictional: true;
  /** A rival store for the agent shopper lab: never served or listed. */
  lab?: boolean;
  vertical: string;
  summary?: string;
  catalog: { format: "native" | "acp" | "shopify"; path: string; storePath?: string };
  accounts?: string;
  prompts: string[];
  skills: string[];
  photos?: { manifest: string; root: string };
  theme?: { colors?: Record<string, string>; fonts?: Record<string, string> };
  defaults: Record<string, boolean>;
  scenes?: SiteScene[];
  caseNotes?: string;
  showcase?: Record<string, ShowcaseItem[]>;
}

export interface SitePack {
  dir: string;
  json: SiteJson;
  catalog: Catalog;
  accounts?: DemoAccounts;
  defaults: Switches;
}

/** Default folder holding one sub-folder per site. */
export const SITES_DIR = resolvePath(CONTRACTS_DIR, "../sites");

let validate: ReturnType<Ajv2020["compile"]> | undefined;
const schemaValidator = () => {
  validate ??= new Ajv2020({ strict: true, allErrors: true }).compile(
    JSON.parse(readFileSync(join(CONTRACTS_DIR, "site.schema.json"), "utf8")),
  );
  return validate;
};

export class SitePackError extends Error {
  readonly site: string;
  readonly problems: string[];
  constructor(site: string, problems: string[]) {
    super(`site ${site}: ${problems.join("; ")}`);
    this.site = site;
    this.problems = problems;
  }
}

/** Read and schema-check a site.json. Throws SitePackError with every problem found. */
export function readSiteJson(dir: string): SiteJson {
  const file = join(dir, "site.json");
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new SitePackError(dir, [`cannot read site.json: ${(e as Error).message}`]);
  }
  const v = schemaValidator();
  if (!v(raw)) {
    throw new SitePackError(
      dir,
      (v.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message ?? "is invalid"}`),
    );
  }
  const json = raw as SiteJson;
  const problems = Object.keys(json.defaults)
    .filter((k) => !isCapabilityId(k))
    .map((k) => `defaults: unknown capability "${k}"`);
  for (const s of json.scenes ?? []) {
    for (const b of s.beats)
      if (!isCapabilityId(b.shows)) problems.push(`scene ${s.id}: unknown capability "${b.shows}"`);
  }
  for (const k of Object.keys(json.showcase ?? {})) {
    if (!isCapabilityId(k)) problems.push(`showcase: unknown capability "${k}"`);
  }
  if (problems.length) throw new SitePackError(json.id, problems);
  return json;
}

/** Load a site pack: site.json, its catalogue (through the existing loaders) and its demo accounts. */
export function loadSitePack(dir: string): SitePack {
  const json = readSiteJson(dir);
  const at = (p: string) => resolvePath(dir, p);
  let catalog: Catalog;
  try {
    if (json.catalog.format === "native") catalog = loadCatalog(at(json.catalog.path));
    else {
      if (!json.catalog.storePath) throw new Error(`format ${json.catalog.format} needs catalog.storePath`);
      const load = json.catalog.format === "acp" ? loadAcpFeed : loadShopifyExport;
      catalog = load(at(json.catalog.path), at(json.catalog.storePath));
    }
  } catch (e) {
    throw new SitePackError(json.id, [`catalogue: ${(e as Error).message}`]);
  }
  let accounts: DemoAccounts | undefined;
  if (json.accounts) {
    try {
      accounts = loadDemoAccounts(at(json.accounts));
    } catch (e) {
      throw new SitePackError(json.id, [`accounts: ${(e as Error).message}`]);
    }
  }
  const defaults: Switches = Object.fromEntries(
    Object.entries(json.defaults).filter(([k]) => isCapabilityId(k)),
  ) as Switches;
  return { dir, json, catalog, ...(accounts ? { accounts } : {}), defaults };
}

/**
 * Every site pack under a folder, sorted by id. Lab packs (`"lab": true`, rival stores for the agent
 * shopper lab) are left out unless `lab` is "include" or "only", so the server, console and showcase never see them.
 */
export function loadSitePacks(
  root: string = SITES_DIR,
  { lab = "exclude" }: { lab?: "exclude" | "include" | "only" } = {},
): SitePack[] {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(root, d.name, "site.json")))
    .map((d) => loadSitePack(join(root, d.name)))
    .filter((p) => (lab === "include" ? true : lab === "only" ? p.json.lab === true : p.json.lab !== true))
    .sort((a, b) => a.json.id.localeCompare(b.json.id));
}

export interface CheckReport {
  site: string;
  errors: string[];
  warnings: string[];
}

interface PhotoManifest {
  photos?: Record<string, { alt?: string; widths?: number[]; kind?: string }[]>;
}

/**
 * `pnpm site:check`: everything a site needs before it can be served.
 * Errors block; warnings are listed for the site's spec to settle.
 */
export function checkSitePack(dir: string): CheckReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  let pack: SitePack;
  try {
    pack = loadSitePack(dir);
  } catch (e) {
    return { site: dir, errors: e instanceof SitePackError ? e.problems : [(e as Error).message], warnings };
  }
  const { json, catalog } = pack;

  if (!/fictional/i.test(catalog.store.name)) {
    errors.push(`the catalogue's store name "${catalog.store.name}" must say it is fictional`);
  }
  if (catalog.items.length === 0) errors.push("the catalogue has no items");

  // Every capability switched on by default must have the data it needs.
  const eff = resolve(pack.defaults, catalog);
  for (const [id, why] of Object.entries(eff.off) as [CapabilityId, (typeof eff.off)[CapabilityId]][]) {
    if (!why) continue;
    const wanted = pack.defaults[id] !== false && CAPABILITIES.find((c) => c.id === id)?.status !== "planned";
    if (wanted && why.kind === "missing-data") errors.push(`default capability "${id}" can't be on: ${why.reason}`);
    if (wanted && why.kind === "needs")
      errors.push(`default capability "${id}" needs "${why.capability}", which is off`);
  }
  if (pack.defaults["sign-in"] !== false && !pack.accounts) {
    errors.push('"sign-in" is on by default but the pack has no accounts file');
  }
  if (json.caseNotes && !existsSync(resolvePath(dir, json.caseNotes))) {
    errors.push(`caseNotes file ${json.caseNotes} does not exist`);
  }

  for (const [id, items] of Object.entries(json.showcase ?? {})) {
    for (const item of items) {
      if (item.image && !existsSync(resolvePath(dir, item.image)))
        warnings.push(`showcase ${id}: image ${item.image} does not exist yet (run pnpm site:shots)`);
    }
  }

  if (json.photos) {
    const manifestPath = resolvePath(dir, json.photos.manifest);
    const root = resolvePath(dir, json.photos.root);
    if (!existsSync(manifestPath)) errors.push(`photo manifest ${json.photos.manifest} does not exist`);
    else {
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as PhotoManifest;
      const photos = manifest.photos ?? {};
      for (const [itemId, list] of Object.entries(photos)) {
        if (!catalog.items.some((i) => i.id === itemId))
          warnings.push(`photos for ${itemId}, which is not in the catalogue`);
        for (const p of list) {
          if (!p.alt?.trim()) errors.push(`${itemId} ${p.kind ?? "photo"}: no alt text`);
          for (const w of p.widths ?? []) {
            const f = join(root, itemId, `${p.kind}-${w}.webp`);
            if (!existsSync(f)) errors.push(`${itemId}: missing ${p.kind}-${w}.webp`);
          }
        }
      }
      const unphotographed = catalog.items.filter((i) => !photos[i.id]?.length).map((i) => i.id);
      if (unphotographed.length)
        warnings.push(`no photos yet for ${unphotographed.length} items (${unphotographed.join(", ")})`);
    }
  } else warnings.push("no photos declared");

  return { site: json.id, errors, warnings };
}

/** Where a pack's file lives, for messages. */
export const siteFile = (pack: SitePack, rel: string) => resolvePath(pack.dir, rel);
export const siteDirOf = (siteJsonPath: string) => dirname(siteJsonPath);
