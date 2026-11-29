/**
 * FICTIONAL DEMO DATA GENERATOR.
 *
 * "Northfield Outdoor Supply" is an invented store. Every brand, product, price, stock
 * level and URL produced here is made up; URLs use the reserved `.example` domain.
 * No real brand, store or client data may be added to this file.
 *
 * Output is a pure function of the seed: same seed → byte-identical JSON.
 */
import type {
  Availability,
  CatalogFile,
  CatalogItem,
  Currency,
  ReturnPolicy,
  ShippingOption,
  Variant,
} from "../schema";

export const DEFAULT_SEED = 20261128;

export const FICTIONAL_NOTICE =
  "FICTIONAL DEMO DATA. Northfield Outdoor Supply is an invented store. All brands, products, " +
  "prices, stock levels and URLs are made up for testing. Not real brand, store or client data.";

const STORE_URL = "https://northfield.example";

/** mulberry32: small, fast, deterministic PRNG. */
function createRng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)] as T;
  const sample = <T>(xs: readonly T[], n: number): T[] => {
    const pool = [...xs];
    const out: T[] = [];
    while (out.length < n && pool.length > 0)
      out.push(pool.splice(int(0, pool.length - 1), 1)[0] as T);
    return out;
  };
  return { next, int, pick, sample };
}
type Rng = ReturnType<typeof createRng>;

const BRANDS = [
  "Northfield Basics",
  "Fellcrest",
  "Tarnwick",
  "Brackenmoor Co.",
  "Hollin & Pike",
  "Scarrow Gear",
] as const;

const COLOURS = ["Moss", "Slate", "Ember", "Fjord", "Heather", "Sand", "Charcoal"] as const;
const ADJECTIVES = ["Trail", "Ridge", "Summit", "Valley", "Tor", "Beck", "Moor", "Cairn", "Gill"];

interface CategorySpec {
  slug: string;
  name: string;
  code: string;
  nouns: readonly string[];
  /** Price range in major units. */
  price: [number, number];
  /** Builds the variant attribute matrix for one product. */
  axes: (rng: Rng) => Record<string, string[]>;
  blurb: string;
}

const CATEGORIES: readonly CategorySpec[] = [
  {
    slug: "tents",
    name: "Tents & Shelters",
    code: "TEN",
    nouns: ["Tent", "Tarp Shelter", "Bivvy", "Dome Tent", "Tunnel Tent"],
    price: [45, 520],
    axes: (r) => ({ capacity: r.sample(["1P", "2P", "3P", "4P"], r.int(1, 3)).sort() }),
    blurb: "A weatherproof shelter with taped seams and a quick-pitch frame.",
  },
  {
    slug: "sleeping",
    name: "Sleeping Bags & Mats",
    code: "SLP",
    nouns: ["Sleeping Bag", "Down Quilt", "Sleeping Mat", "Camp Pillow"],
    price: [18, 340],
    axes: (r) => ({ length: r.sample(["Regular", "Long", "Wide"], r.int(1, 2)) }),
    blurb: "Rated for three-season use with a compressible fill.",
  },
  {
    slug: "backpacks",
    name: "Backpacks",
    code: "BAG",
    nouns: ["Daypack", "Trekking Pack", "Hydration Pack", "Duffel"],
    price: [25, 260],
    axes: (r) => ({
      volume: r.sample(["20L", "30L", "45L", "65L"], r.int(1, 2)).sort(),
      colour: r.sample(COLOURS, r.int(1, 3)),
    }),
    blurb: "Ventilated back panel, hip-belt pockets and a removable rain cover.",
  },
  {
    slug: "footwear",
    name: "Footwear",
    code: "FTW",
    nouns: ["Hiking Boot", "Trail Shoe", "Approach Shoe", "Camp Sandal"],
    price: [35, 230],
    axes: (r) => ({
      size: r
        .sample(["UK 5", "UK 6", "UK 7", "UK 8", "UK 9", "UK 10", "UK 11"], r.int(3, 6))
        .sort(),
      colour: r.sample(COLOURS, r.int(1, 2)),
    }),
    blurb: "Grippy outsole, cushioned midsole and a waterproof membrane.",
  },
  {
    slug: "clothing",
    name: "Clothing",
    code: "CLO",
    nouns: [
      "Rain Jacket",
      "Fleece",
      "Base Layer",
      "Softshell",
      "Hiking Trousers",
      "Insulated Gilet",
    ],
    price: [15, 290],
    axes: (r) => ({
      size: r.sample(["XS", "S", "M", "L", "XL", "XXL"], r.int(3, 5)),
      colour: r.sample(COLOURS, r.int(1, 3)),
    }),
    blurb: "Breathable, quick-drying fabric cut for layering.",
  },
  {
    slug: "cooking",
    name: "Camp Kitchen",
    code: "CKN",
    nouns: ["Stove", "Cook Set", "Mug", "Water Filter", "Spork Set", "Flask"],
    price: [6, 140],
    axes: (r) => (r.next() < 0.5 ? {} : { colour: r.sample(COLOURS, r.int(1, 2)) }),
    blurb: "Lightweight and packable for camp cooking.",
  },
];

