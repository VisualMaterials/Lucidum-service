"use client";
// The home hero: the contour map lifts into a real-time fell and the weather comes in (docs/style.md, Motion).
// Everything a shopper needs is HTML and works before (or without) WebGL: the headline, the range key,
// the lead product inset and the conditions control. The 3D scene loads in its own chunk once the page is idle.
import type { CatalogItem } from "@agent-ready/contracts/browser";
import { useEffect, useRef, useState } from "react";
import type { Photo } from "@/lib/catalog";
import type { Mode } from "@/lib/fell/scene";
import { itemStock, variantLabel } from "@/lib/format";
import { Contours } from "./contours";
import { MarketLink, PriceFrom } from "./market";
import { ProductPhoto } from "./product-image";
import { TryMcpButton } from "./try-mcp-button";

const STOCK = {
  in: ["In stock", "text-moss"],
  low: ["Low stock", "text-alert"],
  out: ["Out of stock", "text-alert"],
} as const;

const CONDITIONS: { id: Mode; label: string; icon: React.ReactNode }[] = [
  { id: "auto", label: "Forecast", icon: <path d="M3 14c3-6 6 2 9-3s4-3 5-4" /> },
  {
    id: "clear",
    label: "Clear",
    icon: (
      <>
        <circle cx="10" cy="10" r="3.6" />
        <path d="M10 1.5v3M10 15.5v3M1.5 10h3M15.5 10h3M4 4l2 2M14 14l2 2M4 16l2-2M14 6l2-2" />
      </>
    ),
  },
  { id: "rain", label: "Rain", icon: <path d="M6 3 4 9M11 3 9 9M16 3l-2 6M8 11l-2 6M13 11l-2 6" /> },
  { id: "fog", label: "Hill fog", icon: <path d="M2 7h12M5 11h13M2 15h11" /> },
  { id: "snow", label: "Snow", icon: <path d="M10 2v16M3 6l14 8M3 14l14-8" /> },
];

export interface FellHeroProps {
  categories: { id: string; name: string; count: number }[];
  total: number;
  lead: CatalogItem;
  leadPhoto: Photo;
  leadPath: string;
}

