"use client";
// Find my size (spec §6.3): one measurement in, a size out, worked out in the browser by the server's own
// recommendSize (the code behind the recommend_size tool), from the store's chart and the item's fit note.
// So the answer here is the one an assistant gets for the same measurement.
import type { Catalog, CatalogItem, RecommendSizeOutput, SizeChart } from "@agent-ready/contracts/browser";
import { MEASUREMENTS, recommendSize } from "@agent-ready/server/sizing";
import { useId, useState } from "react";

export function SizeFinder({
  item,
  chart,
  onPick,
}: {
  item: CatalogItem;
  chart: SizeChart;
  onPick: (sku: string) => void;
}) {
  const key = Object.keys(chart.rows[0]?.measurements ?? {})[0] ?? "";
  const m = MEASUREMENTS[key];
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [result, setResult] = useState<RecommendSizeOutput | { error: string } | null>(null);
  const id = useId();
  if (!m) return null;
  const label = m.label.charAt(0).toUpperCase() + m.label.slice(1);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(value.replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) {
      setResult({ error: `Enter your ${m.label}${m.unit ? ` in ${m.unit}` : ""} as a number.` });
      return;
    }
    const catalog = { store: { size_charts: [chart] }, items: [item] } as unknown as Catalog;
    const out = recommendSize(catalog, { product_id: item.id, measurements: { [key]: n } });
    setResult(out);
    if (out.recommended) onPick(out.recommended.sku);
  };

  return (
    <div className="sf">
      <button
        type="button"
        className="sf-toggle"
        aria-expanded={open}
        aria-controls={`${id}-p`}
        onClick={() => setOpen(!open)}
      >
        Find my size
      </button>
      {open && (
        <div id={`${id}-p`} className="sf-panel">
          <form onSubmit={submit} className="sf-form" noValidate>
            <label htmlFor={`${id}-v`}>
              {label}
              {m.unit && <span className="sf-unit"> ({m.unit})</span>}
            </label>
            <p className="sf-how" id={`${id}-h`}>
              {m.how}
            </p>
            <div className="sf-row">
              <input
                id={`${id}-v`}
                inputMode="decimal"
                autoComplete="off"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                aria-describedby={`${id}-h ${id}-r`}
              />
              <button type="submit">Show my size</button>
            </div>
          </form>
          <div id={`${id}-r`} aria-live="polite" className="sf-result">
            {result && "error" in result && <p className="text-alert">{result.error}</p>}
            {result && "reason" in result && (
              <>
                {result.recommended && (
                  <p className="sf-pick">
                    {result.recommended.size}
                    {!result.recommended.in_stock && <span className="text-alert"> (out of stock just now)</span>}
                  </p>
                )}
                <p>{result.reason}</p>
              </>
            )}
          </div>
          <p className="sf-note">The same answer your assistant gets from Northfield's recommend_size tool.</p>
        </div>
      )}
    </div>
  );
}
