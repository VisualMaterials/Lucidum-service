import {
  Availability,
  Currency,
  Money,
  ReturnPolicy,
  ShippingOption,
  Variant,
} from "@lucidum/catalog-core";
import { Type, type Static } from "@sinclair/typebox";

export { Availability, Currency, Money, ReturnPolicy, ShippingOption, Variant };

export const ProductId = Type.String({
  minLength: 1,
  maxLength: 128,
  description: "Catalogue item id as returned by search_products, e.g. 'nf-tents-001'.",
});

export const Sku = Type.String({ minLength: 1, maxLength: 128, description: "Variant SKU." });

export const CountryCode = Type.String({
  pattern: "^[A-Z]{2}$",
  description: "ISO 3166-1 alpha-2 destination country, e.g. 'GB', 'US'.",
});

/** Compact listing row: enough to choose between products without fetching each one. */
export const ProductSummary = Type.Object(
  {
    id: ProductId,
    title: Type.String(),
    brand: Type.String(),
    category: Type.String(),
    url: Type.String({ format: "uri" }),
    image: Type.Optional(Type.String({ format: "uri" })),
    price_from: Money,
    price_to: Money,
    availability: Type.Unsafe<Static<typeof Availability>>({
      ...Availability,
      description: "in_stock if any variant is in stock, else preorder if any, else out_of_stock.",
    }),
    variant_count: Type.Integer({ minimum: 1 }),
  },
  { title: "ProductSummary", additionalProperties: false },
);
export type ProductSummary = Static<typeof ProductSummary>;
