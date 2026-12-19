"use client";
// "Try the MCP" (docs/style.md, Components and set piece 2): the film, "Use it in your assistant", then a real call.
// No AI runs on the page. On the deployed site the page and the MCP server share an origin, so "See a real call"
// goes to the live server; anywhere else it shows the answers computed at build from the same tools.
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { categoryName, countryLabel, currencyFor } from "@/lib/format";
import type { Demo, DemoData } from "@/lib/mcp-demos";
import type { Film, FilmElements } from "@/lib/mcp-film";
import { CAPTIONS, MATCHED_TILES, TILE_COUNT } from "@/lib/mcp-film-script";
import { CLAUDE_INSTALL, chatUrl, MCP_URL, type Provider, pagePrompts } from "@/lib/prompts";
import { AssistantMark } from "./icons";
import { useMarket } from "./market";
import type { DemoId, TryMcpOpen } from "./try-mcp-button";

const COUNTRY: Record<string, string> = { GB: "the UK", IE: "Ireland", DE: "Germany", FR: "France", US: "the US" };
const photo = (id: string) => `/photos/${id}/hero-640.webp`;

interface Money {
  amount: string;
  currency: string;
}
interface SearchHit {
  id: string;
  title: string;
  price_from: Money;
  in_stock: boolean;
}
const money = (m?: Money) => (m ? `${m.amount} ${m.currency}` : "");

// ---------- JSON as highlighted spans (text only, never parsed as HTML) ----------
const TOKEN = /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?)|(true|false|null)/g;
function JsonLine({ line }: { line: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of line.matchAll(TOKEN)) {
    parts.push(line.slice(last, m.index));
    if (m[1])
      parts.push(
        <span key={i++} className={m[2] ? "k" : "s"}>
          {m[1]}
        </span>,
        m[2] ?? "",
      );
    else
      parts.push(
        <span key={i++} className="n">
          {m[3] ?? m[4]}
        </span>,
      );
    last = (m.index ?? 0) + m[0].length;
  }
  parts.push(`${line.slice(last)}\n`);
  return <>{parts}</>;
}
function Json({ value, upTo }: { value: unknown; upTo?: number }) {
  const lines = JSON.stringify(value, null, 2).split("\n");
  return (
    <pre className="json">
      {lines.slice(0, upTo ?? lines.length).map((l, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: lines of a fixed document, never reordered
        <JsonLine key={i} line={l} />
      ))}
    </pre>
  );
}

