// "Try the MCP": shows what an assistant does with Northfield's MCP server, with no AI on the page.
// On the real site the page and the server share an origin, so calls go to the live server.
// Anywhere else (this published preview), it plays real responses recorded from the same server code by record-mcp.ts.
const MCP_URL = "https://dry-water-8759.fly.dev/mcp";
const LIVE = location.origin === new URL(MCP_URL).origin;
const PHOTOS = new Set(["nf-001", "nf-005", "nf-010"]);
const COUNTRY = { GB: "the UK", IE: "Ireland", DE: "Germany", FR: "France", US: "the US" };
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, reduced ? 0 : ms));

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else n.setAttribute(k, v);
  }
  for (const k of kids) if (k != null) n.append(k);
  return n;
}
const money = (m) => (m ? `${m.amount} ${m.currency}` : "");
const human = (k) =>
  ({ weight_g_pair: "Weight (pair)", weight_g: "Weight", waterproof_rating_mm: "Waterproof rating" })[k] ??
  k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const unit = (k, v) =>
  k.startsWith("weight_g")
    ? `${Number(v).toLocaleString("en-GB")} g`
    : k.endsWith("_mm")
      ? `${Number(v).toLocaleString("en-GB")} mm`
      : v;

// JSON, syntax-coloured, built as DOM nodes (never innerHTML), one line at a time
function jsonLines(value) {
  return JSON.stringify(value, null, 2).split("\n");
}
function lineNode(line) {
  const frag = document.createDocumentFragment();
  const re = /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?)|(true|false|null)/g;
  let last = 0;
  for (let m = re.exec(line); m; m = re.exec(line)) {
    frag.append(line.slice(last, m.index));
    if (m[1]) frag.append(el("span", { class: m[2] ? "k" : "s", text: m[1] }), m[2] ?? "");
    else frag.append(el("span", { class: "n", text: m[3] ?? m[4] }));
    last = re.lastIndex;
  }
  frag.append(`${line.slice(last)}\n`);
  return frag;
}
async function typeJson(pre, value, perLine = 38) {
  pre.textContent = "";
  for (const line of jsonLines(value)) {
    pre.append(lineNode(line));
    await wait(perLine);
  }
}

// ---------- rendering what the assistant sees ----------
function card(p) {
  const photo = PHOTOS.has(p.id);
  const stock = p.in_stock ? ["In stock", "in"] : ["Out of stock", "out-s"];
  return el(
    "div",
    { class: `card${photo ? "" : " noimg"}` },
    photo ? el("img", { src: `photos/${p.id}-640.webp`, alt: "", width: "56", height: "70" }) : null,
    el("div", {}, el("p", { class: "ct", text: p.title }), el("p", { class: `cm ${stock[1]}`, text: stock[0] })),
    el("p", { class: "cp", text: money(p.price_from) }),
  );
}
function facts(big, rows) {
  const dl = el("dl");
  for (const [k, v] of rows) dl.append(el("div", {}, el("dt", { text: k }), el("dd", { text: v })));
  return el("div", { class: "facts" }, el("p", { class: "big", text: big }), dl);
}
function render(tool, data, args) {
  const out = $("try-answer");
  out.textContent = "";
  if (tool === "search_products") {
    data.results.forEach((p, i) => {
      const c = card(p);
      c.style.animationDelay = `${i * 70}ms`;
      out.append(c);
    });
    return `${data.results.length} ${data.results.length === 1 ? "result" : "results"}`;
  }
  if (tool === "check_availability") {
    const size = data.sku.split("-").pop();
    const reason = {
      OUT_OF_STOCK: `Out of stock in size ${size}`,
      INSUFFICIENT_STOCK: "Not enough in stock",
      NOT_SHIPPABLE: `Doesn't ship to ${COUNTRY[data.ship_to_country] ?? data.ship_to_country}`,
    };
    out.append(
      facts(data.available ? `Available in size ${size}` : (reason[data.reason] ?? "Not available"), [
        ["Product ID", data.product_id],
        ["Size", size],
        ["Available now", `${data.quantity_available}`],
        ["Price", money(data.unit_price)],
        ["Delivering to", COUNTRY[data.ship_to_country] ?? data.ship_to_country],
      ]),
    );
    return data.available ? "Available" : "Not available";
  }
  if (tool === "get_shipping_options") {
    const rows = data.options.map((o) => [`${o.service}, ${o.min_days}–${o.max_days} days`, money(o.price)]);
    out.append(facts(`Delivery to ${COUNTRY[args.ship_to_country] ?? args.ship_to_country}`, rows));
    return `${data.options.length} delivery ${data.options.length === 1 ? "option" : "options"}`;
  }
  if (tool === "get_product") {
    const p = data.product;
    const sizes = p.variants.map((v) => `${v.options.size ?? v.title}${v.stock === 0 ? " (out)" : ""}`).join(", ");
    const gbp = p.variants[0]?.prices.find((x) => x.currency === "GBP");
    out.append(
      facts(p.title, [
        ["Brand", p.brand],
        ...Object.entries(p.attributes).map(([k, v]) => [human(k), unit(k, v)]),
        ["Sizes", sizes],
        ["Price", money(gbp)],
      ]),
    );
    return "1 product";
  }
  return "";
}

