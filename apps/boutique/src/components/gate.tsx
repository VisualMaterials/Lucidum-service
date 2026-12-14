"use client";
import { useEffect } from "react";
import { BASE } from "@/lib/paths";

/**
 * Store surfaces that show a capability carry data-gate-cap="<capability id>". On load this reads the site's
 * /capabilities.json (live console switches) and hides the ones that are off. If the file can't be read
 * (e.g. `next dev` on its own), everything stays visible.
 */
export function Gate() {
  useEffect(() => {
    fetch(`${BASE}/capabilities.json`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((caps: { on?: string[] } | null) => {
        if (!caps?.on) return;
        const on = new Set(caps.on);
        for (const el of document.querySelectorAll<HTMLElement>("[data-gate-cap]")) {
          el.dataset.gate = on.has(el.dataset.gateCap ?? "") ? "on" : "off";
        }
      })
      .catch(() => undefined);
  }, []);
  return null;
}
