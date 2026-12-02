"use client";
import { useState } from "react";

export function CopyUrl({ url }: { url: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <div className="flex flex-wrap items-stretch gap-0 max-w-xl">
      <code className="narrow flex-1 min-w-0 bg-card border border-ink border-r-0 px-4 py-3 text-[17px] break-all">
        {url}
      </code>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setState("copied");
          } catch {
            setState("failed");
          }
          window.setTimeout(() => setState("idle"), 2400);
        }}
        className="bg-ink text-paper px-5 font-semibold min-h-11"
      >
        {state === "copied" ? "Copied" : "Copy"}
      </button>
      <p className="w-full narrow text-xs text-ink-2 mt-2" aria-live="polite">
        {state === "failed" ? "Couldn't copy. Select the address and copy it yourself." : ""}
      </p>
    </div>
  );
}