// ---------- calling the server ----------
async function callLive(tool, args) {
  const t = performance.now();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 6000);
  try {
    const res = await fetch(MCP_URL, {
      method: "POST",
      signal: ctl.signal,
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: Date.now(),
        method: "tools/call",
        params: { name: tool, arguments: args },
      }),
    });
    const text = await res.text();
    const body = text.trim().startsWith("{")
      ? text
      : (text
          .split("\n")
          .find((l) => l.startsWith("data:"))
          ?.slice(5) ?? "{}");
    const json = JSON.parse(body);
    if (!json.result) throw new Error("no result");
    return { result: json.result, ms: Math.round(performance.now() - t) };
  } finally {
    clearTimeout(timer);
  }
}

// ---------- the overlay ----------
const dialog = $("try");
let recorded = null;
let runId = 0;
async function load() {
  if (!recorded) recorded = await (await fetch("mcp-recorded.json")).json();
  return recorded;
}

function setMode(text, live) {
  const m = $("try-mode");
  m.className = `mode${live ? "" : " rec"}`;
  m.textContent = "";
  m.append(el("i", { "aria-hidden": "true" }), text);
}

async function run(demo) {
  const me = ++runId;
  const stops = [...document.querySelectorAll("#try-route .stop")];
  for (const s of stops) s.classList.remove("on", "done", "busy");
  $("try-tool").textContent = "";
  $("try-args").textContent = "";
  $("try-status").textContent = "";
  $("try-answer").textContent = "";
  $("try-raw").textContent = "";
  for (const b of document.querySelectorAll("#try-asks button"))
    b.setAttribute("aria-pressed", String(b.dataset.id === demo.id));
  setPrompt(demo.ask);

  stops[0].classList.add("on");
  $("try-tool").textContent = demo.tool;
  await typeJson($("try-args"), demo.arguments);
  if (me !== runId) return;
  stops[0].classList.add("done");
  stops[1].classList.add("on", "busy");
  $("try-status").textContent = "Calling Northfield's server…";

  let result = demo.result;
  let line;
  if (LIVE) {
    try {
      const live = await callLive(demo.tool, demo.arguments);
      result = live.result;
      line = [el("b", { text: "Answered live" }), ` in ${live.ms} ms, over MCP`];
    } catch {
      line = [el("b", { text: "The server didn't answer," }), " so this is a recorded answer"];
    }
  } else {
    await wait(650);
    line = [el("b", { text: "Recorded answer" }), " from Northfield's server, with the same code and catalogue"];
  }
  if (me !== runId) return;
  stops[1].classList.remove("busy");
  stops[1].classList.add("done");
  const data = result.structuredContent ?? JSON.parse(result.content?.[0]?.text ?? "{}");
  const summary = render(demo.tool, data, demo.arguments);
  $("try-status").textContent = "";
  $("try-status").append(...line, summary ? ". " : "", summary ? el("b", { text: summary }) : "", ".");
  stops[2].classList.add("on", "done");
  for (const l of jsonLines(data)) $("try-raw").append(lineNode(l));
}

