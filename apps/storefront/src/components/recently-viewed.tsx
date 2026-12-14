"use client";
// Recently viewed (spec §5.3): product ids kept in sessionStorage for this tab only, newest first.
// The cards are rendered at build and handed in; this only chooses which to show.
import { type ReactNode, useEffect, useState } from "react";
import { Carousel } from "./carousel";

const KEY = "nf:recent";
const MAX = 12;

export function RecentlyViewed({ current, cards }: { current: string; cards: Record<string, ReactNode> }) {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    let seen: string[] = [];
    try {
      seen = (JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as unknown[]).filter(
        (v): v is string => typeof v === "string" && v in cards,
      );
    } catch {}
    setIds(seen.filter((id) => id !== current));
    try {
      sessionStorage.setItem(KEY, JSON.stringify([current, ...seen.filter((id) => id !== current)].slice(0, MAX)));
    } catch {}
  }, [current, cards]);
  if (ids.length === 0) return null;
  return <Carousel title="Recently viewed">{ids.map((id) => cards[id])}</Carousel>;
}
