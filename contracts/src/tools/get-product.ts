import { CatalogItem } from "@lucidum/catalog-core";
import { Type } from "@sinclair/typebox";
import { ProductId } from "../common";
import { READ_ONLY, defineTool } from "../define";

export const getProduct = defineTool({
  name: "get_product",
  title: "Get product details",
  description:
    "Get the full record for one product by id: description, images, every variant with SKU, " +
    "attributes, price and stock, shipping options and return policy. Use after " +
    "search_products when the user wants details or needs to pick a size, colour or variant.",
  inputSchema: Type.Object({ id: ProductId }, { additionalProperties: false }),
  outputSchema: Type.Object({ item: CatalogItem }, { additionalProperties: false }),
  annotations: READ_ONLY,
  examples: [{ id: "nf-tents-001" }],
});
