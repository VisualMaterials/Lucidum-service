/**
 * Shared catalogue contract (spec 01).
 *
 * Each TypeBox definition below is both a JSON Schema object (usable by Ajv, MCP tool
 * schemas and non-TypeScript consumers via `schema/catalog.schema.json`) and, through
 * `Static<>`, the matching TypeScript type. Edit here only; never hand-edit the JSON file.
 *
 * Money convention: `amount` is an integer in the currency's minor unit (pence, cents),
 * matching ACP and avoiding float rounding. 1999 GBP = £19.99.
 */
import { Type, type Static, type TSchema } from "@sinclair/typebox";

/** A string enum that emits a plain JSON Schema `enum` (friendlier to LLM tool callers). */
export const StringEnum = <const T extends readonly string[]>(values: T, description?: string) =>
  Type.Unsafe<T[number]>({
    type: "string",
    enum: [...values],
    ...(description ? { description } : {}),
  });

export const CURRENCIES = ["GBP", "USD"] as const;
export const Currency = StringEnum(CURRENCIES, "ISO 4217 currency code.");
export type Currency = Static<typeof Currency>;

export const Money = Type.Object(
  {
    amount: Type.Integer({ minimum: 0, description: "Integer amount in minor units." }),
    currency: Currency,
  },
  { title: "Money", additionalProperties: false },
);
export type Money = Static<typeof Money>;

export const AVAILABILITY = ["in_stock", "out_of_stock", "preorder"] as const;
export const Availability = StringEnum(AVAILABILITY);
export type Availability = Static<typeof Availability>;

export const Variant = Type.Object(
  {
    sku: Type.String({ minLength: 1 }),
    attributes: Type.Record(Type.String(), Type.String(), {
      description: "Variant-defining attributes, e.g. { size: 'M', colour: 'Moss' }.",
    }),
    price: Money,
    availability: Availability,
    inventory_qty: Type.Integer({ minimum: 0 }),
  },
  { title: "Variant", additionalProperties: false },
);
export type Variant = Static<typeof Variant>;

export const ShippingOption = Type.Object(
  {
    id: Type.String({ minLength: 1 }),
    label: Type.String({ minLength: 1 }),
    countries: Type.Array(Type.String({ pattern: "^[A-Z]{2}$" }), {
      minItems: 1,
      description: "ISO 3166-1 alpha-2 destination countries.",
    }),
    price: Money,
    min_days: Type.Integer({ minimum: 0 }),
    max_days: Type.Integer({ minimum: 0 }),
  },
  { title: "ShippingOption", additionalProperties: false },
);
export type ShippingOption = Static<typeof ShippingOption>;

export const ReturnPolicy = Type.Object(
  {
    days: Type.Integer({ minimum: 0 }),
    free_returns: Type.Boolean(),
    url: Type.String({ format: "uri" }),
  },
  { title: "ReturnPolicy", additionalProperties: false },
);
export type ReturnPolicy = Static<typeof ReturnPolicy>;

export const CatalogItem = Type.Object(
  {
    id: Type.String({ minLength: 1 }),
    title: Type.String({ minLength: 1 }),
    description: Type.String(),
    brand: Type.String({ minLength: 1 }),
    category: Type.String({ minLength: 1 }),
    url: Type.String({ format: "uri" }),
    images: Type.Array(Type.String({ format: "uri" })),
    variants: Type.Array(Variant, { minItems: 1 }),
    shipping: Type.Array(ShippingOption),
    returns: ReturnPolicy,
    updated_at: Type.String({ format: "date-time" }),
  },
  { title: "CatalogItem", additionalProperties: false },
);
export type CatalogItem = Static<typeof CatalogItem>;

/** On-disk catalogue file: a notice, store metadata and the items. */
export const CatalogFile = Type.Object(
  {
    _notice: Type.String({
      minLength: 1,
      description: "Provenance notice. Demo fixtures must state that the store is fictional.",
    }),
    store: Type.Object(
      {
        name: Type.String({ minLength: 1 }),
        url: Type.String({ format: "uri" }),
        fictional: Type.Boolean(),
      },
      { additionalProperties: false },
    ),
    generator: Type.Optional(
      Type.Object({ name: Type.String(), seed: Type.Integer() }, { additionalProperties: false }),
    ),
    items: Type.Array(CatalogItem),
  },
  { title: "CatalogFile", additionalProperties: false },
);
export type CatalogFile = Static<typeof CatalogFile>;

/** Schemas exported to `schema/catalog.schema.json`, keyed by name. */
export const exportedSchemas: Record<string, TSchema> = {
  Money,
  Variant,
  ShippingOption,
  ReturnPolicy,
  CatalogItem,
  CatalogFile,
};
