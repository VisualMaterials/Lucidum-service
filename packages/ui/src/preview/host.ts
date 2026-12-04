/// <reference lib="dom" />
// Local preview host. It plays the part Claude or ChatGPT play in production:
// it loads each ui:// resource in a sandboxed iframe, talks to it through the
// official AppBridge, sends a mock tool result built from the fixture, and
// answers check_availability calls from the same fixture.
import type { Catalog, Currency } from "@agent-ready/contracts";
import { PostMessageTransport } from "@modelcontextprotocol/ext-apps";
import { AppBridge } from "@modelcontextprotocol/ext-apps/app-bridge";
import fixture from "../../../../fixtures/northfield/catalog.json";
import { createMockServer, mockGetProduct, mockSearch, toToolResult } from "../mock/northfield";

const catalog = fixture as Catalog;
const server = createMockServer(catalog);
const params = new URLSearchParams(location.search);
const theme = params.get("theme") === "dark" ? "dark" : "light";
const productId = params.get("product") ?? "nf-001";
const currency = (params.get("currency") ?? "GBP") as Currency;
const limit = Number(params.get("limit") ?? "6");
const locale = params.get("locale") ?? "en-GB";
const view = params.get("view"); // "list" | "card" | "basket" | null (all)
/** Comma-separated ids: the host calls the list view's show_compare app tool once it is ready. */
const compareIds = params.get("compare")?.split(",").filter(Boolean);
/** Basket scenario: "kit" (default), "warnings", "empty" or "expired". */
const basketScenario = params.get("basket") ?? "kit";
/** "basic" drops the phase 2 host capabilities (message, context updates, full screen) to check fallbacks. */
const basicHost = params.get("host") === "basic";
if (params.get("layout") === "single") document.body.classList.add("single");

document.documentElement.dataset.theme = theme;
const log = document.getElementById("bridge-log");

function record(message: string): void {
  if (!log) return;
  const li = document.createElement("li");
  li.textContent = message;
  log.append(li);
}

async function mountResource(
  slot: HTMLElement,
  src: string,
  title: string,
  toolName: string,
  toolArgs: Record<string, unknown>,
  output: object,
  onReady?: (bridge: AppBridge) => void,
): Promise<void> {
  const iframe = document.createElement("iframe");
  iframe.title = title;
  // Same isolation real hosts use: scripts allowed, no same-origin access.
  iframe.setAttribute("sandbox", "allow-scripts");
  iframe.src = src;
  slot.append(iframe);

  let displayMode: "inline" | "fullscreen" = "inline";
  const bridge = new AppBridge(
    null,
    { name: "agent-ready-preview-host", version: "0.1.0" },
    basicHost
      ? { openLinks: {}, serverTools: {}, logging: {} }
      : { openLinks: {}, serverTools: {}, logging: {}, message: { text: {} }, updateModelContext: { text: {} } },
    {
      hostContext: {
        theme,
        locale,
        platform: "web",
        displayMode,
        availableDisplayModes: basicHost ? ["inline"] : ["inline", "fullscreen"],
      },
    },
  );
  bridge.onsizechange = ({ height }) => {
    if (height !== undefined) iframe.style.height = `${Math.ceil(height)}px`;
  };
  bridge.onopenlink = async ({ url }) => {
    record(`openLink → ${url}`);
    return {};
  };
  bridge.oncalltool = async ({ name, arguments: args }) => {
    record(`tools/call → ${name} ${JSON.stringify(args)}`);
    return toToolResult(server.call(name, (args ?? {}) as Record<string, unknown>));
  };
  bridge.onmessage = async ({ content }) => {
    const text = content.map((c) => ("text" in c ? c.text : `[${c.type}]`)).join(" ");
    record(`ui/message → ${text}`);
    return {};
  };
  bridge.onupdatemodelcontext = async ({ content }) => {
    const text = (content ?? []).map((c) => ("text" in c ? c.text : `[${c.type}]`)).join(" ");
    record(`ui/update-model-context → ${text}`);
    return {};
  };
  bridge.onrequestdisplaymode = async ({ mode }) => {
    if (mode === "inline" || mode === "fullscreen") displayMode = mode;
    slot.classList.toggle("fullscreen", displayMode === "fullscreen");
    record(`ui/request-display-mode → ${mode} (now ${displayMode})`);
    bridge.setHostContext({ displayMode });
    return { mode: displayMode };
  };
  bridge.oninitialized = () => {
    record(`${toolName}: view initialised`);
    void bridge.sendToolInput({ arguments: toolArgs });
    void bridge.sendToolResult(toToolResult(output));
    slot.dataset.ready = "true";
    onReady?.(bridge);
  };

  const target = iframe.contentWindow;
  if (!target) throw new Error("iframe has no contentWindow");
  await bridge.connect(new PostMessageTransport(target, target));
}

/** The demo kit from the phase 2 README, trimmed: a tent, two down bags and gas. */
function seedBasket(): object {
  const b = server.baskets;
  switch (basketScenario) {
    case "expired":
      return b.get({ basket_id: b.create({ ship_to_country: "GB" }, { expired: true }).basket.basket_id });
    case "empty":
      return b.create({ ship_to_country: "GB" });
    case "warnings": {
      const tomorrow = new Date(Date.now() + 24 * 60 * 60_000).toISOString().slice(0, 10);
      return b.seed({
        ship_to_country: "GB",
        arrive_by: tomorrow,
        lines: [
          { sku: "NF-010-STD", quantity: 3 },
          { sku: "NF-020-STD", quantity: 1 },
          { sku: "NF-017-STD", quantity: 2 },
        ],
      });
    }
    default:
      return b.seed({
        ship_to_country: "GB",
        lines: [
          { sku: "NF-010-STD", quantity: 1 },
          { sku: "NF-012-REG", quantity: 2 },
          { sku: "NF-017-STD", quantity: 2 },
        ],
      });
  }
}

const listSlot = document.getElementById("list-slot");
const cardSlot = document.getElementById("card-slot");
const basketSlot = document.getElementById("basket-slot");
if (listSlot && (view === null || view === "list")) {
  void mountResource(
    listSlot,
    "../product-list.html",
    "Product results (ui://catalog/product-list)",
    "search_products",
    { query: "hiking", filters: { currency }, limit },
    mockSearch(catalog, { currency, limit }),
    (bridge) => {
      if (!compareIds) return;
      // Give the view a moment to render the result, then act as the assistant calling the app tool.
      setTimeout(() => {
        record(`app tool → show_compare ${JSON.stringify({ ids: compareIds })}`);
        void bridge.callTool({ name: "show_compare", arguments: { ids: compareIds } });
      }, 100);
    },
  );
}
if (cardSlot && (view === null || view === "card")) {
  void mountResource(
    cardSlot,
    "../product-card.html",
    "Product details (ui://catalog/product-card)",
    "get_product",
    { id: productId },
    mockGetProduct(catalog, productId),
  );
}
if (basketSlot && (view === null || view === "basket")) {
  const seeded = seedBasket();
  void mountResource(
    basketSlot,
    "../basket.html",
    "Basket (ui://catalog/basket)",
    "get_basket",
    { basket_id: "basket" in seeded ? (seeded as { basket: { basket_id: string } }).basket.basket_id : "expired" },
    seeded,
  );
}
