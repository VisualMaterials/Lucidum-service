"use client";
import { useEffect, useMemo, useState } from "react";
import { FigLeaf } from "@/components/icons";
import { href } from "@/lib/paths";
import type { SearchEntry } from "@/lib/site";

const WHO = [
  { v: "", label: "Anyone" },
  { v: "for mum", label: "Mum" },
  { v: "for her", label: "Her" },
  { v: "for a friend", label: "A friend" },
  { v: "housewarming", label: "A new home" },
  { v: "for teachers", label: "A teacher" },
  { v: "self-care", label: "Me" },
];

/** Working days from today until `date` (weekdays only; good enough for a demo finder). */
function workingDaysUntil(date: string): number {
  const end = new Date(`${date}T12:00:00`);
  const d = new Date();
  let n = 0;
  while (d < end) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) n++;
  }
  return n;
}

export function Finder({ index }: { index: SearchEntry[] }) {
  const [who, setWho] = useState("");
  const [budget, setBudget] = useState(0);
  const [by, setBy] = useState("");
  const [country, setCountry] = useState("GB");
  useEffect(() => {
    const f = new URLSearchParams(location.search).get("for");
    if (f === "under30") setBudget(30);
    else if (f) setWho(f);
  }, []);
  const results = useMemo(() => {
    const days = by ? workingDaysUntil(by) : Number.POSITIVE_INFINITY;
    return index
      .filter((e) => e.inStock)
      .filter((e) => !who || e.tags.includes(who))
      .filter((e) => !budget || e.price <= budget)
      .filter((e) => country !== "US" || e.usOk)
      .filter((e) => days >= 1 + e.extraDays + (country === "GB" ? 0 : country === "IE" ? 5 : 8))
      .sort((a, b) => b.price - a.price);
  }, [index, who, budget, by, country]);
  return (
    <>
      <form className="finder" onSubmit={(e) => e.preventDefault()}>
        <label className="field">
          It's for
          <select value={who} onChange={(e) => setWho(e.target.value)}>
            {WHO.map((w) => (
              <option key={w.v} value={w.v}>
                {w.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Budget
          <select value={budget} onChange={(e) => setBudget(Number(e.target.value))}>
            <option value={0}>Any</option>
            <option value={15}>Up to £15</option>
            <option value={30}>Up to £30</option>
            <option value={50}>Up to £50</option>
            <option value={100}>Up to £100</option>
          </select>
        </label>
        <label className="field">
          Arrive by
          <input type="date" value={by} onChange={(e) => setBy(e.target.value)} />
        </label>
        <label className="field">
          Sending to
          <select value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="GB">United Kingdom</option>
            <option value="IE">Ireland</option>
            <option value="US">United States</option>
          </select>
        </label>
        <a className="btn" href="#results">
          {results.length} ideas
        </a>
      </form>
      <div id="results" className="grid finder-results">
        {results.length === 0 ? (
          <p className="empty">Nothing fits all of that. Try a later date or a bigger budget.</p>
        ) : (
          results.map((e) => (
            <a key={e.id} className="card" href={href(`/products/${e.id}`)}>
              <span className="card-media">
                {e.img ? (
                  <img src={e.img} alt={e.title} width={480} height={600} loading="lazy" />
                ) : (
                  <span
                    className={`placeholder tint-${e.category === "beauty" ? "peony" : e.category === "gifts" ? "butter" : "pistachio"}`}
                  >
                    <span className="ph-name">{e.title.split(",")[0]}</span>
                    <FigLeaf className="ph-leaf" />
                    <span className="ph-note">Photograph to come</span>
                  </span>
                )}
              </span>
              <span className="card-title">{e.title}</span>
              <span className="card-meta">
                <span>{e.sub.replace(/^\w/, (c) => c.toUpperCase())}</span>
                <span className="price">£{e.price}</span>
              </span>
            </a>
          ))
        )}
      </div>
    </>
  );
}
