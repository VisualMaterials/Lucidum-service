"use client";
// The product carousel (spec §4.4.6): a scroll-snap rail showing 4.3 cards on desktop so the cut-off card
// says "there's more", previous/next buttons, and a "See all" link. Native scrolling does the work:
// swipe, trackpad and keyboard (Tab moves card to card) all just scroll the rail.
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { OnwardMark } from "./icons";
import { MarketLink } from "./market";

export function Carousel({
  title,
  seeAll,
  children,
}: {
  title: string;
  seeAll?: { href: string; label: string };
  children: ReactNode[];
}) {
  const rail = useRef<HTMLUListElement>(null);
  const headingId = useId();
  const [ends, setEnds] = useState({ start: true, end: false });

  const measure = useCallback(() => {
    const r = rail.current;
    if (!r) return;
    setEnds({ start: r.scrollLeft < 4, end: r.scrollLeft + r.clientWidth >= r.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    const r = rail.current;
    if (!r) return;
    measure();
    r.addEventListener("scroll", measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(r);
    return () => {
      r.removeEventListener("scroll", measure);
      ro.disconnect();
    };
  }, [measure]);

  const step = (dir: 1 | -1) => {
    const r = rail.current;
    if (!r) return;
    const card = r.querySelector("li");
    const width = card ? card.getBoundingClientRect().width + 10 : r.clientWidth * 0.8;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    r.scrollBy({
      left: dir * width * Math.max(1, Math.floor(r.clientWidth / width)),
      behavior: reduce ? "auto" : "smooth",
    });
  };

  const scrolls = !(ends.start && ends.end);

  return (
    <section className="rail" aria-labelledby={headingId}>
      <div className="rail-head wrap">
        <h2 id={headingId}>{title}</h2>
        <div className="rail-tools">
          {seeAll && (
            <MarketLink href={seeAll.href} className="quiet rail-all">
              {seeAll.label}
              <OnwardMark className="onward" />
            </MarketLink>
          )}
          {scrolls && (
            <span className="rail-btns">
              <button type="button" onClick={() => step(-1)} disabled={ends.start} aria-label={`Previous: ${title}`}>
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M12.5 4 6.5 10l6 6" />
                </svg>
              </button>
              <button type="button" onClick={() => step(1)} disabled={ends.end} aria-label={`Next: ${title}`}>
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M7.5 4l6 6-6 6" />
                </svg>
              </button>
            </span>
          )}
        </div>
      </div>
      <ul ref={rail} className="rail-track">
        {children.map((child, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the cards are static for the life of the page
          <li key={i}>{child}</li>
        ))}
      </ul>
    </section>
  );
}
