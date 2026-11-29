import { Ajv, type ErrorObject } from "ajv";
import addFormatsModule from "ajv-formats";
import { CatalogFile, CatalogItem } from "./schema";

// ajv-formats ships CJS; normalise default export under ESM interop.
const addFormats =
  (addFormatsModule as unknown as { default?: typeof addFormatsModule }).default ??
  addFormatsModule;

const ajv = new Ajv({ allErrors: true, strict: true });
addFormats(ajv);

const validateFileSchema = ajv.compile<CatalogFile>(CatalogFile);
const validateItemSchema = ajv.compile<CatalogItem>(CatalogItem);

export interface ValidationIssue {
  /** JSON Pointer into the validated document, e.g. `/items/3/variants/0/price`. */
  path: string;
  message: string;
}

const fromAjv = (errors: ErrorObject[] | null | undefined): ValidationIssue[] =>
  (errors ?? []).map((e) => ({
    path: e.instancePath || "/",
    message: `${e.message ?? "invalid"}${e.params && Object.keys(e.params).length ? ` ${JSON.stringify(e.params)}` : ""}`,
  }));

/** Rules JSON Schema cannot express: uniqueness and stock consistency. */
export function semanticIssues(items: CatalogItem[], basePath = "/items"): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const ids = new Set<string>();
  const skus = new Set<string>();
  items.forEach((item, i) => {
    const p = `${basePath}/${i}`;
    if (ids.has(item.id)) issues.push({ path: `${p}/id`, message: `duplicate id "${item.id}"` });
    ids.add(item.id);
    item.variants.forEach((v, j) => {
      const vp = `${p}/variants/${j}`;
      if (skus.has(v.sku)) issues.push({ path: `${vp}/sku`, message: `duplicate sku "${v.sku}"` });
      skus.add(v.sku);
      if (v.availability === "in_stock" && v.inventory_qty === 0) {
        issues.push({ path: vp, message: "in_stock variant has inventory_qty 0" });
      }
      if (v.availability === "out_of_stock" && v.inventory_qty !== 0) {
        issues.push({ path: vp, message: "out_of_stock variant has inventory_qty > 0" });
      }
    });
    item.shipping.forEach((s, k) => {
      if (s.min_days > s.max_days) {
        issues.push({ path: `${p}/shipping/${k}`, message: "min_days is greater than max_days" });
      }
    });
  });
  return issues;
}

/** Validate a parsed catalogue file. Returns an empty array when valid. */
export function validateCatalogFile(data: unknown): ValidationIssue[] {
  if (!validateFileSchema(data)) return fromAjv(validateFileSchema.errors);
  return semanticIssues(data.items);
}

/** Validate a single item against the `CatalogItem` schema. */
export function validateCatalogItem(data: unknown): ValidationIssue[] {
  return validateItemSchema(data) ? [] : fromAjv(validateItemSchema.errors);
}

export class CatalogValidationError extends Error {
  constructor(
    readonly source: string,
    readonly issues: ValidationIssue[],
  ) {
    const shown = issues.slice(0, 10).map((i) => `  ${i.path}: ${i.message}`);
    const more = issues.length > 10 ? [`  …and ${issues.length - 10} more`] : [];
    super(
      [`Invalid catalogue ${source} (${issues.length} issue(s)):`, ...shown, ...more].join("\n"),
    );
    this.name = "CatalogValidationError";
  }
}
