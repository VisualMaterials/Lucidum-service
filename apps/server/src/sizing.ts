import type {
  Catalog,
  CatalogItem,
  Fit,
  RecommendSizeInput,
  RecommendSizeOutput,
  SizeChart,
  SizeChartRow,
  Variant,
} from "@agent-ready/contracts";
import { ToolFailure } from "./errors.ts";

/**
 * Size rules that a fit note states in words and the tool must apply as numbers.
 * Keyed by product id; each entry quotes the note it encodes, and a test checks the
 * fixture's note still says so. Invented for the fictional Northfield catalogue.
 */
export const FIT_ADJUSTMENTS: Record<string, { uk_size_offset: number; note_says: string }> = {
  // Scree Mid: "Runs about half a size small; most people go up one size."
  "nf-005": { uk_size_offset: 0.5, note_says: "half a size small" },
};

/** Measurement names the recommend_size contract accepts, with a plain label and unit. */
export const MEASUREMENTS: Record<string, { label: string; unit: string; how: string }> = {
  chest_cm: {
    label: "chest measurement",
    unit: "cm",
    how: "Measure around the fullest part of your chest, under your arms, with the tape level.",
  },
  foot_length_mm: {
    label: "foot length",
    unit: "mm",
    how: "Stand on a sheet of paper, heel against a wall, and measure from the wall to the tip of your longest toe.",
  },
  height_cm: { label: "height", unit: "cm", how: "Stand straight against a wall without shoes." },
  hand_circumference_cm: {
    label: "hand measurement",
    unit: "cm",
    how: "Measure around your palm, just below the knuckles, not including the thumb.",
  },
  torso_cm: {
    label: "back length",
    unit: "cm",
    how: "Measure from the bony bump at the base of your neck down to the top of your hip bones.",
  },
  uk_shoe_size: { label: "UK shoe size", unit: "", how: "Use the UK size you usually buy in shoes." },
};

type Fitting = NonNullable<Fit["fit"]>;
type Match =
  | { kind: "exact"; row: SizeChartRow }
  | { kind: "between"; row: SizeChartRow; smaller: SizeChartRow; larger: SizeChartRow }
  | { kind: "below" }
  | { kind: "above" };

const fmt = (n: number): string => String(n);
const sizeOf = (v: Variant): string | undefined => v.options.size ?? v.options.length ?? v.options.back_length;

