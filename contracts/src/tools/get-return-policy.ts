import { Type } from "@sinclair/typebox";
import { ProductId, ReturnPolicy } from "../common";
import { READ_ONLY, defineTool } from "../define";

export const getReturnPolicy = defineTool({
  name: "get_return_policy",
  title: "Get return policy",
  description:
    "Get the return window, whether returns are free, and the policy page URL for a product. " +
    "Use when the user asks about returns, refunds or exchanges.",
  inputSchema: Type.Object({ id: ProductId }, { additionalProperties: false }),
  outputSchema: Type.Object(
    { id: ProductId, returns: ReturnPolicy },
    { additionalProperties: false },
  ),
  annotations: READ_ONLY,
  examples: [{ id: "nf-cooking-001" }],
});
