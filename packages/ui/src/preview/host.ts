/// <reference lib="dom" />
// Local preview host. It plays the part Claude or ChatGPT play in production:
// it loads each ui:// resource in a sandboxed iframe, talks to it through the
// official AppBridge, sends a mock tool result built from the fixture, and
// answers check_availability calls from the same fixture.
import type { Catalog, CheckAvailabilityInput, Currency } from "@agent-ready/contracts";
import { PostMessageTransport } from "@modelcontextprotocol/ext-apps";
import { AppBridge } from "@modelcontextprotocol/ext-apps/app-bridge";
import fixture from "../../../../fixtures/northfield/catalog.json";
import { mockCheckAvailability, mockGetProduct, mockSearch } from "../mock/northfield";

const catalog = fixture as Catalog;
const params = new URLSearchParams(location.search);
const theme = params.get("theme") === "dark" ? "dark" : "light";
const productId = params.get("product") ?? "nf-001";
const currency = (params.get("currency") ?? "GBP") as Currency;
const limit = Number(params.get("limit") ?? "6");
const locale = params.get("locale") ?? "en-GB";
const view = params.get("view"); // "list" | "card" | null (both)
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
  structuredContent: unknown,
): Promise<void> {
  const iframe = document.createElement("iframe");
  iframe.title = title;
  // Same isolation real hosts use: scripts allowed, no same-origin access.
  iframe.setAttribute("sandbox", "allow-scripts");
  iframe.src = src;
  slot.append(iframe);

  const bridge = new AppBridge(
    null,
    { name: "agent-ready-preview-host", version: "0.1.0" },
    { openLinks: {}, serverTools: {}, logging: {} },
    { hostContext: { theme, locale, platform: "web", displayMode: "inline" } },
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
    if (name !== "check_availability") {
      return { isError: true, content: [{ type: "text", text: `Preview host has no tool ${name}` }] };
    }
    const out = mockCheckAvailability(catalog, args as unknown as CheckAvailabilityInput);
    const isError = "error" in out;
    return {
      isError,
      content: [{ type: "text", text: JSON.stringify(out) }],
      structuredContent: out as unknown as Record<string, unknown>,
    };
  };
  bridge.oninitialized = () => {
    record(`${toolName}: view initialised`);
    void bridge.sendToolInput({ arguments: toolArgs });
    const isError = typeof structuredContent === "object" && structuredContent !== null && "error" in structuredContent;
    void bridge.sendToolResult({
      isError,
      content: [{ type: "text", text: JSON.stringify(structuredContent) }],
      structuredContent: structuredContent as Record<string, unknown>,
    });
    slot.dataset.ready = "true";
  };

  const target = iframe.contentWindow;
  if (!target) throw new Error("iframe has no contentWindow");
  await bridge.connect(new PostMessageTransport(target, target));
}

const listSlot = document.getElementById("list-slot");
const cardSlot = document.getElementById("card-slot");
if (listSlot && view !== "card") {
  void mountResource(
    listSlot,
    "../product-list.html",
    "Product results (ui://catalog/product-list)",
    "search_products",
    { query: "hiking", filters: { currency }, limit },
    mockSearch(catalog, { currency, limit }),
  );
}
if (cardSlot && view !== "list") {
  void mountResource(
    cardSlot,
    "../product-card.html",
    "Product details (ui://catalog/product-card)",
    "get_product",
    { id: productId },
    mockGetProduct(catalog, productId),
  );
}
