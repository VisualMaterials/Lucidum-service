import type { Catalog, CatalogItem, SizeChart } from "@agent-ready/contracts";
import { KIT_LISTS, type KitList } from "./kit-lists.ts";
import { FIT_ADJUSTMENTS, MEASUREMENTS } from "./sizing.ts";

/**
 * Northfield's guides and policies as MCP resources (spec 03). Everything is
 * rendered from the catalogue fixture or from kit-lists.ts, so the documents can't
 * drift from the data the tools use. Order is fixed: policies, size charts (fixture
 * order), fit guides (item order), kit lists, then the skill.
 */

export const MARKDOWN = "text/markdown";

export const GUIDE_TEMPLATES = [
  {
    uriTemplate: "northfield://guides/size-charts/{chart_id}",
    name: "size-chart",
    title: "Size chart",
    description: "One of Northfield's size charts, with the measurement each size covers.",
    mimeType: MARKDOWN,
  },
  {
    uriTemplate: "northfield://guides/fit/{product_id}",
    name: "fit-guide",
    title: "Fit guide for a product",
    description: "How one product fits: its size chart, cut, fit note, how to measure, and which sizes are in stock.",
    mimeType: MARKDOWN,
  },
  {
    uriTemplate: "northfield://guides/kit-lists/{trip_type}",
    name: "kit-list",
    title: "Kit list for a trip",
    description: `Northfield's kit list for a trip type, by kit_role. Trip types: ${KIT_LISTS.map((l) => l.id).join(", ")}.`,
    mimeType: MARKDOWN,
  },
] as const;

export interface GuideResource {
  uri: string;
  name: string;
  title: string;
  description: string;
  mimeType: string;
}

interface Doc extends GuideResource {
  render: () => string;
}

const table = (head: string[], rows: string[][]): string =>
  [
    `| ${head.join(" | ")} |`,
    `| ${head.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");

const FICTIONAL = "_Northfield Outdoor is a fictional demo store. This guide is invented for the demo._";

function sizeChartDoc(chart: SizeChart): string {
  const keys = [...new Set(chart.rows.flatMap((r) => Object.keys(r.measurements)))];
  const hasUk = chart.rows.some((r) => r.uk_size);
  const head = [
    "Size",
    ...(hasUk ? ["UK size"] : []),
    ...keys.map((k) => `${MEASUREMENTS[k]?.label ?? k} (${MEASUREMENTS[k]?.unit || "size"})`),
  ];
  const rows = chart.rows.map((r) => [
    r.size,
    ...(hasUk ? [r.uk_size ?? ""] : []),
    ...keys.map((k) => {
      const m = r.measurements[k];
      return m ? `${m.min}-${m.max}` : "";
    }),
  ]);
  const how = keys.map((k) => `- **${MEASUREMENTS[k]?.label ?? k}**: ${MEASUREMENTS[k]?.how ?? ""}`);
  return [
    `# ${chart.title}`,
    "",
    FICTIONAL,
    "",
    table(head, rows),
    "",
    "## How to measure",
    "",
    ...how,
    "",
    "Between two sizes? Check the product's fit guide: a relaxed cut usually suits the smaller size, a slim or regular cut the larger.",
    "",
  ].join("\n");
}

