// The account page's data (spec storefront-finish §5.4, §6.9), read at build through the server's own
// AccountTools: the same code that answers get_my_orders and get_my_sizes for a signed-in assistant, over
// the same fictional demo accounts. Names are shown (the sign-in page shows them too); emails never are.

import { loadDemoAccounts } from "@agent-ready/catalog-core";
import type { GetMyOrdersOutput, GetMySizesOutput } from "@agent-ready/contracts";
import { AccountTools, returnsWindowDays } from "@agent-ready/server";
import { catalog, getItem } from "./catalog";
import { variantLabel } from "./format";

export interface ExchangeOption {
  sku: string;
  label: string;
  inStock: boolean;
  /** Smaller sizes are negative, larger positive: steps from the size the shopper has (variants run smallest first). */
  step: number;
}

export interface AccountView {
  id: string;
  name: string;
  orders: GetMyOrdersOutput["orders"];
  sizes: (GetMySizesOutput["saved_sizes"][number] & { chart: string })[];
  /** Per order line ("order_id sku"): the sizes it could be swapped for, and the last day to ask. */
  exchange: Record<string, { options: ExchangeOption[]; lastDay: string | null; days: number }>;
}

const addDays = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const own = (item: { variants: { sku: string }[] }, sku: string) => item.variants.findIndex((v) => v.sku === sku);

export function accountViews(): AccountView[] {
  const accounts = loadDemoAccounts();
  const tools = new AccountTools(accounts, catalog);
  const chartTitle = (id: string) => catalog.store.size_charts?.find((c) => c.id === id)?.title ?? id;
  return accounts.accounts.map((a) => {
    const { orders } = tools.getMyOrders(a.id, {});
    const { saved_sizes } = tools.getMySizes(a.id);
    const exchange: AccountView["exchange"] = {};
    for (const o of orders)
      for (const l of o.lines) {
        const item = getItem(l.product_id);
        if (!item) continue;
        const days = returnsWindowDays(item);
        exchange[`${o.order_id} ${l.sku}`] = {
          days,
          lastDay: o.delivered_on ? addDays(o.delivered_on, days) : null,
          options: item.variants
            .map((v, i) => ({ sku: v.sku, label: variantLabel(v), inStock: v.stock > 0, step: i - own(item, l.sku) }))
            .filter((v) => v.sku !== l.sku),
        };
      }
    return {
      id: a.id,
      name: a.display_name,
      orders,
      sizes: saved_sizes.map((s) => ({ ...s, chart: chartTitle(s.size_chart) })),
      exchange,
    };
  });
}