// ---------- what the assistant sees ----------
function Facts({ big, rows }: { big: string; rows: [string, string][] }) {
  return (
    <div className="facts">
      <p className="big">{big}</p>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
const human = (k: string) =>
  ({ weight_g_pair: "Weight (pair)", weight_g: "Weight", waterproof_rating_mm: "Waterproof rating" })[k] ??
  k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const unit = (k: string, v: string) =>
  k.startsWith("weight_g")
    ? `${Number(v).toLocaleString("en-GB")} g`
    : k.endsWith("_mm")
      ? `${Number(v).toLocaleString("en-GB")} mm`
      : v;

function Answer({ demo, data, photographed }: { demo: Demo; data: unknown; photographed: Set<string> }) {
  if (demo.tool === "search_products") {
    const { results } = data as { results: SearchHit[] };
    return (
      <>
        {results.map((p) => (
          <div key={p.id} className={`card${photographed.has(p.id) ? "" : " noimg"}`}>
            {photographed.has(p.id) && <img loading="lazy" src={photo(p.id)} alt="" width={56} height={70} />}
            <div>
              <p className="ct">{p.title}</p>
              <p className={`cm ${p.in_stock ? "in" : "out-s"}`}>{p.in_stock ? "In stock" : "Out of stock"}</p>
            </div>
            <p className="cp">{money(p.price_from)}</p>
          </div>
        ))}
      </>
    );
  }
  if (demo.tool === "check_availability") {
    const a = data as {
      sku: string;
      product_id: string;
      ship_to_country: string;
      quantity_available: number;
      available: boolean;
      reason?: string;
      unit_price?: Money;
    };
    const size = a.sku.split("-").pop() ?? "";
    const where = COUNTRY[a.ship_to_country] ?? a.ship_to_country;
    const reason: Record<string, string> = {
      OUT_OF_STOCK: `Out of stock in size ${size}`,
      INSUFFICIENT_STOCK: "Not enough in stock",
      NOT_SHIPPABLE: `Doesn't ship to ${where}`,
    };
    return (
      <Facts
        big={a.available ? `Available in size ${size}` : (reason[a.reason ?? ""] ?? "Not available")}
        rows={[
          ["Product ID", a.product_id],
          ["Size", size],
          ["Available now", `${a.quantity_available}`],
          ["Price", money(a.unit_price)],
          ["Delivering to", where],
        ]}
      />
    );
  }
  if (demo.tool === "get_shipping_options") {
    const s = data as { options: { service: string; price: Money; min_days: number; max_days: number }[] };
    const to = String(demo.arguments.ship_to_country ?? "");
    return (
      <Facts
        big={`Delivery to ${COUNTRY[to] ?? to}`}
        rows={s.options.map((o) => [`${o.service}, ${o.min_days}–${o.max_days} days`, money(o.price)])}
      />
    );
  }
  const p = (
    data as {
      product: {
        title: string;
        brand: string;
        attributes: Record<string, string>;
        variants: { title: string; options: Record<string, string>; stock: number; prices: Money[] }[];
      };
    }
  ).product;
  return (
    <Facts
      big={p.title}
      rows={[
        ["Brand", p.brand],
        ...Object.entries(p.attributes).map(([k, v]): [string, string] => [human(k), unit(k, v)]),
        ["Sizes", p.variants.map((v) => `${v.options.size ?? v.title}${v.stock === 0 ? " (out)" : ""}`).join(", ")],
        ["Price", money(p.variants[0]?.prices.find((x) => x.currency === "GBP"))],
      ]}
    />
  );
}

const summary = (demo: Demo, data: unknown) => {
  if (demo.tool === "search_products") {
    const n = (data as { results: unknown[] }).results.length;
    return `${n} ${n === 1 ? "result" : "results"}`;
  }
  if (demo.tool === "check_availability")
    return (data as { available: boolean }).available ? "Available" : "Not available";
  if (demo.tool === "get_shipping_options") {
    const n = (data as { options: unknown[] }).options.length;
    return `${n} delivery ${n === 1 ? "option" : "options"}`;
  }
  return "1 product";
};

async function callLive(demo: Demo): Promise<{ data: unknown; ms: number }> {
  const t = performance.now();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 6000);
  try {
    const res = await fetch("/mcp", {
      method: "POST",
      signal: ctl.signal,
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: demo.tool, arguments: demo.arguments },
      }),
    });
    const text = await res.text();
    const body = text.trim().startsWith("{")
      ? text
      : (text
          .split("\n")
          .find((l) => l.startsWith("data:"))
          ?.slice(5) ?? "{}");
    const json = JSON.parse(body) as { result?: { structuredContent?: unknown; isError?: boolean } };
    if (!json.result?.structuredContent || json.result.isError) throw new Error("no result");
    return { data: json.result.structuredContent, ms: Math.round(performance.now() - t) };
  } finally {
    clearTimeout(timer);
  }
}

