import { Type } from "@sinclair/typebox";
import { READ_ONLY, defineTool } from "../define";

export const listCategories = defineTool({
  name: "list_categories",
  title: "List categories",
  description:
    "List the store's product categories with item counts. Use to browse, or to get an exact " +
    "category name before filtering search_products by category.",
  inputSchema: Type.Object({}, { additionalProperties: false }),
  outputSchema: Type.Object(
    {
      categories: Type.Array(
        Type.Object(
          { name: Type.String(), item_count: Type.Integer({ minimum: 0 }) },
          { additionalProperties: false },
        ),
      ),
    },
    { additionalProperties: false },
  ),
  annotations: READ_ONLY,
  examples: [{}],
});
