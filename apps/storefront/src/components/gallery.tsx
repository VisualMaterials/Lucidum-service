"use client";
import { useState } from "react";

export interface GalleryImage {
  src: string;
  srcSet: string;
  alt: string;
  w: number;
  h: number;
  label: string;
}

/** Product gallery: one 4:5 frame, thumbnails below; switching cross-fades (200ms). */
export function Gallery({ images }: { images: GalleryImage[] }) {
  const [active, setActive] = useState(0);
  const [shown, setShown] = useState(0);
  const [fading, setFading] = useState(false);
  const select = (i: number) => {
    if (i === active) return;
    setActive(i);
    setFading(true);
    window.setTimeout(() => {
      setShown(i);
      setFading(false);
    }, 120);
  };
  const img = images[shown];
  if (!img) return null;
  return (
    <div>
      <div className="bg-photo">
        <img
          src={img.src}
          srcSet={img.srcSet}
          sizes="(min-width: 1024px) 56vw, 100vw"
          width={img.w}
          height={img.h}
          alt={img.alt}
          fetchPriority="high"
          className={`block w-full h-auto transition-opacity duration-200 ${fading ? "opacity-0" : "opacity-100"}`}
        />
      </div>
      {images.length > 1 && (
        <ul className="mt-3 grid grid-cols-4 gap-3" aria-label="Product images">
          {images.map((g, i) => (
            <li key={g.src}>
              <button
                type="button"
                onClick={() => select(i)}
                aria-pressed={i === active}
                aria-label={`Show image ${i + 1}: ${g.label}`}
                className={`block w-full bg-photo border-2 transition-colors duration-150 ${
                  i === active ? "border-water" : "border-transparent hover:border-rule"
                }`}
              >
                <img src={g.src} alt="" width={g.w} height={g.h} loading="lazy" className="block w-full h-auto" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