export function FellHero({ categories, total, lead, leadPhoto, leadPath }: FellHeroProps) {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const inset = useRef<HTMLElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const line = useRef<SVGLineElement>(null);
  const mark = useRef<SVGPathElement>(null);
  const label = useRef<SVGTextElement>(null);
  const scene = useRef<import("@/lib/fell/scene").FellScene | null>(null);
  const [mode, setMode] = useState<Mode>("auto");
  const [live, setLive] = useState(false); // the WebGL scene is running
  const [lifted, setLifted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      const { FellScene } = await import("@/lib/fell/scene");
      if (cancelled || !canvas.current || !section.current || !stage.current || !inset.current) return;
      if (!svg.current || !line.current || !mark.current || !label.current) return;
      const capturing = new URLSearchParams(location.search).has("capture");
      try {
        const s = new FellScene(
          {
            canvas: canvas.current,
            section: section.current,
            stage: stage.current,
            inset: inset.current,
            leader: { svg: svg.current, line: line.current, mark: mark.current, label: label.current },
          },
          capturing,
        );
        const st = stage.current;
        s.onFog = (hex) => st.style.setProperty("--fog", hex);
        s.onLifted = () => setLifted(true);
        scene.current = s;
        if (capturing) {
          (window as unknown as { __fell: typeof s }).__fell = s; // frame-by-frame capture on machines without a GPU
        } else s.startLoop();
        setLive(true);
      } catch {
        setLifted(true); // no WebGL: the stage 1 contours stay, and everything else works
      }
    };
    const header = document.querySelector<HTMLElement>("body > header");
    const head = new ResizeObserver(() => {
      const sticky = header && getComputedStyle(header).position === "sticky";
      // v2: on the home page the header lies over the hero (transparent until scrolled), so the stage starts
      // at the top of the window and the hero text clears the header instead.
      const over = header?.dataset.over === "true";
      const h = header?.offsetHeight ?? 0;
      section.current?.style.setProperty("--head", `${sticky && !over ? h : 0}px`);
      section.current?.style.setProperty("--over", `${over ? h : 0}px`);
    });
    if (header) head.observe(header);
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 200));
    idle(() => void boot());
    // the MCP film has the screen while its panel is open: pause the fell
    const onPanel = (e: Event) => scene.current?.setPaused((e as CustomEvent<boolean>).detail);
    window.addEventListener("try-mcp:open-state", onPanel);
    return () => {
      cancelled = true;
      head.disconnect();
      window.removeEventListener("try-mcp:open-state", onPanel);
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => scene.current?.setMode(mode), [mode]);

  const [stockText, stockClass] = STOCK[itemStock(lead)];

  return (
    <section ref={section} className="fell" aria-labelledby="fell-h">
      <div ref={stage} className="fell-stage">
        <Contours seed="home-fellside" className={`fell-svg ${live ? "off" : ""}`} />
        <canvas ref={canvas} className={`fell-gl ${live ? "on" : ""}`} />
        <svg ref={svg} className="leader" aria-hidden="true">
          <line ref={line} />
          <path ref={mark} />
          <text ref={label} />
        </svg>

        <div className="hero-text">
          <h1 id="fell-h">Made for the wet side of the hill.</h1>
          <p className="lede">
            Kit for fells, bothies and long days in British weather, described the way a map describes a hill: exactly.
          </p>
          <nav className="key" aria-label="The range">
            <p className="k-h">
              <span>The range</span>
              <span>{total} pieces</span>
            </p>
            {categories.map((c) => (
              <MarketLink key={c.id} href={`/c/${c.id}`}>
                {c.name}
                <span>{c.count}</span>
              </MarketLink>
            ))}
          </nav>
        </div>

        <figure ref={inset} className={`inset ${lifted || !live ? "on" : ""}`}>
          <MarketLink href={leadPath} className="inset-photo">
            <ProductPhoto item={lead} photo={leadPhoto} sizes="(min-width: 760px) 252px, 128px" priority />
          </MarketLink>
          <figcaption>
            <MarketLink href={leadPath} className="t">
              {lead.title}
            </MarketLink>
            <span className="row">
              <PriceFrom item={lead} />
              <span className={`st ${stockClass}`}>{stockText}</span>
            </span>
            <span className="sizes">
              <span className="sr-only">Sizes: </span>
              {lead.variants.map((v) => (
                <span key={v.sku} className={v.stock === 0 ? "out" : ""}>
                  {variantLabel(v)}
                </span>
              ))}
            </span>
            <TryMcpButton demo="size" className="ask-it">
              Ask an assistant about it
            </TryMcpButton>
          </figcaption>
        </figure>

        <div className="furniture">
          <div className="mapkey" aria-hidden="true">
            <svg className="north" viewBox="0 0 20 34" aria-hidden="true">
              <path d="M10 2 16 22 10 18 4 22Z" fill="currentColor" />
              <text x="10" y="32" textAnchor="middle">
                N
              </text>
            </svg>
            <div className="scale">
              <div className="bar">
                <i />
                <i />
                <i />
                <i />
              </div>
              <div className="ticks">
                <span>0</span>
                <span>250</span>
                <span>500 m</span>
              </div>
            </div>
            <p className="ref">
              NY 2134 0721
              <br />
              <span>Contours every 25 m</span>
            </p>
          </div>
          {live && (
            <fieldset className="conditions">
              <legend>Conditions</legend>
              <div className="seg">
                {CONDITIONS.map((c) => (
                  <button key={c.id} type="button" aria-pressed={mode === c.id} onClick={() => setMode(c.id)}>
                    <svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
                      {c.icon}
                    </svg>
                    {c.label}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
        </div>
      </div>
    </section>
  );
}
