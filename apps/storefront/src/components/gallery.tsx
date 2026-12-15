"use client";
// The product gallery (spec §4.4.11). Desktop: a two-column grid of large images, edge to edge with thin
// gutters; with an odd count the last image (the close-up detail) spans both columns, cropped to 3:2. Small screens: the same list becomes a
// swipe rail with a counter. Any image opens a full-screen view, which shows each photograph no larger
// than its own pixels, so a smaller source is never blown up.
import { useCallback, useEffect, useRef, useState } from "react";
import { CloseMark } from "./icons";

export interface GalleryImage {
  src: string;
  srcSet: string;
  alt: string;
  w: number;
  h: number;
  label: string;
  /** The largest file, for the full-screen view. */
  full: string;
}

export function Gallery({ images }: { images: GalleryImage[] }) {
  const rail = useRef<HTMLUListElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [inView, setInView] = useState(0);
  const [zoomed, setZoomed] = useState(0);
  const n = images.length;
  const wideLast = n % 2 === 1 && n > 1;

  useEffect(() => {
    const r = rail.current;
    if (!r) return;
    const onScroll = () => setInView(Math.round(r.scrollLeft / Math.max(1, r.clientWidth)));
    r.addEventListener("scroll", onScroll, { passive: true });
    return () => r.removeEventListener("scroll", onScroll);
  }, []);

  const open = (i: number) => {
    setZoomed(i);
    dialog.current?.showModal();
  };
  const step = useCallback((d: 1 | -1) => setZoomed((z) => (z + d + n) % n), [n]);

  const z = images[zoomed];
  if (n === 0) return null;
  return (
    <div className="gal">
      <ul ref={rail} className="gal-grid" aria-label="Product images">
        {images.map((g, i) => (
          <li key={g.src} className={wideLast && i === n - 1 ? "wide" : undefined}>
            <button type="button" onClick={() => open(i)} aria-label={`Enlarge image ${i + 1} of ${n}: ${g.label}`}>
              <img
                src={g.src}
                srcSet={g.srcSet}
                sizes={wideLast && i === n - 1 ? "(min-width: 1024px) 58vw, 100vw" : "(min-width: 1024px) 29vw, 100vw"}
                width={g.w}
                height={g.h}
                alt={g.alt}
                loading={i === 0 ? "eager" : "lazy"}
                fetchPriority={i === 0 ? "high" : undefined}
                decoding="async"
              />
            </button>
          </li>
        ))}
      </ul>
      {n > 1 && (
        <p className="gal-count narrow" aria-hidden="true">
          {inView + 1} / {n}
        </p>
      )}

      <dialog
        ref={dialog}
        className="zoom"
        aria-label="Product images, enlarged"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") step(1);
          if (e.key === "ArrowLeft") step(-1);
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        {z && (
          <figure className="zoom-fig">
            {/* The largest file at its own size (CSS caps it to the screen): never enlarged past its pixels. */}
            <img key={z.full} src={z.full} width={z.w} height={z.h} alt={z.alt} loading="lazy" />
            <figcaption className="narrow">
              {zoomed + 1} / {n} · {z.label}
            </figcaption>
          </figure>
        )}
        <button type="button" className="zoom-close" onClick={() => dialog.current?.close()}>
          <CloseMark className="ico" />
          <span>Close</span>
        </button>
        {n > 1 && (
          <>
            <button type="button" className="zoom-step prev" onClick={() => step(-1)} aria-label="Previous image">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M12.5 4 6.5 10l6 6" />
              </svg>
            </button>
            <button type="button" className="zoom-step next" onClick={() => step(1)} aria-label="Next image">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M7.5 4l6 6-6 6" />
              </svg>
            </button>
          </>
        )}
      </dialog>
    </div>
  );
}
