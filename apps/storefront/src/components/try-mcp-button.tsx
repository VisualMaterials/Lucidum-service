"use client";
// Opens the "Try the MCP" panel from anywhere: the panel listens for this event (see try-mcp.tsx).
import type { ReactNode } from "react";
import { SignalMark } from "./icons";

export type DemoId = "jacket" | "size" | "ship" | "boot";
export const openTryMcp = (demo: DemoId = "jacket") =>
  window.dispatchEvent(new CustomEvent<DemoId>("try-mcp:open", { detail: demo }));

export function TryMcpButton({
  demo = "jacket",
  className = "try-btn",
  children = "Try the MCP",
}: {
  demo?: DemoId;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <button type="button" className={className} onClick={() => openTryMcp(demo)} aria-haspopup="dialog">
      <SignalMark />
      <span>{children}</span>
    </button>
  );
}