// ---------- the real call, step by step ----------
function Trace({ demo, live, photographed }: { demo: Demo; live: boolean; photographed: Set<string> }) {
  const [step, setStep] = useState(0); // 0 choosing, 1 calling, 2 answered
  const [lines, setLines] = useState(0);
  const [result, setResult] = useState<{ data: unknown; note: React.ReactNode } | null>(null);
  const total = JSON.stringify(demo.arguments, null, 2).split("\n").length;

  useEffect(() => {
    let cancelled = false;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, reduced ? 0 : ms));
    (async () => {
      for (let i = 1; i <= total; i++) {
        if (cancelled) return;
        setLines(i);
        await wait(38);
      }
      setStep(1);
      let data = demo.result;
      let note: React.ReactNode;
      if (live) {
        try {
          const r = await callLive(demo);
          data = r.data;
          note = (
            <>
              <b>Answered live</b> in {r.ms} ms, over MCP
            </>
          );
        } catch {
          note = (
            <>
              <b>The server didn't answer,</b> so this is the answer computed when the site was built
            </>
          );
        }
      } else {
        await wait(650);
        note = (
          <>
            <b>Computed when the site was built</b>, by the same tools and catalogue as the live server
          </>
        );
      }
      if (cancelled) return;
      setResult({ data, note });
      setStep(2);
    })();
    return () => {
      cancelled = true;
    };
  }, [demo, live, total]);

  return (
    <ol className="route">
      <li className={`stop on${step > 0 ? " done" : ""}`}>
        <span className="dot" aria-hidden="true" />
        <p className="stop-h">Your assistant chooses a tool</p>
        <div className="call">
          <p className="tool">{demo.tool}</p>
          <Json value={demo.arguments} upTo={lines} />
        </div>
      </li>
      <li className={`stop${step >= 1 ? " on" : ""}${step === 1 ? " busy" : ""}${step === 2 ? " done" : ""}`}>
        <span className="dot" aria-hidden="true" />
        <p className="stop-h">Northfield's server answers</p>
        <p className="status">
          {step === 1 && "Calling Northfield's server…"}
          {result && (
            <>
              {result.note}. <b>{summary(demo, result.data)}</b>.
            </>
          )}
        </p>
      </li>
      <li className={`stop${step === 2 ? " on done" : ""}`}>
        <span className="dot" aria-hidden="true" />
        <p className="stop-h">Your assistant sees</p>
        <div className="answer">{result && <Answer demo={demo} data={result.data} photographed={photographed} />}</div>
        {result && (
          <details className="raw">
            <summary>Show the raw response</summary>
            <Json value={result.data} />
          </details>
        )}
      </li>
    </ol>
  );
}

// ---------- the panel ----------
const SAY = {
  "claude-add":
    "Claude opens its Add custom connector form with Northfield's name and address filled in. Check them, choose No sign-in, then Add. (The address is copied too.)",
  "claude-chat":
    "A new Claude chat opens with your first message in the box. If Northfield isn't on, click + and switch it on under Connectors, then send. (The message is copied too.)",
  "gpt-add":
    "Address copied. In ChatGPT Plugins: the plus button, Add custom MCP server, paste it, choose No authentication, then Create as a plugin and install it.",
  "gpt-chat":
    "A new ChatGPT chat opens with your first message in the box. Plugins run in Work: switch from Chat to Work, type @ and pick Northfield, then paste the message and send. (It's copied.)",
} as const;
type Say = keyof typeof SAY;

