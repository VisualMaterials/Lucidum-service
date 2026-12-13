"use client";
import { useEffect, useState } from "react";

/** Filters the server-rendered grid by sub-category, without a page load. */
export function SubFilter({ subs }: { subs: string[] }) {
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => {
    const cells = document.querySelectorAll<HTMLElement>("#grid > [data-sub]");
    let shown = 0;
    for (const el of cells) {
      const on = !pick || el.dataset.sub === pick;
      el.hidden = !on;
      if (on) shown++;
    }
    const count = document.getElementById("count");
    if (count) count.textContent = `${shown} things, all gift wrapped for free`;
  }, [pick]);
  return (
    <fieldset className="filters">
      <legend className="visually-hidden">Filter by type</legend>
      <button type="button" aria-pressed={pick === null} onClick={() => setPick(null)}>
        Everything
      </button>
      {subs.map((s) => (
        <button key={s} type="button" aria-pressed={pick === s} onClick={() => setPick(s)}>
          {s.replace(/^\w/, (c) => c.toUpperCase())}
        </button>
      ))}
    </fieldset>
  );
}
