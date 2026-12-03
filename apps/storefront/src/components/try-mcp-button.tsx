"use client";
// Opens the "Try the MCP" panel from anywhere: the panel listens for this event (see try-mcp.tsx).
import type { ReactNode } from "react";
import { SignalMark } from "./icons";

export type DemoId = "jacket" | "size" | "ship" | "boot";
export interface TryMcpOpen {
  demo: DemoId;
  /** From a product page: the first message is about this product, in the shopper's market. */
  product?: { title: string; category: string };
}
export const openTryMcp = (demo: DemoId = "jacket", product?: TryMcpOpen["product"]) =>
  window.dispatchEvent(new CustomEvent<TryMcpOpen>("try-mcp:open", { detail: { demo, product } }));

export function TryMcpButton({
  demo = "jacket",
  product,
  className = "try-btn",
  children = "Try the MCP",
}: {
  demo?: DemoId;
  product?: TryMcpOpen["product"];
  className?: string;
  children?: ReactNode;
}) {
  return (
    <button type="button" className={className} onClick={() => openTryMcp(demo, product)} aria-haspopup="dialog">
      <SignalMark />
      <span>{children}</span>
    </button>
  );
}
