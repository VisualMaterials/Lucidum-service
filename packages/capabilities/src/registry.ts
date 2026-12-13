// The capability registry (demo console spec, section 4). One typed list of everything the console can
// switch on or off for a site. Pure data and pure functions: no I/O, so the server, the console and the
// tests all read the same thing.
import type { Catalog } from "@agent-ready/contracts";
import { ACCOUNT_TOOL_NAMES, BASKET_TOOL_NAMES } from "@agent-ready/contracts";

/** Rungs of the dynamism ladder (research doc "How far an MCP server can go", 3 Dec 2026). */
export type Level = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const LEVEL_NAMES: Record<Level, string> = {
  1: "Readable",
  2: "Visual",
  3: "Guided",
  4: "Personal",
  5: "Transactional",
  6: "Proactive",
  7: "Operator",
};

export type CapabilityKind = "tools" | "prompt" | "skill" | "view" | "resource" | "auth" | "data";

export type CapabilityId =
  | "catalogue"
  | "stock-and-shipping"
  | "data-quality"
  | "in-chat-views"
  | "guided-prompts"
  | "guides"
  | "skill"
  | "size-advice"
  | "sign-in"
  | "basket-handoff"
  | "proactive"
  | "operator";

/** What a site's catalogue offers, checked before a capability can be switched on. */
export type DataCheck = (catalog: Catalog) => { ok: true } | { ok: false; reason: string };

/** Where a shopper notices the capability. "chatgpt" stays unverified until tested (phase-2 README, choice 6). */
export type Surface = "claude" | "chatgpt" | "store";

export interface Provides {
  tools?: readonly string[];
  /** Prompt names; `"*"` means every prompt the site's pack defines. */
  prompts?: readonly string[];
  /**
   * Resource URIs, or prefixes ending in `/`. `"*skills*"` is every skill:// resource of the site;
   * `"*guides*"` is every other site resource (guides and policies), i.e. not ui:// and not skill://.
   */
  resources?: readonly string[];
  /** Skill names; `"*"` means every skill the site's pack defines. */
  skills?: readonly string[];
  /** Store surfaces (storefront-finish §6) that DC4 hides when the capability is off. */
  storeSurfaces?: readonly string[];
}

export interface Capability {
  id: CapabilityId;
  name: string;
  /** What a shopper notices, in one line. */
  oneLiner: string;
  level: Level;
  kind: CapabilityKind;
  provides: Provides;
  /** Capabilities that must also be on. Switching one of these off switches this off too. */
  dependsOn: readonly CapabilityId[];
  requiresData: readonly DataCheck[];
  /** `floor`: always on, cannot be switched off. `planned`: shown greyed, not switchable yet. */
  status: "built" | "floor" | "planned";
  surfaces: readonly Surface[];
  /** Eval prompt files that measure it (evals/prompts/). */
  evals: readonly string[];
  /** The spec that built or will build it. */
  spec: string;
}

const hasShipping: DataCheck = (c) =>
  c.items.some((i) => i.shipping.length > 0) ? { ok: true } : { ok: false, reason: "no item has shipping options" };

const hasImages: DataCheck = (c) =>
  c.items.every((i) => i.image_url.length > 0) ? { ok: true } : { ok: false, reason: "some items have no image_url" };

const hasSizeCharts: DataCheck = (c) =>
  (c.store.size_charts?.length ?? 0) > 0 ? { ok: true } : { ok: false, reason: "no size charts in the store" };

const hasFit: DataCheck = (c) =>
  c.items.some((i) => i.fit) ? { ok: true } : { ok: false, reason: "no item has fit data" };

