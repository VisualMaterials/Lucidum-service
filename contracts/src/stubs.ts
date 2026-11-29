import { NotImplementedError } from "./errors";
import type { ToolHandlers, ToolName } from "./registry";

const notImplemented = (name: ToolName) => async (): Promise<never> => {
  throw new NotImplementedError(name);
};

/**
 * Stub handlers: every tool rejects with NotImplementedError. They exist so the handler
 * type is exercised from day one and so specs 03/04 can wire against the full surface
 * before spec 02 replaces them with real implementations. Adding a tool to the registry
 * without a stub here is a type error.
 */
export const stubHandlers: ToolHandlers = {
  search_products: notImplemented("search_products"),
  get_product: notImplemented("get_product"),
  check_availability: notImplemented("check_availability"),
  get_shipping_options: notImplemented("get_shipping_options"),
  get_return_policy: notImplemented("get_return_policy"),
  list_categories: notImplemented("list_categories"),
};
