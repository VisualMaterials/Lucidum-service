/// <reference lib="dom" />
import type {
  Country,
  Currency,
  GetProductOutput,
  GetShippingOptionsOutput,
  SearchProductsInput,
  SearchProductsOutput,
} from "@agent-ready/contracts";
import { parseToolError } from "@agent-ready/contracts/browser";
import { z } from "zod";
import { defaultVariant, regionFromLocale } from "../lib/view-model";
import { renderStatus, renderToolError } from "../views/common";
import { COMPARE_MAX, COMPARE_MIN, type CompareItem, compareMessage, renderCompare } from "../views/compare";
import { renderCompareBar, renderProductList } from "../views/product-list";
import { applyHostContext, callTool, createApp, getRoot, mount, refocus, routeLinksThroughHost } from "./shared";

const root = getRoot();
const app = createApp("catalog-product-list");

let output: SearchProductsOutput | undefined;
let input: SearchProductsInput | undefined;
let selected: string[] = [];
let compareItems: CompareItem[] = [];
let wentFullscreen = false;
/** Bumped on each new compare so late get_product answers for an old one are dropped. */
let compareRun = 0;

const canCallTools = (): boolean => Boolean(app.getHostCapabilities()?.serverTools);
const canMessage = (): boolean => Boolean(app.getHostCapabilities()?.message);

function country(): Country | undefined {
  return input?.filters?.ship_to_country ?? regionFromLocale(app.getHostContext()?.locale);
}

function currency(): Currency {
  return output?.results[0]?.price_from.currency ?? input?.filters?.currency ?? "GBP";
}

function showList(focusId?: string): void {
  if (!output) return;
  mount(root, renderProductList(output, { canCompare: canCallTools(), selected }).value);
  refocus(focusId);
}

function updateCompareBar(): void {
  const bar = document.getElementById("compare-bar");
  if (bar) bar.innerHTML = renderCompareBar(selected).value;
  for (const box of root.querySelectorAll<HTMLInputElement>('input[name="compare"]')) {
    box.disabled = !box.checked && selected.length >= COMPARE_MAX;
  }
}

function renderCompareNow(): void {
  mount(
    root,
    renderCompare(compareItems, {
      country: country(),
      currency: currency(),
      canMessage: canMessage(),
      canGoBack: Boolean(output),
    }).value,
  );
}

/** Full screen where the host offers it; otherwise the table stays inline (it scrolls sideways if narrow). */
async function requestMode(mode: "fullscreen" | "inline"): Promise<void> {
  const available = app.getHostContext()?.availableDisplayModes ?? [];
  if (!available.includes(mode)) return;
  try {
    const result = await app.requestDisplayMode({ mode });
    wentFullscreen = result.mode === "fullscreen";
  } catch {
    // Host refused; inline is fine.
  }
}

/** Open the compare table for 2 or 3 product ids, fetching each with get_product through the host. */
async function openCompare(ids: readonly string[], fromUser = true): Promise<void> {
  const run = ++compareRun;
  compareItems = ids.map((id) => {
    const summary = output?.results.find((r) => r.id === id);
    return summary ? { id, summary } : { id };
  });
  renderCompareNow();
  // Hosts block focus moves the shopper didn't cause, so only move it after a click.
  if (fromUser) refocus("compare-heading");
  void requestMode("fullscreen");
  await Promise.all(
    compareItems.map(async (item, index) => {
      const result = await callTool(app, "get_product", { id: item.id });
      if (run !== compareRun) return;
      const product = result.isError ? undefined : (result.structuredContent as unknown as GetProductOutput).product;
      if (!product) {
        compareItems[index] = {
          ...item,
          error: parseToolError(result)?.error.message ?? "Couldn't load this product.",
        };
        return;
      }
      compareItems[index] = { ...item, product };
      // Arrival dates come from get_shipping_options (spec 02); without them the table shows day ranges.
      const shipTo = country();
      if (!shipTo || !product.shipping.some((s) => s.country === shipTo)) return;
      const shipping = await callTool(app, "get_shipping_options", {
        sku: defaultVariant(product).sku,
        ship_to_country: shipTo,
      });
      if (run !== compareRun || shipping.isError) return;
      const options = (shipping.structuredContent as unknown as GetShippingOptionsOutput).options;
      compareItems[index] = { ...item, product, shipping: options };
    }),
  );
  if (run !== compareRun) return;
  const focused = document.activeElement?.id;
  renderCompareNow();
  if (fromUser) refocus(focused, "compare-heading");
}

async function backToResults(): Promise<void> {
  compareRun++;
  if (wentFullscreen) await requestMode("inline");
  showList("open-compare");
}

async function askAboutThese(): Promise<void> {
  const status = document.getElementById("compare-status");
  const text = compareMessage(compareItems, input?.query);
  try {
    const result = await app.sendMessage({ role: "user", content: [{ type: "text", text }] });
    if (status)
      status.textContent = result.isError ? "The assistant couldn't take the message." : "Sent to the conversation.";
  } catch {
    if (status) status.textContent = "The assistant couldn't take the message.";
  }
}

root.addEventListener("change", (event) => {
  const box = event.target as HTMLInputElement;
  if (box.name !== "compare") return;
  selected = box.checked ? [...selected, box.value].slice(0, COMPARE_MAX) : selected.filter((id) => id !== box.value);
  updateCompareBar();
});

root.addEventListener("click", (event) => {
  const button = (event.target as Element | null)?.closest("button");
  if (!button) return;
  if (button.id === "open-compare" && selected.length >= COMPARE_MIN) void openCompare(selected);
  else if (button.id === "back-to-results") void backToResults();
  else if (button.id === "ask-about") void askAboutThese();
});

// App tool: lets the assistant open the compare table itself on hosts that
// call view tools (Claude, where available). Nothing depends on it.
app.registerTool(
  "show_compare",
  {
    title: "Show compare table",
    description: "Open a side-by-side compare table for 2 or 3 Northfield product ids in this results view.",
    inputSchema: z.object({ ids: z.array(z.string().min(1).max(64)).min(COMPARE_MIN).max(COMPARE_MAX) }),
    annotations: { readOnlyHint: true },
  },
  async ({ ids }) => {
    const unique = [...new Set(ids)];
    if (unique.length < COMPARE_MIN) {
      return { isError: true, content: [{ type: "text", text: "Give 2 or 3 different product ids." }] };
    }
    selected = unique.filter((id) => output?.results.some((r) => r.id === id));
    void openCompare(unique, false);
    return { content: [{ type: "text", text: `Showing a compare table for ${unique.join(", ")}.` }] };
  },
);

app.ontoolinput = (params) => {
  input = params.arguments as unknown as SearchProductsInput;
};
app.ontoolresult = (result) => {
  if (result.isError) {
    mount(root, renderToolError(parseToolError(result)).value);
    return;
  }
  output = result.structuredContent as unknown as SearchProductsOutput;
  selected = [];
  showList();
};
app.ontoolcancelled = () => mount(root, renderStatus("Search cancelled.").value);
app.onhostcontextchanged = (ctx) => applyHostContext(ctx);

routeLinksThroughHost(app, root);
await app.connect();
applyHostContext(app.getHostContext());