function contours() {
  const svg = $("try-contours");
  if (svg.childElementCount) return;
  const r = svg.getBoundingClientRect();
  const W = Math.max(r.width, 400);
  const H = Math.max(r.height, 160);
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  let s = 2134;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  const harm = Array.from({ length: 4 }, (_, k) => ({ a: (rnd() - 0.5) * 0.24, p: rnd() * 6.28, f: k + 2 }));
  for (let ring = 0; ring < 12; ring++) {
    let d = "";
    for (let a = 0; a <= 360; a += 6) {
      const t = (a * Math.PI) / 180;
      const wob = 1 + harm.reduce((acc, h) => acc + h.a * Math.sin(h.f * t + h.p), 0);
      const x = W * 0.86 + Math.cos(t) * (18 + ring * 22) * 1.5 * wob;
      const y = H * 0.35 + Math.sin(t) * (18 + ring * 22) * 0.8 * wob;
      d += `${a ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", `${d}Z`);
    svg.append(path);
  }
}

async function open(id) {
  const data = await load();
  const asks = $("try-asks");
  if (!asks.childElementCount) {
    for (const d of data.demos) {
      const b = el(
        "button",
        { type: "button", "data-id": d.id, "aria-pressed": "false" },
        `“${d.ask}”`,
        el("span", { text: d.tool }),
      );
      b.addEventListener("click", () => {
        run(d);
        if (matchMedia("(max-width: 999px)").matches)
          $("try-route").scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
      });
      asks.append(b);
    }
  }
  setMode(
    LIVE
      ? "Live: calls go to Northfield's MCP server"
      : `Preview: real responses recorded ${new Date(data.recorded_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`,
    LIVE,
  );
  if (!dialog.open) dialog.showModal();
  contours();
  demo(data);
  run(data.demos.find((d) => d.id === id) ?? data.demos[0]);
}

document.addEventListener("click", (e) => {
  const t = e.target.closest?.("[data-try]");
  if (t) open(t.dataset.try);
});
$("try-close").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) dialog.close();
});
dialog.addEventListener("close", () => {
  runId++;
  demoRun++;
});
$("try-copy").addEventListener("click", async () => {
  const msg = $("try-copied");
  try {
    await navigator.clipboard.writeText(MCP_URL);
    msg.textContent = "Copied. Paste it into Claude's custom connector form.";
  } catch {
    msg.textContent = "Couldn't copy. Select the address above and copy it yourself.";
  }
});
window.__try = open;

// ---------- How it works: a looping, real-data demo of one question's journey ----------
let demoRun = 0;
let paused = false;
const sleep = async (ms, me) => {
  const end = performance.now() + (reduced ? 0 : ms);
  while (performance.now() < end) {
    if (me !== demoRun) throw new Error("stopped");
    await new Promise((r) => setTimeout(r, 40));
    while (paused && me === demoRun) await new Promise((r) => setTimeout(r, 120));
  }
  if (me !== demoRun) throw new Error("stopped");
};
const stn = (s) => document.querySelector(`#route2 .stn[data-s="${s}"]`);
const steps = () => [...document.querySelectorAll("#demo-steps li")];
function step(n) {
  for (const [i, li] of steps().entries()) li.classList.toggle("now", i === n);
}
function light(...names) {
  for (const s of document.querySelectorAll("#route2 .stn")) s.classList.toggle("lit", names.includes(s.dataset.s));
}
async function fly(from, to, _label, back, me) {
  const pk = $("packet");
  const box = $("route2").getBoundingClientRect();
  const c = (s) => {
    const r = stn(s).querySelector(".ico").getBoundingClientRect();
    return [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2];
  };
  pk.classList.toggle("back", back);
  const [x1, y1] = c(from);
  const [x2, y2] = c(to);
  const off = [-6, -6];
  if (reduced) return;
  const a = pk.animate(
    [
      { transform: `translate(${x1 + off[0]}px, ${y1 + off[1]}px)`, opacity: 0 },
      { opacity: 1, offset: 0.15 },
      { opacity: 1, offset: 0.85 },
      { transform: `translate(${x2 + off[0]}px, ${y2 + off[1]}px)`, opacity: 0 },
    ],
    { duration: 820, easing: "cubic-bezier(.45,0,.2,1)", fill: "forwards" },
  );
  await a.finished;
  if (me !== demoRun) throw new Error("stopped");
}
function miniCard(p) {
  const photo = PHOTOS.has(p.id);
  return el(
    "div",
    { class: `mini${photo ? "" : " noimg"}` },
    photo ? el("img", { src: `photos/${p.id}-640.webp`, alt: "", width: "34", height: "42" }) : null,
    el(
      "div",
      {},
      el("b", { text: p.title }),
      el("span", { class: p.in_stock ? "in" : "out-s", text: p.in_stock ? "In stock" : "Out of stock" }),
    ),
    el("p", { class: "pr", text: money(p.price_from) }),
  );
}
function wire(dir, head, body) {
  const pre = el("pre", { class: "json" });
  for (const l of jsonLines(body)) pre.append(lineNode(l));
  $("wire-log").append(
    el("div", { class: `w ${dir}` }, el("p", { class: "w-h", text: `${dir === "out" ? "→" : "←"} ${head}` }), pre),
  );
}
async function demo(data) {
  const me = ++demoRun;
  const d = data.demos.find((x) => x.id === "jacket");
  const results = d.result.structuredContent.results;
  const log = $("chat-log");
  try {
    for (;;) {
      log.textContent = "";
      $("wire-log").textContent = "";
      light();
      step(0);
      const me1 = el("p", { class: "msg me" });
      const caret = el("span", { class: "caret" });
      me1.append("", caret);
      log.append(me1);
      for (const ch of d.ask) {
        me1.firstChild.textContent += ch;
        await sleep(26, me);
      }
      caret.remove();
      await sleep(350, me);

      step(1);
      light("assistant");
      const tool = el(
        "p",
        { class: "msg tool" },
        el("i", { class: "spin" }),
        "Using Northfield ",
        el("code", { text: d.tool }),
      );
      log.append(tool);
      await sleep(450, me);
      wire("out", `tools/call  ${d.tool}`, d.arguments);
      light("assistant", "mcp");
      await fly("assistant", "mcp", `${d.tool}(…)`, false, me);
      light("mcp", "server");
      await fly("mcp", "server", `${d.tool}(…)`, false, me);

      step(2);
      light("server", "catalogue");
      stn("catalogue").classList.add("scan");
      await sleep(900, me);
      stn("catalogue").classList.remove("scan");
      light("server", "mcp");
      await fly("server", "mcp", `${results.length} results`, true, me);
      light("mcp", "assistant");
      await fly("mcp", "assistant", `${results.length} results`, true, me);
      wire(
        "in",
        `result  ${results.length} products`,
        results.map((r) => ({ title: r.title, price_from: money(r.price_from), in_stock: r.in_stock })),
      );
      tool.classList.add("done");

      step(3);
      light("assistant");
      const reply = el(
        "div",
        { class: "msg reply" },
        el("p", { text: `${results.length} jackets under 150.00 GBP that ship to the UK:` }),
      );
      log.append(reply);
      results.forEach((p, i) => {
        const m = miniCard(p);
        m.style.animationDelay = `${i * 140}ms`;
        reply.append(m);
      });
      if (reduced) {
        for (const li of steps()) li.classList.add("now");
        light("assistant", "mcp", "server", "catalogue");
        return;
      }
      await sleep(5200, me);
    }
  } catch {
    // stopped: the panel closed or the demo restarted
  }
}
$("demo-ctl").addEventListener("click", (e) => {
  paused = !paused;
  e.currentTarget.setAttribute("aria-pressed", String(paused));
  e.currentTarget.textContent = paused ? "Play" : "Pause";
});

// ---------- Use it in your assistant: copy what's needed, open the right page ----------
let prompt = "";
function setPrompt(ask) {
  prompt = `Use the Northfield connector to answer this: ${ask}`;
  $("use-prompt").textContent = prompt;
}
const SAY = {
  "claude-add":
    "Address copied. In Claude, choose Add, then Add custom connector. Paste it, name it Northfield and choose No sign-in.",
  "claude-chat":
    "First message copied. Paste it into the new chat. If Northfield isn't on, click + and switch it on under Connectors.",
  "gpt-add": "Address copied. In ChatGPT, use the plus button, Add custom MCP server, and paste it.",
  "gpt-chat": "First message copied. Paste it into the new chat and pick Northfield with @.",
};
for (const a of document.querySelectorAll(".go[data-copy]")) {
  a.addEventListener("click", async () => {
    const said = $("use-said");
    const text = a.dataset.copy === "url" ? MCP_URL : prompt;
    try {
      await navigator.clipboard.writeText(text);
      said.className = "said ok";
      said.textContent = SAY[a.dataset.say];
    } catch {
      said.className = "said";
      said.textContent = `Couldn't copy automatically. Copy this: ${text}`;
    }
  });
}
