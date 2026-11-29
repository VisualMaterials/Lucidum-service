import { Type } from "@sinclair/typebox";
import { Availability, Currency, ProductSummary } from "../common";
import { READ_ONLY, defineTool } from "../define";

export const searchProducts = defineTool({
  name: "search_products",
  title: "Search products",
  description:
    "Search the store's catalogue by free-text query and optional filters (category, price " +
    "range, availability, variant attributes). Returns compact product summaries with price " +
    "ranges. Use this first to find candidate products; then call get_product for full " +
    "details, variants and policies. Prices are integer minor units (1999 = 19.99).",
  inputSchema: Type.Object(
    {
      query: Type.Optional(
        Type.String({
          maxLength: 200,
          description: "Free-text query, e.g. 'waterproof 2 person tent'.",
        }),
      ),
      category: Type.Optional(
        Type.String({ description: "Exact category name from list_categories." }),
      ),
      min_price: Type.Optional(
        Type.Integer({ minimum: 0, description: "Minor units, inclusive." }),
      ),
      max_price: Type.Optional(
        Type.Integer({ minimum: 0, description: "Minor units, inclusive." }),
      ),
      currency: Type.Optional(Currency),
      availability: Type.Optional(Availability),
      attributes: Type.Optional(
        Type.Record(Type.String(), Type.String(), {
          description: "Variant attribute filters, e.g. { size: 'M', colour: 'Moss' }.",
        }),
      ),
      limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 50, default: 10 })),
      cursor: Type.Optional(Type.String({ description: "Opaque cursor from a previous call." })),
    },
    { additionalProperties: false },
  ),
  outputSchema: Type.Object(
    {
      items: Type.Array(ProductSummary),
      total: Type.Integer({ minimum: 0, description: "Total matches across all pages." }),
      next_cursor: Type.Optional(Type.String()),
    },
    { additionalProperties: false },
  ),
  annotations: READ_ONLY,
  examples: [
    { query: "rain jacket", limit: 5 },
    { category: "Footwear", attributes: { size: "UK 9" }, availability: "in_stock" },
    { query: "stove", max_price: 5000, currency: "GBP" },
  ],
});
