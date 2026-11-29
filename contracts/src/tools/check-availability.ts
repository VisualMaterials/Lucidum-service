import { Type } from "@sinclair/typebox";
import { Availability, Money, Sku } from "../common";
import { READ_ONLY, defineTool } from "../define";

export const checkAvailability = defineTool({
  name: "check_availability",
  title: "Check stock",
  description:
    "Check live stock and price for one or more variant SKUs, optionally for a quantity. " +
    "Use when the user asks whether a specific size/colour is in stock or can be bought in a " +
    "given quantity. Needs SKUs from get_product, not product ids.",
  inputSchema: Type.Object(
    {
      skus: Type.Array(Sku, { minItems: 1, maxItems: 20, uniqueItems: true }),
      quantity: Type.Optional(Type.Integer({ minimum: 1, maximum: 999, default: 1 })),
    },
    { additionalProperties: false },
  ),
  outputSchema: Type.Object(
    {
      results: Type.Array(
        Type.Object(
          {
            sku: Sku,
            found: Type.Boolean(),
            availability: Type.Optional(Availability),
            inventory_qty: Type.Optional(Type.Integer({ minimum: 0 })),
            can_fulfil: Type.Boolean({
              description: "True if the requested quantity is in stock.",
            }),
            price: Type.Optional(Money),
          },
          { additionalProperties: false },
        ),
      ),
    },
    { additionalProperties: false },
  ),
  annotations: READ_ONLY,
  examples: [{ skus: ["NF-TEN-001-2P"] }, { skus: ["NF-CLO-004-M-MOSS"], quantity: 2 }],
});