function fitDoc(catalog: Catalog, item: CatalogItem): string {
  const fit = item.fit;
  if (!fit) return "";
  const chart = catalog.store.size_charts?.find((c) => c.id === fit.size_chart);
  const sizes = item.variants.map((v) => `${v.title} (${v.sku}): ${v.stock > 0 ? "in stock" : "out of stock"}`);
  const adjust = FIT_ADJUSTMENTS[item.id];
  const key = chart ? Object.keys(chart.rows[0]?.measurements ?? {})[0] : undefined;
  return [
    `# Fit guide: ${item.title}`,
    "",
    FICTIONAL,
    "",
    `- **Cut:** ${fit.fit}`,
    `- **Fit note:** ${fit.note}`,
    `- **Size chart:** ${chart ? `${chart.title} (northfield://guides/size-charts/${chart.id})` : fit.size_chart}`,
    ...(adjust
      ? [
          `- **Size advice:** take your usual UK size plus ${adjust.uk_size_offset}, then round up to the next size on the chart.`,
        ]
      : []),
    ...(key ? [`- **Measure:** ${MEASUREMENTS[key]?.how ?? key}`] : []),
    "",
    "## Sizes",
    "",
    ...sizes.map((s) => `- ${s}`),
    "",
    "Stock changes. The recommend_size and check_availability tools give the current answer.",
    "",
  ].join("\n");
}

function kitListDoc(list: KitList): string {
  const rows = list.entries.map((e) => [
    e.role,
    e.need,
    e.per === "person" ? "each person" : "one per group",
    e.advice,
  ]);
  return [
    `# Kit list: ${list.title}`,
    "",
    FICTIONAL,
    "",
    list.summary,
    "",
    table(["kit_role", "Need", "How many", "Northfield's advice"], rows),
    "",
    "Search for each role with search_products and `filters.kit_role`. Skip roles the shopper already covers.",
    "",
    "## Also take (Northfield doesn't sell these)",
    "",
    ...list.not_sold_here.map((x) => `- ${x}`),
    "",
  ].join("\n");
}

function returnsDoc(catalog: Catalog): string {
  const policies = [...new Set(catalog.items.map((i) => i.returns_policy))];
  return [
    "# Returns",
    "",
    FICTIONAL,
    "",
    ...(policies.length === 1
      ? [`Every item: ${policies[0]}`]
      : catalog.items.map((i) => `- **${i.title}**: ${i.returns_policy}`)),
    "",
  ].join("\n");
}

const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function deliveryDoc(catalog: Catalog): string {
  const d = catalog.store.dispatch;
  const services = new Map<string, { prices: Set<string>; min: number; max: number; items: number }>();
  for (const item of catalog.items) {
    for (const s of item.shipping) {
      const k = `${s.country}|${s.service}`;
      const e = services.get(k) ?? { prices: new Set(), min: s.min_days, max: s.max_days, items: 0 };
      e.prices.add(`${s.price.amount} ${s.price.currency}`);
      e.min = Math.min(e.min, s.min_days);
      e.max = Math.max(e.max, s.max_days);
      e.items += 1;
      services.set(k, e);
    }
  }
  const rows = [...services].map(([k, e]) => {
    const [country = "", service = ""] = k.split("|");
    const days = e.min === e.max ? `${e.min}` : `${e.min}-${e.max}`;
    return [country, service, [...e.prices].join(" or "), days, `${e.items} of ${catalog.items.length}`];
  });
  const dispatch = d
    ? [
        "## When orders leave",
        "",
        `Orders placed before ${d.cutoff_local} UK time (${d.timezone}) on a dispatch day leave that day. Later orders leave on the next dispatch day.`,
        `Dispatch days: ${d.dispatch_weekdays.map((n) => DAY_NAMES[n]).join(", ")}, except bank holidays.`,
        "",
        ...(d.note ? [d.note, ""] : []),
        `Bank holidays applied: ${d.holidays.map((h) => `${h.date} (${h.name})`).join(", ")}.`,
        ...(d.holidays_source ? [`Source: ${d.holidays_source}.`] : []),
        "",
      ]
    : [];
  return [
    "# Delivery",
    "",
    FICTIONAL,
    "",
    ...dispatch,
    "## Services",
    "",
    "Days are business days after dispatch. Some items don't ship to every country; get_shipping_options gives the options and dates for one item.",
    "",
    table(["Country", "Service", "Price", "Days", "Items it covers"], rows),
    "",
  ].join("\n");
}

/** Every guide this catalogue serves, in listing order. */
export function guideDocs(catalog: Catalog): Doc[] {
  const docs: Doc[] = [
    {
      uri: "northfield://policies/returns",
      name: "returns-policy",
      title: "Returns policy",
      description: "Northfield's returns policy.",
      mimeType: MARKDOWN,
      render: () => returnsDoc(catalog),
    },
    {
      uri: "northfield://policies/delivery",
      name: "delivery-policy",
      title: "Delivery policy",
      description: "Dispatch cut-off, dispatch days, bank holidays, and delivery services by country.",
      mimeType: MARKDOWN,
      render: () => deliveryDoc(catalog),
    },
  ];
  for (const chart of catalog.store.size_charts ?? []) {
    docs.push({
      uri: `northfield://guides/size-charts/${chart.id}`,
      name: `size-chart-${chart.id}`,
      title: `Size chart: ${chart.title}`,
      description: `Northfield's size chart for ${chart.title.toLowerCase()}.`,
      mimeType: MARKDOWN,
      render: () => sizeChartDoc(chart),
    });
  }
  for (const item of catalog.items) {
    if (!item.fit) continue;
    docs.push({
      uri: `northfield://guides/fit/${item.id}`,
      name: `fit-${item.id}`,
      title: `Fit guide: ${item.title}`,
      description: `How the ${item.title} fits, and how to measure for it.`,
      mimeType: MARKDOWN,
      render: () => fitDoc(catalog, item),
    });
  }
  for (const list of KIT_LISTS) {
    docs.push({
      uri: `northfield://guides/kit-lists/${list.id}`,
      name: `kit-list-${list.id}`,
      title: `Kit list: ${list.title}`,
      description: `Northfield's kit list for a ${list.title.toLowerCase()}, by kit_role.`,
      mimeType: MARKDOWN,
      render: () => kitListDoc(list),
    });
  }
  return docs;
}