const SHIPPING_POOL: Record<string, ShippingOption> = {
  uk_standard: {
    id: "uk_standard",
    label: "UK Standard",
    countries: ["GB"],
    price: { amount: 395, currency: "GBP" },
    min_days: 2,
    max_days: 4,
  },
  uk_express: {
    id: "uk_express",
    label: "UK Next Day",
    countries: ["GB"],
    price: { amount: 795, currency: "GBP" },
    min_days: 1,
    max_days: 1,
  },
  eu_standard: {
    id: "eu_standard",
    label: "EU Standard",
    countries: ["DE", "FR", "IE", "NL", "ES"],
    price: { amount: 1295, currency: "GBP" },
    min_days: 4,
    max_days: 8,
  },
  us_standard: {
    id: "us_standard",
    label: "US Standard",
    countries: ["US"],
    price: { amount: 999, currency: "USD" },
    min_days: 5,
    max_days: 9,
  },
  us_express: {
    id: "us_express",
    label: "US Express",
    countries: ["US"],
    price: { amount: 2499, currency: "USD" },
    min_days: 2,
    max_days: 3,
  },
};

const STANDARD_RETURNS: ReturnPolicy = {
  days: 30,
  free_returns: true,
  url: `${STORE_URL}/returns`,
};
const LIMITED_RETURNS: ReturnPolicy = {
  days: 14,
  free_returns: false,
  url: `${STORE_URL}/returns#limited`,
};

/** Cartesian product of attribute axes; `[{}]` when there are none. */
function combinations(axes: Record<string, string[]>): Record<string, string>[] {
  return Object.entries(axes).reduce<Record<string, string>[]>(
    (acc, [name, values]) => acc.flatMap((combo) => values.map((v) => ({ ...combo, [name]: v }))),
    [{}],
  );
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const skuPart = (s: string) =>
  s
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 4);

function stock(rng: Rng): { availability: Availability; inventory_qty: number } {
  const roll = rng.next();
  if (roll < 0.1) return { availability: "out_of_stock", inventory_qty: 0 };
  if (roll < 0.15) return { availability: "preorder", inventory_qty: 0 };
  return { availability: "in_stock", inventory_qty: rng.int(1, 120) };
}

/** Round to a retail-looking price ending in .99 / .49 / .00, in minor units. */
function retailPrice(rng: Rng, [min, max]: [number, number]): number {
  const major = rng.int(min, max);
  const ending = rng.pick([99, 49, 0]);
  return ending === 0 ? major * 100 : (major - 1) * 100 + ending;
}

function buildItem(rng: Rng, cat: CategorySpec, index: number, baseTime: number): CatalogItem {
  const brand = rng.pick(BRANDS);
  const title = `${brand.replace(/ Co\.$/, "")} ${rng.pick(ADJECTIVES)} ${rng.pick(cat.nouns)}`;
  const id = `nf-${cat.slug}-${String(index + 1).padStart(3, "0")}`;
  // ~60% of lines priced in GBP (UK storefront), ~40% imported lines priced in USD.
  const currency: Currency = rng.next() < 0.6 ? "GBP" : "USD";
  const base = retailPrice(rng, cat.price);
  const combos = combinations(cat.axes(rng));

  const variants: Variant[] = combos.map((attributes) => {
    const suffix = Object.values(attributes).map(skuPart).join("-");
    const uplift = rng.next() < 0.3 ? rng.int(1, 4) * 500 : 0;
    return {
      sku: `NF-${cat.code}-${String(index + 1).padStart(3, "0")}-${suffix || "STD"}`,
      attributes,
      price: { amount: base + uplift, currency },
      ...stock(rng),
    };
  });

  const shipping =
    currency === "GBP"
      ? ["uk_standard", "uk_express", ...(rng.next() < 0.6 ? ["eu_standard"] : [])]
      : ["us_standard", ...(rng.next() < 0.5 ? ["us_express"] : [])];

  const imageCount = rng.int(1, 4);
  const slug = slugify(title);
  // Fixed base time + seeded offset keeps output reproducible (never Date.now()).
  const updated = new Date(baseTime + rng.int(0, 300 * 24 * 3600) * 1000);

  return {
    id,
    title,
    description: `${title}. ${cat.blurb} Fictional demo product.`,
    brand,
    category: cat.name,
    url: `${STORE_URL}/products/${id}-${slug}`,
    images: Array.from({ length: imageCount }, (_, i) => `${STORE_URL}/images/${id}-${i + 1}.jpg`),
    variants,
    shipping: shipping.map((s) => structuredClone(SHIPPING_POOL[s] as ShippingOption)),
    returns: structuredClone(cat.slug === "cooking" ? LIMITED_RETURNS : STANDARD_RETURNS),
    updated_at: updated.toISOString(),
  };
}

/** Generate the fictional Northfield catalogue (150–300 items across 6 categories). */
export function generateNorthfieldCatalog(seed: number = DEFAULT_SEED): CatalogFile {
  const rng = createRng(seed);
  const baseTime = Date.UTC(2026, 0, 1);
  const items: CatalogItem[] = [];
  for (const cat of CATEGORIES) {
    const count = rng.int(28, 45);
    for (let i = 0; i < count; i++) items.push(buildItem(rng, cat, i, baseTime));
  }
  return {
    _notice: FICTIONAL_NOTICE,
    store: { name: "Northfield Outdoor Supply", url: STORE_URL, fictional: true },
    generator: { name: "@lucidum/catalog-core/fixtures/northfield", seed },
    items,
  };
}

/** Stable serialisation used for the committed fixture file. */
export function serializeCatalog(file: CatalogFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}