export function TryMcp({ data }: { data: DemoData }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const film = useRef<Film | null>(null);
  const [open, setOpen] = useState(false);
  const [demoId, setDemoId] = useState<DemoId>("jacket");
  const [run, setRun] = useState(0);
  const [scene, setScene] = useState(0);
  const [paused, setPaused] = useState(false);
  const [said, setSaid] = useState<{ text: string; ok: boolean } | null>(null);
  const [copied, setCopied] = useState("");
  const [live, setLive] = useState(false);
  const [product, setProduct] = useState<TryMcpOpen["product"] | null>(null);
  const country = useMarket();
  const photographed = new Set(data.photographed);
  const demo = data.demos.find((d) => d.id === demoId) ?? data.demos[0];
  const filmDemo = data.demos.find((d) => d.id === "jacket");
  const results = ((filmDemo?.result as { results?: SearchHit[] } | undefined)?.results ?? []).slice(0, 3);
  const filmPhoto = useRef(results[0] && photographed.has(results[0].id) ? photo(results[0].id) : null);
  const market = { country: countryLabel(country), currency: currencyFor(country) };
  // The first message: three to choose from, about the page the panel opened on (spec §6.1).
  const path = usePathname() ?? "/";
  const [pick, setPick] = useState(0);
  const onPage = {
    product: product ?? data.products[/^\/products\/([^/]+)/.exec(path)?.[1] ?? ""],
    category: /^\/c\/([^/]+)/.exec(path)?.[1],
  };
  const page = { product: onPage.product, category: onPage.category && categoryName(onPage.category) };
  const promptFor = (provider: Provider) => {
    const all = pagePrompts(page, market, provider);
    return all[pick]?.text ?? all[0]?.text ?? "";
  };
  const choices = pagePrompts(page, market, "claude");
  const prompt = promptFor("claude");

  // the film's elements
  type Single = Exclude<keyof FilmElements, "words" | "chips" | "tiles" | "flyers" | "cards" | "bars">;
  const els = useRef<Partial<Pick<FilmElements, Single>>>({});
  const set =
    <K extends Single>(k: K) =>
    (n: FilmElements[K] | null) => {
      if (n) els.current[k] = n;
    };
  const lists = useRef({
    words: [] as HTMLElement[],
    chips: [] as HTMLElement[],
    tiles: [] as HTMLElement[],
    flyers: [] as HTMLElement[],
    cards: [] as HTMLElement[],
    bars: [] as HTMLElement[],
  });
  const into = (k: keyof typeof lists.current, i: number) => (n: HTMLElement | null) => {
    if (n) lists.current[k][i] = n;
  };

  useEffect(() => setLive(location.origin === new URL(MCP_URL).origin), []);

  const openPanel = useCallback(({ demo: id, product: p }: TryMcpOpen) => {
    setDemoId(id);
    setProduct(p ?? null);
    setPick(0);
    setRun((n) => n + 1);
    setOpen(true);
  }, []);

  useEffect(() => {
    const onOpen = (e: Event) => openPanel((e as CustomEvent<TryMcpOpen>).detail ?? { demo: "jacket" });
    window.addEventListener("try-mcp:open", onOpen);
    return () => window.removeEventListener("try-mcp:open", onOpen);
  }, [openPanel]);

  // open and close: the dialog, page scroll, the fell (paused while the film has the screen) and the film
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
    document.documentElement.style.overflow = open ? "hidden" : "";
    window.dispatchEvent(new CustomEvent("try-mcp:open-state", { detail: open }));
    if (!open) {
      film.current?.stop();
      return;
    }
    let cancelled = false;
    (async () => {
      if (!film.current) {
        const { Film } = await import("@/lib/mcp-film");
        const e = els.current;
        const {
          stage,
          canvas,
          halo,
          tagAssistant,
          tagMcp,
          tagCatalogue,
          question,
          catalogue,
          reply,
          replyHead,
          caption,
        } = e;
        if (cancelled || !stage || !canvas || !halo || !tagAssistant || !tagMcp || !tagCatalogue || !question) return;
        if (!catalogue || !reply || !replyHead || !caption) return;
        const f = new Film(
          {
            stage,
            canvas,
            halo,
            tagAssistant,
            tagMcp,
            tagCatalogue,
            question,
            catalogue,
            reply,
            replyHead,
            caption,
            ...lists.current,
          },
          filmPhoto.current,
          new URLSearchParams(location.search).has("capture"),
        );
        f.onScene = setScene;
        film.current = f;
        if (new URLSearchParams(location.search).has("capture")) (window as unknown as { __film: Film }).__film = f;
      }
      if (!cancelled) film.current?.play();
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const onClose = () => setOpen(false);
    d.addEventListener("close", onClose);
    return () => d.removeEventListener("close", onClose);
  }, []);

  useEffect(() => () => film.current?.dispose(), []);

  const copy = async (text: string, say: Say) => {
    try {
      await navigator.clipboard.writeText(text);
      setSaid({ text: SAY[say], ok: true });
    } catch {
      setSaid({ text: `Couldn't copy automatically. Copy this: ${text}`, ok: false });
    }
  };

  // the film's catalogue tiles: the first result sits at a matched tile; the other photographed products elsewhere
  const others = data.photographed.filter((id) => !results.some((p) => p.id === id));
  const tilePhoto: Record<number, string> = {};
  if (results[0] && photographed.has(results[0].id)) tilePhoto[MATCHED_TILES[0] ?? 7] = results[0].id;
  const spare = [3, 16];
  for (const [i, id] of others.slice(0, 2).entries()) tilePhoto[spare[i] ?? 0] = id;
  const filters = (filmDemo?.arguments.filters ?? {}) as {
    max_price?: number;
    currency?: string;
    ship_to_country?: string;
  };
  const chips = filmDemo
    ? [
        filmDemo.tool,
        String(filmDemo.arguments.query ?? ""),
        filters.max_price ? `up to ${filters.max_price} ${filters.currency ?? ""}`.trim() : "",
        filters.ship_to_country ? `ships to ${filters.ship_to_country}` : "",
      ].filter(Boolean)
    : [];
  const heroCards = results.filter((p) => photographed.has(p.id));
  const rowCards = results.filter((p) => !photographed.has(p.id));
  const [capH, capS] = CAPTIONS[scene] ?? CAPTIONS[0] ?? ["", ""];

  return (
    <dialog ref={dialog} className="try" aria-labelledby="try-h">
      <div className="try-in">
        <header className="try-top">
          <div className="try-title">
            <h2 id="try-h">Try the MCP</h2>
          </div>
          <button className="try-close" type="button" aria-label="Close" onClick={() => setOpen(false)}>
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M4 4l12 12M16 4 4 16" stroke="currentColor" strokeWidth="1.7" />
            </svg>
          </button>
        </header>

        <div className="try-body">
          <section className="film" aria-labelledby="film-h">
            <h3 id="film-h" className="sr-only">
              How MCP works
            </h3>
            <div ref={set("stage")} className="film-stage" aria-hidden="true">
              <div ref={set("halo")} className="halo" />
              <canvas ref={set("canvas")} />
              <p ref={set("tagAssistant")} className="f-tag">
                <AssistantMark className="ai" />
                Your assistant
              </p>
              <p ref={set("tagMcp")} className="f-tag">
                MCP
              </p>
              <p ref={set("tagCatalogue")} className="f-tag">
                Northfield's catalogue
              </p>
              <div ref={set("question")} className="f-q">
                {(filmDemo?.ask ?? "").split(" ").map((w, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: words of a fixed sentence
                  <span key={i} ref={into("words", i)}>{`${w} `}</span>
                ))}
              </div>
              <div>
                {chips.map((c, i) => (
                  <p key={c} ref={into("chips", i)} className={`f-chip${i === 0 ? " tool" : ""}`}>
                    {c}
                  </p>
                ))}
              </div>
              <div ref={set("catalogue")} className="f-cat">
                {Array.from({ length: TILE_COUNT }, (_, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a fixed grid
                  <div key={i} ref={into("tiles", i)} className="f-tile">
                    {tilePhoto[i] && <img loading="lazy" src={photo(tilePhoto[i])} alt="" />}
                  </div>
                ))}
              </div>
              <div>
                {MATCHED_TILES.map((t, i) => (
                  <div key={t} ref={into("flyers", i)} className="f-tile fly">
                    {tilePhoto[t] && <img loading="lazy" src={photo(tilePhoto[t])} alt="" />}
                  </div>
                ))}
              </div>
              <div ref={set("reply")} className="f-reply">
                <p ref={set("replyHead")} className="f-r-h">
                  {results.length} jackets under {filters.max_price?.toFixed(2)} {filters.currency} that ship to the UK
                </p>
                <div className="f-cards">
                  {heroCards.map((p, i) => (
                    <div key={p.id} ref={into("cards", i)} className="f-card hero">
                      <img loading="lazy" src={photo(p.id)} alt="" />
                      <p className="f-c-t">{p.title}</p>
                      <p className="f-c-m">
                        <b>{money(p.price_from)}</b>
                        <span className={p.in_stock ? "ok" : "no"}>{p.in_stock ? "In stock" : "Out of stock"}</span>
                      </p>
                    </div>
                  ))}
                  <div className="f-more">
                    {rowCards.map((p, i) => (
                      <div key={p.id} ref={into("cards", heroCards.length + i)} className="f-row">
                        <p className="f-c-t">{p.title}</p>
                        <p className="f-c-m">
                          <b>{money(p.price_from)}</b>
                          <span className={p.in_stock ? "ok" : "no"}>{p.in_stock ? "In stock" : "Out of stock"}</span>
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div className="film-foot">
              <div ref={set("caption")} className="f-cap" aria-hidden="true">
                <p className="f-h">{capH}</p>
                <p className="f-s">{capS}</p>
              </div>
              <div className="f-ctl">
                <div className="f-bars">
                  {CAPTIONS.map(([h], i) => (
                    <button
                      key={h}
                      type="button"
                      aria-label={`Scene ${i + 1}: ${h}`}
                      onClick={() => film.current?.goTo(i)}
                    >
                      <i ref={into("bars", i)} />
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="f-btn"
                  aria-pressed={paused}
                  onClick={() => {
                    const p = !paused;
                    setPaused(p);
                    if (film.current) film.current.paused = p;
                  }}
                >
                  {paused ? "Play" : "Pause"}
                </button>
                <a className="f-next" href="#use-h">
                  Use it in your assistant
                </a>
              </div>
            </div>
            <ol className="sr-only">
              <li>It starts with a question, asked in your own words in any assistant that speaks MCP.</li>
              <li>
                Your assistant makes it precise: it picks one of Northfield's tools and fills in the details. MCP
                carries the request.
              </li>
              <li>Northfield's server checks its catalogue for live facts: price, stock, sizes and delivery.</li>
              <li>Your assistant answers with real products that Northfield sells.</li>
            </ol>
          </section>

          <section className="use" aria-labelledby="use-h">
            <h3 id="use-h">Use it in your assistant</h3>
            <div className="first">
              <fieldset className="picks-fs">
                <legend className="first-l">Your first message</legend>
                <div className="picks">
                  {choices.map((c, i) => (
                    <button key={c.label} type="button" aria-pressed={i === pick} onClick={() => setPick(i)}>
                      {c.label}
                    </button>
                  ))}
                </div>
              </fieldset>
              <p className="prompt">{prompt}</p>
            </div>
            <div className="providers">
              <div className="prov">
                <p className="prov-n">Claude</p>
                <a
                  className="go primary"
                  href={CLAUDE_INSTALL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => copy(MCP_URL, "claude-add")}
                >
                  <span>1</span>Add Northfield to Claude
                </a>
                <a
                  className="go"
                  href={chatUrl("claude", promptFor("claude"))}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => copy(promptFor("claude"), "claude-chat")}
                >
                  <span>2</span>Start a chat
                </a>
              </div>
              <div className="prov">
                <p className="prov-n">
                  ChatGPT <small>Not yet tested with Northfield</small>
                </p>
                <a
                  className="go"
                  href="https://chatgpt.com/plugins"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => copy(MCP_URL, "gpt-add")}
                >
                  <span>1</span>Add as a custom MCP server
                </a>
                <a
                  className="go"
                  href={chatUrl("chatgpt", promptFor("chatgpt"))}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => copy(promptFor("chatgpt"), "gpt-chat")}
                >
                  <span>2</span>Start a chat
                </a>
              </div>
            </div>
            <p className={`said${said?.ok ? " ok" : ""}`} aria-live="polite">
              {said?.text ??
                "Claude's buttons open the connector form already filled in, and a new chat with your first message ready to send."}
            </p>
            <details className="byhand">
              <summary>Add it by hand</summary>
              <div className="url-row">
                <code>{MCP_URL}</code>
                <button
                  type="button"
                  className="copy"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(MCP_URL);
                      setCopied("Copied. Paste it into Claude's custom connector form.");
                    } catch {
                      setCopied("Couldn't copy. Select the address above and copy it yourself.");
                    }
                  }}
                >
                  Copy address
                </button>
              </div>
              <p className="copied" aria-live="polite">
                {copied}
              </p>
              <ol className="steps">
                <li>Open claude.ai, go to Customize, then Connectors.</li>
                <li>Choose Add, then Add custom connector.</li>
                <li>Name it Northfield and paste the address. Choose No sign-in, then Add.</li>
                <li>In a new chat, click +, open Connectors and switch Northfield on.</li>
              </ol>
              <p className="fine">
                From Anthropic's guide "Add a connector by URL", checked 2 December 2026. In ChatGPT: Plugins, the plus
                button, Add custom MCP server, the address, No authentication, then Create as a plugin; install it and
                pick it with @ in a Work chat (OpenAI's plugin quickstart, checked 3 December 2026).
              </p>
            </details>
          </section>

          <p className={`mode${live ? "" : " rec"}`}>
            <i aria-hidden="true" />
            {live ? "Live: calls go to Northfield's MCP server" : "Preview: answers computed when the site was built"}
          </p>
          <section className="try-ask" aria-labelledby="ask-h">
            <h3 id="ask-h">See a real call</h3>
            <div className="asks">
              {data.demos.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  aria-pressed={d.id === demoId}
                  onClick={() => {
                    setDemoId(d.id);
                    setProduct(null);
                    setRun((n) => n + 1);
                  }}
                >
                  “{d.ask}”<span>{d.tool}</span>
                </button>
              ))}
            </div>
          </section>
          <section className="trace" aria-labelledby="trace-h" aria-live="polite">
            <h3 id="trace-h" className="sr-only">
              What happens
            </h3>
            {open && demo && <Trace key={`${demo.id}-${run}`} demo={demo} live={live} photographed={photographed} />}
          </section>

          <p className="try-foot">
            No AI runs on this page. Your assistant does the thinking; Northfield's server only answers its questions,
            and it can't buy anything.
          </p>
        </div>
      </div>
    </dialog>
  );
}
