/// <reference lib="dom" />
// Browser-side glue shared by both resources: connect to the host through the
// MCP Apps bridge, follow the host theme, route links through the host and
// replace broken product images with a placeholder.
import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
  type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps";
import { placeholder } from "../views/common";

export function createApp(name: string): App {
  return new App({ name, version: "0.1.0" }, {}, { autoResize: true });
}

export function applyHostContext(ctx: McpUiHostContext | undefined): void {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
}

/** Send "View on store" clicks to the host (sandboxed iframes may not open windows themselves). */
export function routeLinksThroughHost(app: App, root: HTMLElement): void {
  root.addEventListener("click", (event) => {
    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>("a[data-open-link]");
    if (!link) return;
    event.preventDefault();
    void app.openLink({ url: link.href }).catch(() => {
      // Host refused or lacks openLinks: fall back to a normal navigation attempt.
      window.open(link.href, "_blank", "noopener,noreferrer");
    });
  });
}

function swapForPlaceholder(img: HTMLImageElement): void {
  const alt = img.dataset.fallbackAlt ?? img.alt;
  const tpl = document.createElement("template");
  tpl.innerHTML = placeholder(alt, img.className).value;
  const replacement = tpl.content.firstElementChild;
  if (replacement) img.replaceWith(replacement);
}

/**
 * Fixture image URLs point at a domain that never resolves, and hosts may
 * block image origins by CSP. Either way the shopper sees a neutral
 * placeholder with the same accessible name instead of a broken image.
 */
export function installImageFallbacks(root: HTMLElement): void {
  for (const img of root.querySelectorAll<HTMLImageElement>("img[data-fallback-alt]")) {
    if (img.complete && img.naturalWidth === 0 && img.currentSrc) {
      swapForPlaceholder(img);
    } else {
      img.addEventListener("error", () => swapForPlaceholder(img), { once: true });
    }
  }
}

export function mount(root: HTMLElement, markup: string): void {
  root.innerHTML = markup;
  root.removeAttribute("aria-busy");
  installImageFallbacks(root);
}

export function getRoot(): HTMLElement {
  const root = document.getElementById("app");
  if (!root) throw new Error("#app missing");
  return root;
}

/** A tool result as the views read it. */
export interface ToolResult {
  isError?: boolean | undefined;
  content?: unknown[] | undefined;
  structuredContent?: Record<string, unknown> | undefined;
}

/**
 * Call an MCP server tool through the host. A thrown error (host refused,
 * transport closed) becomes an INTERNAL tool error so views have one path.
 */
export async function callTool(app: App, name: string, args: Record<string, unknown>): Promise<ToolResult> {
  try {
    return (await app.callServerTool({ name, arguments: args })) as ToolResult;
  } catch {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify({ error: { code: "INTERNAL", message: "The request didn't go through. Try again." } }),
        },
      ],
    };
  }
}

/**
 * Tell the assistant what changed in the view (ui/update-model-context), so a
 * later turn can use it, for example the latest basket_id. Skipped quietly if
 * the host doesn't accept context updates.
 */
export async function tellModel(app: App, text: string, structured?: Record<string, unknown>): Promise<void> {
  if (!app.getHostCapabilities()?.updateModelContext) return;
  try {
    await app.updateModelContext({
      content: [{ type: "text", text }],
      ...(structured ? { structuredContent: structured } : {}),
    });
  } catch {
    // Context updates are a courtesy to the model; the view works without them.
  }
}

/** Put focus back on the element with this id after a re-render, if it still exists. */
export function refocus(id: string | undefined, fallback?: string): void {
  const el = (id && document.getElementById(id)) || (fallback && document.getElementById(fallback));
  if (el instanceof HTMLElement) el.focus();
}
