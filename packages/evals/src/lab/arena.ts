// The arena one trip shops in: three stores, shown in a seeded order under neutral labels (store_a, store_b, store_c),
// with each store's catalogue tools served in process as `store_a__search_products` and so on.
import type { Catalog, CatalogItem, ToolDefinition } from "@agent-ready/contracts";
import { degradeCatalog } from "../degrade.ts";
import type { CatalogServer } from "../server.ts";
import { createEvalServer } from "../server.ts";
import type { Condition } from "../types.ts";
import { LAB_STORES, type LabCatalogs, type LabStoreId } from "./briefs.ts";
import { rng, shuffle } from "./random.ts";

/** The store whose share is measured. Conditions change this store's data only. */
export const BRAND: LabStoreId = LAB_STORES[0];

/** What each condition does to the brand's catalogue. A later one (e.g. "fixed") is one more entry here. */
export const CONDITION_TRANSFORMS: Record<Condition, (c: Catalog) => Catalog> = {
  full: (c) => c,
  degraded: degradeCatalog,
};

/** Anything that yields a catalogue: a site pack today, a live feed later. */
export interface LabStore {
  id: LabStoreId;
  catalog(): Catalog;
}

export const packStores = (catalogs: LabCatalogs): LabStore[] =>
  LAB_STORES.map((id) => ({ id, catalog: () => catalogs[id] }));

/**
 * The catalogue tools the lab offers. `recommend_size` is left out: the rival packs turn size advice off, and no brief
 * asks for a size.
 */
export const LAB_TOOLS = ["search_products", "get_product", "check_availability", "get_shipping_options"];

// "(fictional)", "(fictional maker)", "(illustrative)": honest notes for people reading the packs.
const NOTE = /\s*\((?:fictional|illustrative)[^)]*\)/gi;
const plain = (s: string) => s.replace(NOTE, "");

/**
 * Removes what would tell the model it is in an experiment, or tell the stores apart by anything but their products.
 * The packs label themselves for human readers: the rivals' image alt text says "this fictional lab store has no
 * product photos", and only the brand has a real address. Every store gets the same treatment: example URLs, alt text
 * equal to the title, and no "(fictional)" or "(illustrative)" notes. Prices, stock, delivery, tags and all other
 * attributes are untouched, so the briefs' ground truth is unaffected.
 */
export function neutralise(id: LabStoreId, c: Catalog): Catalog {
  const base = `https://${id}.example`;
  const item = (i: CatalogItem): CatalogItem => ({
    ...i,
    title: plain(i.title),
    description: plain(i.description),
    attributes: Object.fromEntries(Object.entries(i.attributes).map(([k, v]) => [k, plain(v)])),
    url: `${base}/products/${i.id}`,
    image_url: `${base}/images/${i.id}.jpg`,
    image_alt: plain(i.title),
  });
  return { ...c, store: { ...c.store, name: plain(c.store.name), base_url: base }, items: c.items.map(item) };
}

export type StoreServers = Record<LabStoreId, CatalogServer>;

/** One server per store for a condition. The transform applies to the brand only; rivals are the same in every one. */
export function conditionServers(stores: LabStore[], condition: Condition): StoreServers {
  return Object.fromEntries(
    stores.map((s) => {
      const catalog = neutralise(s.id, s.catalog());
      return [s.id, createEvalServer(s.id === BRAND ? CONDITION_TRANSFORMS[condition](catalog) : catalog)];
    }),
  ) as StoreServers;
}

export const LABELS = ["store_a", "store_b", "store_c"] as const;
export type StoreLabel = (typeof LABELS)[number];

/** One store's place in a trip. Position 1 is the store whose tools are listed first. */
export interface Placement {
  position: number;
  label: StoreLabel;
  store: LabStoreId;
}

/**
 * Store order and labels for one trip, from the run's seed.
 *
 * Order: a random order per brief, rotated by one for each repeat, so over three repeats every store is shown in every
 * position exactly once per brief. Labels: shuffled independently for each repeat, so a label doesn't give the position
 * away. Model and condition are not part of the seed: both models and both conditions see the same layouts, so a
 * difference between them isn't a difference in layout.
 */
export function placements(seed: number, briefId: string, repeat: number): Placement[] {
  const base = shuffle([...LAB_STORES], rng(`${seed}|${briefId}|order`));
  const labels = shuffle([...LABELS], rng(`${seed}|${briefId}|${repeat}|labels`));
  return base.map((_, i) => ({
    position: i + 1,
    label: labels[i] as StoreLabel,
    store: base[(i + repeat - 1) % base.length] as LabStoreId,
  }));
}

const SEPARATOR = "__";

/** The three stores as one CatalogServer: tools listed in shown order, calls routed by label. */
export function arenaServer(servers: StoreServers, layout: Placement[]): CatalogServer {
  const tools: ToolDefinition[] = layout.flatMap(({ label, store }) =>
    servers[store]
      .listTools()
      .filter((t) => LAB_TOOLS.includes(t.name))
      .map((t) => ({
        ...t,
        name: `${label}${SEPARATOR}${t.name}` as ToolDefinition["name"],
        description: `[${label}] ${t.description}`,
      })),
  );
  return {
    listTools: () => tools,
    async callTool(name, args) {
      const [label, ...rest] = name.split(SEPARATOR);
      const tool = rest.join(SEPARATOR);
      const place = layout.find((p) => p.label === label);
      if (!place || !LAB_TOOLS.includes(tool)) {
        const error = { code: "INVALID_INPUT", message: `Unknown tool ${name}.` };
        return { content: [{ type: "text", text: JSON.stringify({ error }) }], isError: true };
      }
      return servers[place.store].callTool(tool, args);
    },
  };
}
