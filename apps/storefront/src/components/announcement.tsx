"use client";
// The announcement strip (spec §4.4.1): one line of real delivery fact for the shopper's market, worked out in
// the browser from the catalogue's dispatch rules (the same rules behind the arrival estimate in spec 02),
// and one link. Dismissible for the session (sessionStorage only: no cookies).
import { useEffect, useState } from "react";
import type { DeliveryFacts } from "@/lib/chrome";
import { clock, stripLine } from "@/lib/strip";
import { useMarket } from "./market";
import { openTryMcp } from "./try-mcp-button";

const KEY = "nf:strip-dismissed";

export function AnnouncementStrip({ facts }: { facts: DeliveryFacts }) {
  const country = useMarket();
  const [now, setNow] = useState<number | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (sessionStorage.getItem(KEY) === "1") setHidden(true);
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  if (hidden) return null;
  // Before the clock is read (and in the static HTML) the line states the rule, not a countdown,
  // so the strip never shows a time that was true only when the site was built.
  const gb = facts.markets.find((m) => m.country === "GB");
  const rule =
    facts.dispatch && `Next-day UK delivery when you order by ${clock(facts.dispatch.cutoff_local)} on a working day.`;
  const fallback = gb?.nextDay && rule ? { long: rule, short: rule } : undefined;
  const line = now === null ? fallback : stripLine(facts, country, now);
  if (!line) return null;

  return (
    <aside className="strip" aria-label="Delivery">
      <p className="strip-line">
        <span className="strip-long">{line.long}</span>
        <span className="strip-short">{line.short}</span>{" "}
        <button type="button" className="strip-link" onClick={() => openTryMcp("ship")} aria-haspopup="dialog">
          Ask your assistant
        </button>
      </p>
      <button
        type="button"
        className="strip-close"
        aria-label="Hide this message"
        onClick={() => {
          sessionStorage.setItem(KEY, "1");
          setHidden(true);
        }}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </button>
    </aside>
  );
}
