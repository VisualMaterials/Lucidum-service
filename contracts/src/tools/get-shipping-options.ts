import { Type } from "@sinclair/typebox";
import { CountryCode, ProductId, ShippingOption } from "../common";
import { READ_ONLY, defineTool } from "../define";

export const getShippingOptions = defineTool({
  name: "get_shipping_options",
  title: "Get shipping options",
  description:
    "List delivery options, prices and delivery-time ranges for a product to a destination " +
    "country. Use when the user asks about delivery cost, speed or whether the store ships to " +
    "them. An empty list means the product does not ship to that country.",
  inputSchema: Type.Object(
    { id: ProductId, country: CountryCode },
    { additionalProperties: false },
  ),
  outputSchema: Type.Object(
    {
      id: ProductId,
      country: CountryCode,
      options: Type.Array(ShippingOption),
    },
    { additionalProperties: false },
  ),
  annotations: READ_ONLY,
  examples: [
    { id: "nf-tents-001", country: "GB" },
    { id: "nf-footwear-002", country: "US" },
  ],
});