export const CAPABILITIES: readonly Capability[] = [
  {
    id: "catalogue",
    name: "Catalogue search and product detail",
    oneLiner: "The assistant can find products and read their details.",
    level: 1,
    kind: "tools",
    provides: { tools: ["search_products", "get_product"] },
    dependsOn: [],
    requiresData: [],
    status: "floor",
    surfaces: ["claude", "chatgpt", "store"],
    evals: ["specific-item.jsonl", "comparison.jsonl", "budget.jsonl", "fit.jsonl", "kit.jsonl"],
    spec: "specs/02-server-core.md",
  },
  {
    id: "stock-and-shipping",
    name: "Stock and shipping",
    oneLiner: "Live stock by size and colour, delivery options and dates for the shopper's country.",
    level: 1,
    kind: "tools",
    provides: {
      tools: ["check_availability", "get_shipping_options"],
      storeSurfaces: ["delivery-promise", "delivered-by-filter"],
    },
    dependsOn: ["catalogue"],
    requiresData: [hasShipping],
    status: "built",
    surfaces: ["claude", "chatgpt", "store"],
    evals: ["availability.jsonl", "shipping-country.jsonl", "uk-vs-us.jsonl", "deadline.jsonl"],
    spec: "specs/phase-2/02-deadline-and-compatibility-tools.md",
  },
  {
    id: "data-quality",
    name: "Data quality: full catalogue",
    oneLiner: "On: full product data. Off: the degraded feed from the evals (vague titles, no attributes).",
    level: 1,
    kind: "data",
    provides: {},
    dependsOn: [],
    requiresData: [],
    status: "built",
    surfaces: ["claude", "chatgpt"],
    evals: ["(every prompt file: full vs degraded condition)"],
    spec: "specs/03-evals.md",
  },
  {
    id: "in-chat-views",
    name: "In-chat views",
    oneLiner: "Product lists and cards render as visual views inside the chat.",
    level: 2,
    kind: "view",
    provides: { resources: ["ui://catalog/"] },
    dependsOn: ["catalogue"],
    requiresData: [hasImages],
    status: "built",
    surfaces: ["claude", "chatgpt"],
    evals: [],
    spec: "specs/phase-2/06-ui-views.md",
  },
  {
    id: "guided-prompts",
    name: "Guided prompts",
    oneLiner: "Ready-made starting points such as planning kit for a trip or checking fit.",
    level: 3,
    kind: "prompt",
    provides: { prompts: ["*"], storeSurfaces: ["trip-kit-field-note", "ask-panel"] },
    dependsOn: ["catalogue"],
    requiresData: [],
    status: "built",
    surfaces: ["claude", "chatgpt", "store"],
    evals: [],
    spec: "specs/phase-2/03-guidance-layer.md",
  },
  {
    id: "guides",
    name: "Size and fit guides",
    oneLiner: "The assistant can read the store's size charts, fit guides, kit lists and policies.",
    level: 3,
    kind: "resource",
    provides: { resources: ["*guides*"] },
    dependsOn: ["catalogue"],
    requiresData: [],
    status: "built",
    surfaces: ["claude", "chatgpt"],
    evals: [],
    spec: "specs/phase-2/03-guidance-layer.md",
  },
  {
    id: "skill",
    name: "Skill",
    oneLiner: "The store's own know-how, packaged as a skill the assistant can follow.",
    level: 3,
    kind: "skill",
    provides: { skills: ["*"], resources: ["*skills*"] },
    dependsOn: ["catalogue"],
    requiresData: [],
    status: "built",
    surfaces: ["claude"],
    evals: [],
    spec: "specs/phase-2/03-guidance-layer.md",
  },
  {
    id: "size-advice",
    name: "Size advice",
    oneLiner: "Recommends a size from the shopper's measurements or usual size.",
    level: 3,
    kind: "tools",
    provides: { tools: ["recommend_size"], storeSurfaces: ["find-my-size"] },
    dependsOn: ["catalogue"],
    requiresData: [hasSizeCharts, hasFit],
    status: "built",
    surfaces: ["claude", "chatgpt", "store"],
    evals: ["fit.jsonl"],
    spec: "specs/phase-2/03-guidance-layer.md",
  },
  {
    id: "sign-in",
    name: "Sign-in and account",
    oneLiner: "Signed-in shoppers see past orders and saved sizes and can ask for an exchange.",
    level: 4,
    kind: "auth",
    provides: { tools: [...ACCOUNT_TOOL_NAMES], storeSurfaces: ["account-page"] },
    dependsOn: ["catalogue"],
    requiresData: [],
    status: "built",
    surfaces: ["claude", "chatgpt", "store"],
    evals: [],
    spec: "specs/phase-2/05-sign-in-and-account.md",
  },
  {
    id: "basket-handoff",
    name: "Basket and checkout handoff",
    oneLiner: "The assistant builds a basket and hands it to the store's own checkout page.",
    level: 5,
    kind: "tools",
    provides: { tools: [...BASKET_TOOL_NAMES], storeSurfaces: ["bag-handoff"] },
    dependsOn: ["catalogue", "stock-and-shipping"],
    requiresData: [],
    status: "built",
    surfaces: ["claude", "chatgpt", "store"],
    evals: [],
    spec: "specs/phase-2/04-basket-and-checkout.md",
  },
  {
    id: "proactive",
    name: "Proactive updates",
    oneLiner: "The store tells the assistant when something changes (MCP Events, Tasks).",
    level: 6,
    kind: "tools",
    provides: {},
    dependsOn: [],
    requiresData: [],
    status: "planned",
    surfaces: [],
    evals: [],
    spec: "(not written)",
  },
  {
    id: "operator",
    name: "Operator agent",
    oneLiner: "A staff-side assistant that works the store, not just shops it.",
    level: 7,
    kind: "tools",
    provides: {},
    dependsOn: [],
    requiresData: [],
    status: "planned",
    surfaces: [],
    evals: [],
    spec: "(not written)",
  },
];

export const CAPABILITY_IDS = CAPABILITIES.map((c) => c.id) as readonly CapabilityId[];

export const capability = (id: CapabilityId): Capability => {
  const c = CAPABILITIES.find((x) => x.id === id);
  if (!c) throw new Error(`unknown capability ${id}`);
  return c;
};

export const isCapabilityId = (v: string): v is CapabilityId => (CAPABILITY_IDS as readonly string[]).includes(v);

/** The capability that provides a tool, if any. */
export const capabilityFor = (tool: string): Capability | undefined =>
  CAPABILITIES.find((c) => c.provides.tools?.includes(tool));