/** "8-10" -> [8, 10]; "7" -> [7, 7]; anything else -> undefined. */
function ukRange(row: SizeChartRow): [number, number] | undefined {
  if (!row.uk_size) return undefined;
  const m = /^(\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?$/.exec(row.uk_size.trim());
  if (!m) return undefined;
  const lo = Number(m[1]);
  return [lo, m[2] === undefined ? lo : Number(m[2])];
}

/** "UK 9", "size 10", "9½", "9.5" -> number. Undefined if it isn't a single number. */
export function parseUkSize(text: string): number | undefined {
  const t = text
    .toLowerCase()
    .replace("½", ".5")
    .replace(/\b(uk|size|womens?|mens?)\b/g, "")
    .trim();
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : undefined;
}

/** Where a value falls on a list of [lo, hi] ranges in chart order. */
function locate(value: number, ranges: { row: SizeChartRow; lo: number; hi: number }[], fit: Fitting): Match {
  const first = ranges[0];
  const last = ranges.at(-1);
  if (!first || !last) return { kind: "below" };
  const hits = ranges.filter((r) => value >= r.lo && value <= r.hi);
  if (hits.length === 1 && hits[0]) return { kind: "exact", row: hits[0].row };
  let smaller: SizeChartRow;
  let larger: SizeChartRow;
  if (hits.length > 1 && hits[0] && hits[1]) {
    // Overlapping rows (e.g. pack back lengths 46-47 cm sit in both).
    smaller = hits[0].row;
    larger = hits[1].row;
  } else {
    if (value < first.lo) return { kind: "below" };
    if (value > last.hi) return { kind: "above" };
    const i = ranges.findIndex((r) => r.lo > value);
    const prev = ranges[i - 1];
    const next = ranges[i];
    if (!prev || !next) return { kind: "above" };
    smaller = prev.row;
    larger = next.row;
  }
  // Between sizes: a relaxed cut takes the smaller one, slim and regular the larger.
  return { kind: "between", row: fit === "relaxed" ? smaller : larger, smaller, larger };
}

function measurementKey(chart: SizeChart): string {
  const key = Object.keys(chart.rows[0]?.measurements ?? {})[0];
  if (!key) throw new Error(`size chart ${chart.id} has no measurement`);
  return key;
}

const rangeText = (row: SizeChartRow, key: string): string => {
  const r = row.measurements[key];
  const unit = MEASUREMENTS[key]?.unit ?? "";
  return r ? `${fmt(r.min)}-${fmt(r.max)}${unit ? ` ${unit}` : ""}` : row.size;
};

/** The one measurement recommend_size asks for when nothing usable was given. */
export function neededMeasurement(catalog: Catalog, productId: string): string | undefined {
  const item = catalog.items.find((i) => i.id === productId);
  const chart = item?.fit && catalog.store.size_charts?.find((c) => c.id === item.fit?.size_chart);
  return chart ? measurementKey(chart) : undefined;
}

/**
 * Deterministic size advice from the store's chart and the item's fit note.
 * Order of evidence: the chart's own measurement, then a UK shoe size, then the
 * shopper's usual UK size. Nothing usable gives `needs: [<chart measurement>]`.
 */
export function recommendSize(catalog: Catalog, input: RecommendSizeInput): RecommendSizeOutput {
  const item = catalog.items.find((i) => i.id === input.product_id);
  if (!item) throw new ToolFailure("NOT_FOUND", `No product with id ${input.product_id}.`, { id: input.product_id });

  const chart = item.fit && catalog.store.size_charts?.find((c) => c.id === item.fit?.size_chart);
  if (!item.fit || !chart) return noChart(item);

  const fit = item.fit;
  const key = measurementKey(chart);
  const label = MEASUREMENTS[key]?.label ?? key;
  const chartName = `Northfield's "${chart.title}" chart`;
  const adjust = FIT_ADJUSTMENTS[item.id];
  const ukRows = chart.rows.flatMap((row) => {
    const r = ukRange(row);
    return r ? [{ row, lo: r[0], hi: r[1] }] : [];
  });
  const measureRows = chart.rows.flatMap((row) => {
    const r = row.measurements[key];
    return r ? [{ row, lo: r.min, hi: r.max }] : [];
  });

  const base = { product_id: item.id, size_chart: chart.id };
  const result = (
    row: SizeChartRow | undefined,
    confidence: RecommendSizeOutput["confidence"],
    reason: string,
  ): RecommendSizeOutput => {
    const variant = row && item.variants.find((v) => sizeOf(v) === row.size);
    const recommended = variant ? { sku: variant.sku, size: row.size, in_stock: variant.stock > 0 } : null;
    const stock = recommended && !recommended.in_stock ? ` ${row?.size} is out of stock right now.` : "";
    return { ...base, recommended, confidence, reason: `${reason}${stock}`, needs: [] };
  };

  const fromUk = (uk: number, said: string): RecommendSizeOutput => {
    const target = uk + (adjust?.uk_size_offset ?? 0);
    const m = locate(target, ukRows, fit.fit);
    const sizes = ukRows.map((r) => r.row.uk_size).join(", ");
    if (m.kind === "below" || m.kind === "above") {
      return result(
        undefined,
        "low",
        `${said} is ${m.kind === "below" ? "smaller" : "larger"} than any size on ${chartName} (UK ${sizes})` +
          (adjust ? `, allowing for the fit note: "${fit.note}"` : "."),
      );
    }
    const mapped = `${chartName} maps ${said} to ${m.row.size}`;
    if (adjust)
      return result(m.row, "medium", `${said} on ${chartName}; the fit note says "${fit.note}" So ${m.row.size}.`);
    if (m.kind === "between") {
      return result(
        m.row,
        "medium",
        `${said} falls between ${m.smaller.size} and ${m.larger.size} on ${chartName}; ${fit.fit} fit ("${fit.note}"), so ${m.row.size}.`,
      );
    }
    return result(m.row, "high", `${mapped}. Fit note: "${fit.note}"`);
  };

  // 1. The chart's own measurement.
  const value = input.measurements?.[key as keyof NonNullable<RecommendSizeInput["measurements"]>];
  if (value !== undefined) {
    const said = `A ${label} of ${fmt(value)}${MEASUREMENTS[key]?.unit ? ` ${MEASUREMENTS[key]?.unit}` : ""}`;
    const m = locate(value, measureRows, fit.fit);
    if (m.kind === "below" || m.kind === "above") {
      const ends = `${rangeText(measureRows[0]?.row as SizeChartRow, key)} to ${rangeText(measureRows.at(-1)?.row as SizeChartRow, key)}`;
      return result(undefined, "low", `${said} is outside ${chartName}, which covers ${ends}.`);
    }
    const uk = m.kind === "exact" ? ukRange(m.row) : undefined;
    if (adjust && uk && uk[0] === uk[1]) return fromUk(uk[0], `${said} (UK ${fmt(uk[0])})`);
    if (m.kind === "between") {
      return result(
        m.row,
        "medium",
        `${said} falls between ${m.smaller.size} and ${m.larger.size} on ${chartName}; ${fit.fit} fit ("${fit.note}"), so ${m.row.size}.`,
      );
    }
    return result(
      m.row,
      "high",
      `${said} is ${m.row.size} on ${chartName} (${rangeText(m.row, key)}). Fit note: "${fit.note}"`,
    );
  }

  // 2. A UK shoe size, on a chart that lists UK sizes.
  const shoe = input.measurements?.uk_shoe_size;
  if (shoe !== undefined && ukRows.length > 0) return fromUk(shoe, `UK ${fmt(shoe)}`);

  // 3. The shopper's usual UK size: a number, or one of the chart's own size labels.
  if (input.usual_uk_size !== undefined) {
    const n = parseUkSize(input.usual_uk_size);
    if (n !== undefined && ukRows.length > 0) return fromUk(n, `UK ${fmt(n)}`);
    const byLabel = chart.rows.find((r) => r.size.toLowerCase() === input.usual_uk_size?.trim().toLowerCase());
    if (byLabel) {
      return result(
        byLabel,
        "medium",
        `You usually wear ${byLabel.size}; on ${chartName} that is ${rangeText(byLabel, key)}, so check against your ${label}. Fit note: "${fit.note}"`,
      );
    }
  }

  // Nothing usable: say what to measure.
  const why =
    input.usual_uk_size !== undefined
      ? `"${input.usual_uk_size}" isn't a size on ${chartName}.`
      : `${chartName} sizes ${item.title} by ${label}.`;
  const alt = ukRows.length > 0 ? " or your usual UK size" : "";
  return {
    ...base,
    recommended: null,
    confidence: "low",
    reason: `${why} Tell me your ${label}${alt} to get a size.`,
    needs: [key],
  };
}

function noChart(item: CatalogItem): RecommendSizeOutput {
  const base = { product_id: item.id, size_chart: null, confidence: "high" as const, needs: [] };
  const only = item.variants.length === 1 ? item.variants[0] : undefined;
  if (only) {
    return {
      ...base,
      recommended: { sku: only.sku, size: "One size", in_stock: only.stock > 0 },
      reason: `${item.title} has no size chart: it comes in one size.`,
    };
  }
  const options = item.variants.map((v) => v.title).join(", ");
  return {
    ...base,
    recommended: null,
    reason: `${item.title} has no size chart: there is no size to choose, only ${options}.`,
  };
}
