import type { ToolInput, ToolOutput } from "./define";
import { checkAvailability } from "./tools/check-availability";
import { getProduct } from "./tools/get-product";
import { getReturnPolicy } from "./tools/get-return-policy";
import { getShippingOptions } from "./tools/get-shipping-options";
import { listCategories } from "./tools/list-categories";
import { searchProducts } from "./tools/search-products";

/** Every connector tool, in the order they appear in `tools/list`. */
export const toolContracts = {
  search_products: searchProducts,
  get_product: getProduct,
  check_availability: checkAvailability,
  get_shipping_options: getShippingOptions,
  get_return_policy: getReturnPolicy,
  list_categories: listCategories,
} as const;

export type ToolContracts = typeof toolContracts;
export type ToolName = keyof ToolContracts;
export const toolNames = Object.keys(toolContracts) as ToolName[];

/** Per-request context handed to handlers by the server (spec 02 may extend). */
export interface ToolContext {
  signal?: AbortSignal;
}

/** The implementation surface spec 02 must provide: one async handler per tool. */
export type ToolHandlers = {
  [K in ToolName]: (
    input: ToolInput<ToolContracts[K]>,
    ctx: ToolContext,
  ) => Promise<ToolOutput<ToolContracts[K]>>;
};
