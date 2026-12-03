"use client";
// Opens the "Try the MCP" panel from anywhere: the panel listens for this event (see try-mcp.tsx).
import type { ReactNode } from "react";
import { SignalMark } from "./icons";

export type DemoId = "jacket" | "size" | "ship" | "boot";
export interface TryMcpOpen {
  demo: DemoId;
  /** A first message about something specific (a product page), instead of the demo's question. */
  ask?: string;
}
export const openTryMcp = (demo: DemoId = "jacket", ask?: string) =>
  window.dispatchEvent(new CustomEvent<TryMcpOpen>("try-mcp:open", { detail: { demo, ask } }));

export function TryMcpButton({
  demo = "jacket",
  ask,
  className = "try-btn",
  children = "Try the MCP",
}: {
  demo?: DemoId;
  ask?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <button type="button" className={className} onClick={() => openTryMcp(demo, ask)} aria-haspopup="dialog">
      <SignalMark />
      <span>{children}</span>
    </button>
  );
}
