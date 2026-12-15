// Demo console (specs/demo-console, DC3). Plain ES module, no framework, no dependencies.
// Talks only to the admin API on the same origin. All text goes in through textContent.
// The same file runs the public showcase (DC7, <body data-mode="showcase">): read-only API, the fixed
// levels instead of live switches, and changes that stay in this browser.

const SHOWCASE = document.body.dataset.mode === "showcase";
const API = SHOWCASE ? "/api/showcase" : "/admin/api";
const $ = (id) => document.getElementById(id);
const on = (id, ev, fn) => $(id)?.addEventListener(ev, fn);

/** Build an element: h("p", { class: "x" }, "text", child). */
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const kid of kids.flat()) {
    if (kid === undefined || kid === null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await res.json().catch(() => ({}));
  // Public console (DC6): a session that ran out sends you back to sign in.
  if (res.status === 401 && data.error === "sign_in_required") location.assign("/console/sign-in");
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

const state = {
  registry: null,
  sites: [],
  writable: false,
  id: null,
  /** Staged switch changes for the current site, not applied yet. */
  draft: {},
  summary: null,
  tab: "capabilities",
  previewTarget: "live",
  /** Tool picked in "Try a call" (and in the link). */
  tryTool: undefined,
  /** Run the picked tool once when the panel opens (from a showcase link). */
  autoRun: false,
  /** Showcase: the level shown for every site, and the read-only tools a visitor may run. */
  level: null,
  tryTools: [],
  /** Show tool names and other technical detail on capability rows. */
  tech: localStorage.getItem("console.tech") === "1",
};

const site = () => state.sites.find((s) => s.id === state.id);
const cap = (id) => state.registry.capabilities.find((c) => c.id === id);

let toastTimer;
function toast(text) {
  const t = $("toast");
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 6000);
}

async function copy(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    toast(label.includes(" ") ? `${label}.` : `${label} copied`);
  } catch {
    toast(text);
  }
}

/* ---------- loading ---------- */

async function load(keepId) {
  const [registry, sites] = await Promise.all([state.registry ? null : api("/registry"), api("/sites")]);
  if (registry) state.registry = registry;
  state.sites = sites.sites;
  state.writable = sites.writable;
  if ($("sign-out")) $("sign-out").hidden = !sites.signedIn;
  if (SHOWCASE) {
    state.level = state.level ?? sites.start;
    state.tryTools = sites.tryTools;
    state.previewTarget = state.level;
    for (const s of state.sites) atLevel(s, state.level);
    if (sites.contact && $("contact")) {
      $("contact").href = sites.contact;
      $("contact").hidden = false;
    }
  }
  const route = readRoute();
  state.id = [keepId, route.site, state.id].find((x) => x && state.sites.some((s) => s.id === x)) || state.sites[0]?.id;
  if (!keepId) applyRoute(route);
  render();
  if (!keepId && route.tab === "capabilities" && route.item) openShowcase(route.item, 0);
}

/* ---------- links: #<site>/<tab>[/<item>] ---------- */

const SLUG = { capabilities: "switches", preview: "claude", scenes: "scripts", across: "compare", site: "details" };
const FROM_SLUG = Object.fromEntries(Object.entries(SLUG).map(([k, v]) => [v, k]));

function readRoute() {
  const [site, tab, item] = location.hash.slice(1).split("/").map(decodeURIComponent);
  return { site, tab: FROM_SLUG[tab] ?? "capabilities", item };
}

function applyRoute(route) {
  state.tab = route.tab;
  if (route.tab === "preview" && route.item) state.tryTool = route.item;
}

/** A link to a place in the console, for sharing or bookmarking. */
function linkTo(tab, item) {
  return `#${[state.id, SLUG[tab], item].filter(Boolean).map(encodeURIComponent).join("/")}`;
}

function writeRoute(item) {
  history.replaceState(null, "", linkTo(state.tab, item));
}

window.addEventListener("hashchange", () => {
  const route = readRoute();
  if (route.site && route.site !== state.id && state.sites.some((s) => s.id === route.site)) {
    state.id = route.site;
    state.draft = {};
    state.summary = null;
    if (SHOWCASE) atLevel(site(), state.level);
  }
  applyRoute(route);
  render();
  if (route.tab === "capabilities" && route.item) openShowcase(route.item, 0);
});

function selectSite(id) {
  if (id === state.id) return;
  if (Object.keys(state.draft).length && !confirm("Discard the changes you haven't applied?")) return;
  state.id = id;
  state.draft = {};
  state.summary = null;
  if (SHOWCASE) atLevel(site(), state.level);
  render();
}

/* ---------- showcase: levels and switches that stay in this browser ---------- */

/** Can the switches be used here? The console: when the state file is writable. The showcase: always (locally). */
const canSwitch = () => SHOWCASE || state.writable;

/** Put a site at a level: its switches and what they give come from the preset, never the live state. */
function atLevel(s, level) {
  s.switches = { ...s.levels[level].switches };
  s.effective = s.levels[level].effective;
}

function setLevel(level) {
  state.level = level;
  state.previewTarget = level;
  state.summary = null;
  for (const s of state.sites) atLevel(s, level);
  render();
}

/** Flip switches on top of the level, and ask the server what that would give. Nothing is stored. */
async function previewLocal(changes) {
  const s = site();
  s.switches = { ...s.switches, ...changes };
  const base = s.levels[state.level].switches;
  const extra = Object.fromEntries(Object.entries(s.switches).filter(([k, v]) => base[k] !== v));
  try {
    const r = await api(`/sites/${s.id}/preview`, { method: "POST", body: { preset: state.level, switches: extra } });
    s.effective = r.effective;
    state.summary = Object.keys(extra).length ? r.summary : null;
  } catch (e) {
    toast(e.message);
  }
  renderTab();
}

/* ---------- rendering ---------- */

function render() {
  renderRail();
  renderHead();
  renderPending();
  renderTab();
}

function renderRail() {
  if (!$("site-list")) return;
  $("site-list").replaceChildren(
    ...state.sites.map((s) =>
      h(
        "li",
        {},
        h(
          "button",
          { type: "button", "aria-current": s.id === state.id ? "true" : "false", onclick: () => selectSite(s.id) },
          h("span", { class: "dot", "aria-hidden": "true" }),
          h("span", { class: "name" }, s.name),
          h("span", { class: "sub" }, s.vertical),
        ),
      ),
    ),
  );
}

function renderHead() {
  const s = site();
  if (!s) {
    $("site-name").textContent = "No sites";
    return;
  }
  renderSiteSwitch(s);
  $("site-vertical").textContent = `${s.vertical} · ${s.items} products · ${s.markets.join(", ")}`;
  document.title = SHOWCASE ? `${s.name} · Agent-Ready showcase` : `${s.name} · Demo console`;
  // The store link comes from STORE_URL (or PUBLIC_URL); other sites' stores come with DC4.
  $("open-store").hidden = !s.urls.store;
  if (s.urls.store) $("open-store").href = `${s.urls.store}/`;
}

function effectiveOn(id) {
  return site().effective.on.includes(id);
}
function wanted(id) {
  const s = site();
  if (id in state.draft) return state.draft[id];
  if (id in s.switches) return s.switches[id];
  return cap(id).status !== "planned";
}

function current(id) {
  const s = site();
  return id in s.switches ? s.switches[id] : cap(id).status !== "planned";
}

function stage(id, value) {
  if (SHOWCASE) return previewLocal({ [id]: value });
  return stageMany({ [id]: value });
}

async function stageMany(changes, replace = false) {
  const s = site();
  if (replace) state.draft = {};
  for (const [id, value] of Object.entries(changes)) {
    if (value === current(id)) delete state.draft[id];
    else state.draft[id] = value;
  }
  state.summary = null;
  renderPending();
  renderTab();
  if (Object.keys(state.draft).length) {
    try {
      const r = await api(`/sites/${s.id}/preview`, { method: "POST", body: { switches: state.draft } });
      state.summary = r.summary;
      renderPending();
    } catch (e) {
      toast(e.message);
    }
  }
}

function describe(summary) {
  if (!summary) return "Working out what changes…";
  const parts = [];
  const g = summary.gained;
  const l = summary.lost;
  const n = (k, a) => `${a.length} ${k}${a.length === 1 ? "" : "s"}`;
  if (g.tools.length) parts.push(`Claude gains ${n("tool", g.tools)}`);
  if (l.tools.length) parts.push(`Claude loses ${n("tool", l.tools)}`);
  if (g.prompts.length + l.prompts.length) parts.push("prompts change");
  if (g.resources.length + l.resources.length) parts.push("readable resources change");
  if (g.storeSurfaces.length) parts.push(`the store shows ${g.storeSurfaces.map(storeLabel).join(", ")}`);
  if (l.storeSurfaces.length) parts.push(`the store hides ${l.storeSurfaces.map(storeLabel).join(", ")}`);
  const caps = [...g.capabilities.map((c) => `+${cap(c).name}`), ...l.capabilities.map((c) => `−${cap(c).name}`)];
  return `${caps.join(", ") || "No capability change"}. ${parts.length ? `${parts.join("; ")}.` : ""}`;
}

function renderPending() {
  if (!$("pending")) return;
  const n = Object.keys(state.draft).length;
  $("pending").hidden = n === 0;
  if (n) $("pending-text").textContent = describe(state.summary);
}

function renderTab() {
  if (!$(`tab-${state.tab}`)) state.tab = "capabilities";
  if (state.id) writeRoute(state.tab === "preview" ? state.tryTool : undefined);
  for (const t of ["capabilities", "preview", "scenes", "across", "site"].filter((x) => $(`tab-${x}`))) {
    const on = t === state.tab;
    $(`tab-${t}`).setAttribute("aria-selected", String(on));
    $(`tab-${t}`).tabIndex = on ? 0 : -1;
    $(`panel-${t}`).hidden = !on;
  }
  if (!site()) return;
  ({
    capabilities: renderCapabilities,
    preview: renderPreview,
    scenes: renderScenes,
    across: renderAcross,
    site: renderSite,
  })[state.tab]();
}

const STORE_SURFACE_LABEL = {
  "delivery-promise": "delivery promise",
  "delivered-by-filter": "“delivered by” filter",
  "trip-kit-field-note": "trip-kit note",
  "ask-panel": "ask panel",
  "find-my-size": "find my size",
  "account-page": "account page",
  "bag-handoff": "bag hand-off",
};
const storeLabel = (id) => STORE_SURFACE_LABEL[id] ?? id;
const SURFACE_LABEL = { claude: "In Claude", chatgpt: "In ChatGPT (unverified)", store: "On the store" };

function offReason(id) {
  const r = site().effective.off[id];
  if (!r) return null;
  if (r.kind === "missing-data") return `Can't be on for this site: ${r.reason}.`;
  if (r.kind === "unavailable") return r.reason;
  if (r.kind === "needs") return `Needs “${cap(r.capability).name}”, which is off.`;
  return null;
}

function renderCapabilities() {
  const panel = $("panel-capabilities");
  const kids = [];
  if (SHOWCASE) {
    kids.push(
      h(
        "p",
        { class: "note" },
        "Preview only. Changing levels or switches here doesn't change the live stores.",
        state.summary ? h("span", { class: "note-line" }, describe(state.summary)) : null,
      ),
    );
  } else if (!state.writable) {
    kids.push(
      h("p", { class: "note" }, "Switches are read-only on this server (no state file). Showing the site's defaults."),
    );
  }
  kids.push(levelPicker());
  kids.push(
    h(
      "p",
      { class: "section-intro" },
      SHOWCASE
        ? "Or switch single capabilities on and off to see what each one adds."
        : "Or fine-tune: switch single capabilities on or off. Nothing changes for Claude until you press Apply.",
    ),
  );
  for (const level of [1, 2, 3, 4, 5, 6, 7]) {
    const caps = state.registry.capabilities.filter((c) => c.level === level);
    if (!caps.length) continue;
    kids.push(
      h(
        "section",
        { class: "level", "aria-labelledby": `lv-${level}` },
        h(
          "div",
          { class: "level-head" },
          h("span", { class: "n" }, `L${level}`),
          h("h2", { id: `lv-${level}` }, state.registry.levels[level]),
        ),
        h("div", { class: "cards" }, ...caps.map(capRow)),
      ),
    );
  }
  panel.replaceChildren(...kids);
}

const LEVEL_LINE = {
  l1: "Claude can search the catalogue, check stock and delivery.",
  l2: "Results show as product cards inside the chat.",
  l3: "Claude follows the store's guides, prompts and size advice.",
  l4: "Shoppers sign in to see orders and saved sizes.",
  l5: "Claude builds a basket and hands over to the store's checkout.",
};

/** The preset whose switches match what the site would run with the draft applied, if any. */
function matchingPreset() {
  return state.registry.presets.find((p) =>
    state.registry.capabilities.every(
      (c) => c.status === "floor" || c.status === "planned" || (p.switches[c.id] ?? false) === wanted(c.id),
    ),
  );
}

function levelPicker() {
  const match = matchingPreset();
  return h(
    "section",
    { class: "levels", "aria-labelledby": "levels-title" },
    h(
      "div",
      { class: "levels-head" },
      h("h2", { id: "levels-title" }, "How far can the assistant go at this store?"),
      h("p", { class: "muted" }, match ? `Now: ${match.name}` : "Now: a custom mix"),
    ),
    h(
      "div",
      { class: "level-steps", role: "radiogroup", "aria-labelledby": "levels-title" },
      ...state.registry.presets.map((p) =>
        h(
          "button",
          {
            type: "button",
            role: "radio",
            class: "level-step",
            "aria-checked": String(match?.id === p.id),
            disabled: !canSwitch(),
            onclick: () => (SHOWCASE ? setLevel(p.id) : stageMany(p.switches, true)),
          },
          h("span", { class: "n" }, p.id.toUpperCase()),
          h("span", { class: "name" }, state.registry.levels[p.level]),
          h("span", { class: "line" }, LEVEL_LINE[p.id] ?? ""),
        ),
      ),
    ),
  );
}

const WHERE = { chat: "In the chat", store: "On the store" };

function showcaseStrip(c) {
  const items = site().showcase?.[c.id] ?? [];
  if (!items.length) return null;
  return h(
    "ul",
    { class: "shots", "aria-label": `Where you'll see ${c.name}` },
    ...items.map((it, i) =>
      h(
        "li",
        {},
        h(
          "button",
          { type: "button", class: `shot${it.image ? "" : " text"}`, onclick: () => openShowcase(c.id, i) },
          it.image
            ? h("img", { src: it.image, alt: "", loading: "lazy", width: "168", height: "105" })
            : h("span", { class: "shot-quote" }, it.prompt ? `“${it.prompt}”` : it.label),
          h("span", { class: "shot-where" }, WHERE[it.where]),
          h("span", { class: "shot-label" }, it.label),
        ),
      ),
    ),
  );
}

function storeLink(it) {
  const base = site().urls.store;
  return base && it.path ? `${base}${it.path}` : "";
}

function openShowcase(capId, index) {
  const c = cap(capId);
  const items = site()?.showcase?.[capId] ?? [];
  if (!c || !items.length) return;
  let i = Math.min(Math.max(index, 0), items.length - 1);
  const dlg = $("showcase");
  const draw = () => {
    const it = items[i];
    const href = storeLink(it);
    const actions = [
      href ? h("a", { class: "btn primary", href, target: "_blank", rel: "noopener" }, "Open on the store ↗") : null,
      it.tool && site().effective.tools.includes(it.tool)
        ? h(
            "button",
            {
              type: "button",
              class: `btn${href ? "" : " primary"}`,
              onclick: () => {
                dlg.close();
                state.tab = "preview";
                state.tryTool = it.tool;
                state.autoRun = true;
                renderTab();
                $("try")?.scrollIntoView({ block: "start" });
              },
            },
            "See what Claude gets",
          )
        : null,
      it.prompt
        ? h("button", { type: "button", class: "btn", onclick: () => copy(it.prompt, "Prompt") }, "Copy prompt")
        : null,
      h("button", { type: "button", class: "btn", onclick: () => copy(location.href, "Link") }, "Copy link"),
    ];
    $("showcase-body").replaceChildren(
      ...[
        h(
          "div",
          { class: "sc-head" },
          h("p", { class: "sc-where" }, `${c.name} · ${WHERE[it.where]}`),
          h("h2", { id: "showcase-title" }, it.label),
        ),
        it.image
          ? h("img", { class: "sc-img", src: it.image, alt: `${it.label}: ${WHERE[it.where].toLowerCase()}` })
          : null,
        it.image && it.where === "chat"
          ? h(
              "p",
              { class: "muted small" },
              "Shot from the local preview host with mock data, not a screenshot of Claude.",
            )
          : null,
        it.prompt ? h("blockquote", { class: "sc-prompt" }, h("span", { class: "muted" }, "Ask: "), it.prompt) : null,
        !effectiveOn(c.id) && c.status !== "floor"
          ? h(
              "p",
              { class: "why" },
              "This capability is off on this site right now, so Claude won't show this until you switch it on.",
            )
          : null,
        it.where === "store" && !href
          ? h("p", { class: "muted small" }, "Store links need STORE_URL (or PUBLIC_URL) set on the server.")
          : null,
        h("div", { class: "sc-actions" }, ...actions),
        items.length > 1
          ? h(
              "div",
              { class: "sc-nav" },
              h(
                "button",
                { type: "button", class: "btn small", disabled: i === 0, onclick: () => step(-1) },
                "← Previous",
              ),
              h("span", { class: "muted" }, `${i + 1} of ${items.length}`),
              h(
                "button",
                {
                  type: "button",
                  class: "btn small",
                  disabled: i === items.length - 1,
                  onclick: () => step(1),
                },
                "Next →",
              ),
            )
          : null,
      ].filter(Boolean),
    );
  };
  function step(d) {
    i += d;
    draw();
  }
  draw();
  writeRoute(capId);
  if (!dlg.open) dlg.showModal();
}

function capRow(c) {
  const r = site().effective.off[c.id];
  const locked =
    c.status === "floor" || c.status === "planned" || r?.kind === "missing-data" || r?.kind === "unavailable";
  const checked = c.status === "floor" ? true : locked ? false : wanted(c.id);
  const why = c.status === "floor" ? null : offReason(c.id);
  const changed = c.id in state.draft;
  const provides = [...(c.provides.tools ?? []), ...(c.provides.prompts?.includes("*") ? ["prompts"] : [])];
  return h(
    "div",
    { class: `cap${changed ? " changed" : ""}${c.status === "planned" ? " planned" : ""}`, id: `cap-${c.id}` },
    h("button", {
      type: "button",
      role: "switch",
      class: `switch${locked ? " locked" : ""}`,
      "aria-checked": String(checked),
      "aria-label": c.name,
      disabled: locked || !canSwitch(),
      onclick: () => stage(c.id, !checked),
    }),
    h(
      "div",
      {},
      h("h3", {}, c.name),
      h("p", {}, c.oneLiner),
      why && !changed ? h("p", { class: "why" }, why) : null,
      showcaseStrip(c),
      h(
        "div",
        { class: "bits" },
        ...c.surfaces.map((sf) =>
          h("span", { class: `chip${sf === "chatgpt" ? " unverified" : ""}` }, SURFACE_LABEL[sf]),
        ),
        ...(state.tech ? provides.map((t) => h("span", { class: "chip code" }, t)) : []),
      ),
    ),
    h(
      "span",
      { class: "tag" },
      c.status === "floor"
        ? "Always on"
        : c.status === "planned"
          ? "Planned"
          : changed
            ? state.draft[c.id]
              ? "Will turn on"
              : "Will turn off"
            : effectiveOn(c.id)
              ? SHOWCASE
                ? "On"
                : "Live"
              : "Off",
    ),
  );
}

async function renderPreview() {
  const s = site();
  const panel = $("panel-preview");
  const targets = [
    ...(SHOWCASE ? [] : [["live", "Live URL"]]),
    ...state.registry.presets.map((p) => [p.id, p.id.toUpperCase()]),
  ];
  const seg = h(
    "div",
    { class: "seg", role: "group", "aria-label": "Connector URL" },
    ...targets.map(([id, label]) =>
      h(
        "button",
        {
          type: "button",
          "aria-pressed": String(state.previewTarget === id),
          onclick: () => {
            state.previewTarget = id;
            renderPreview();
          },
        },
        label,
      ),
    ),
  );
  const url = state.previewTarget === "live" ? s.urls.mcp : s.urls.presets[state.previewTarget];
  const seen = h(
    "div",
    { class: "box" },
    h("h2", {}, "What the assistant sees"),
    h("p", { class: "muted" }, "Loading…"),
  );
  const tryBox = tryPanel(s);
  panel.replaceChildren(
    h(
      "div",
      { class: "row toolbar" },
      seg,
      h(
        "span",
        { class: "row" },
        h("code", {}, url),
        h("button", { class: "btn small", type: "button", onclick: () => copy(url, "URL") }, "Copy"),
      ),
    ),
    h("div", { class: "grid-2" }, seen, tryBox),
  );
  try {
    const q = state.previewTarget === "live" ? "" : `?preset=${state.previewTarget}`;
    const r = await api(`/sites/${s.id}/inspect${q}`);
    const section = (title, items, key, desc) =>
      items.length
        ? [
            h("h3", {}, `${title} (${items.length})`),
            h(
              "ul",
              { class: "list" },
              ...items.map((i) =>
                h("li", {}, h("span", { class: "k" }, i[key]), desc(i) ? h("span", { class: "d" }, desc(i)) : null),
              ),
            ),
          ]
        : [h("h3", {}, `${title} (0)`), h("p", { class: "muted" }, "None.")];
    seen.replaceChildren(
      h("h2", {}, "What the assistant sees"),
      h(
        "p",
        { class: "muted" },
        SHOWCASE
          ? `Read over MCP from this store's ${state.previewTarget.toUpperCase()} connector, exactly as Claude gets it.`
          : "Read live over MCP from this server, exactly as a connector gets it.",
      ),
      ...section("Tools", r.tools, "name", (t) => (t.view ? `${t.title ?? ""} · view ${t.view}` : t.title)),
      ...section("Prompts", r.prompts, "name", (p) => p.title),
      ...section(
        "Resources",
        [...r.resources, ...r.resourceTemplates.map((t) => ({ uri: t.uriTemplate, title: t.title }))],
        "uri",
        (x) => x.title,
      ),
    );
  } catch (e) {
    seen.replaceChildren(h("h2", {}, "What the assistant sees"), h("p", { class: "why" }, e.message));
  }
}

function sampleArgs(tool, s) {
  const { productId, sku } = s.sample;
  return (
    {
      search_products: { query: "waterproof jacket", limit: 3 },
      get_product: { id: productId },
      check_availability: { sku, quantity: 1, ship_to_country: s.markets[0] ?? "GB" },
      get_shipping_options: { sku, ship_to_country: s.markets[0] ?? "GB" },
      recommend_size: { product_id: productId, usual_uk_size: "10" },
      create_basket: { ship_to_country: s.markets[0] ?? "GB" },
    }[tool] ?? {}
  );
}

function tryPanel(s) {
  const tools = SHOWCASE
    ? state.tryTools.filter((t) => (s.levels[state.previewTarget]?.effective.tools ?? []).includes(t))
    : s.effective.tools.filter(
        (t) => !["add_to_basket", "update_basket_line", "get_basket", "start_checkout"].includes(t),
      );
  const select = h("select", { id: "try-tool" }, ...tools.map((t) => h("option", { value: t }, t)));
  const args = h("textarea", { id: "try-args", spellcheck: "false" });
  const out = h("pre", { class: "out", hidden: true });
  const fill = () => (args.value = JSON.stringify(sampleArgs(select.value, s), null, 2));
  select.addEventListener("change", () => {
    state.tryTool = select.value;
    writeRoute(select.value);
    fill();
  });
  if (state.tryTool && tools.includes(state.tryTool)) select.value = state.tryTool;
  fill();
  const run = async () => {
    out.hidden = false;
    out.textContent = "Running…";
    try {
      const r = await api(`/sites/${s.id}/try`, {
        method: "POST",
        body: {
          tool: select.value,
          arguments: JSON.parse(args.value || "{}"),
          ...(SHOWCASE ? { preset: state.previewTarget } : {}),
        },
      });
      const res = r.result;
      out.textContent = res?.isError
        ? (res.content?.[0]?.text ?? "Error")
        : JSON.stringify(res?.structuredContent ?? res, null, 2);
    } catch (e) {
      out.textContent = e.message;
    }
  };
  if (state.tryTool && tools.includes(state.tryTool) && state.autoRun) {
    state.autoRun = false;
    queueMicrotask(run);
  }
  return h(
    "div",
    { class: "box", id: "try" },
    h("h2", {}, "Try a call"),
    h(
      "p",
      { class: "muted mb" },
      SHOWCASE
        ? "Runs a read-only call on this store at the level picked above. In Claude the results show as cards; here you see the data they get."
        : "Runs on the live server with the current switches. In-chat views render in Claude; here you see the data they get.",
    ),
    h("div", { class: "field" }, h("label", { for: "try-tool" }, "Tool"), select),
    h("div", { class: "field" }, h("label", { for: "try-args" }, "Arguments (JSON)"), args),
    h("button", { class: "btn primary", type: "button", onclick: run }, "Run"),
    out,
  );
}

function renderScenes() {
  const s = site();
  const panel = $("panel-scenes");
  if (!s.scenes.length) {
    panel.replaceChildren(h("p", { class: "muted" }, "No scenes yet. Add them to this site's site.json."));
    return;
  }
  panel.replaceChildren(
    ...s.scenes.map((sc) => {
      const presetUrl = s.urls.presets[sc.preset];
      return h(
        "section",
        { class: "box scene" },
        h(
          "div",
          { class: "scene-head" },
          h(
            "div",
            {},
            h("h2", {}, sc.name),
            h("p", { class: "muted" }, `Preset ${sc.preset.toUpperCase()} · connector `, h("code", {}, presetUrl)),
          ),
          h(
            "div",
            { class: "row" },
            h(
              "button",
              { class: "btn small", type: "button", onclick: () => copy(presetUrl, "Connector URL") },
              "Copy connector URL",
            ),
            SHOWCASE
              ? h(
                  "button",
                  {
                    class: "btn small",
                    type: "button",
                    onclick: () => {
                      state.tab = "capabilities";
                      setLevel(sc.preset);
                    },
                  },
                  "Show this level",
                )
              : state.writable
                ? h(
                    "button",
                    { class: "btn small", type: "button", onclick: () => applyPreset(sc.preset) },
                    "Set live URL to this preset",
                  )
                : null,
          ),
        ),
        ...sc.beats.map((b, i) =>
          h(
            "div",
            { class: "beat" },
            h("span", { class: "num" }, String(i + 1).padStart(2, "0")),
            h(
              "div",
              {},
              h("q", {}, b.prompt),
              h("div", { class: "bits" }, h("span", { class: "chip" }, `Shows: ${cap(b.shows)?.name ?? b.shows}`)),
            ),
            b.prompt.startsWith("(")
              ? h("span")
              : h("button", { class: "btn small", type: "button", onclick: () => copy(b.prompt, "Prompt") }, "Copy"),
          ),
        ),
      );
    }),
  );
}

function renderAcross() {
  const caps = state.registry.capabilities;
  const cell = (s, c) => {
    if (s.effective.on.includes(c.id)) return h("span", { class: "state on" }, "On");
    const r = s.effective.off[c.id];
    if (r?.kind === "planned") return h("span", { class: "state na" }, "Planned");
    if (r?.kind === "missing-data" || r?.kind === "unavailable")
      return h("span", { class: "state na", title: r.reason }, "n/a");
    return h("span", { class: "state" }, "Off");
  };
  $("panel-across").replaceChildren(
    h(
      "p",
      { class: "muted mb" },
      "Each capability across every example site: the same capability, a different vertical.",
    ),
    h(
      "div",
      { class: "scroll" },
      h(
        "table",
        { class: "matrix" },
        h(
          "thead",
          {},
          h(
            "tr",
            {},
            h("th", { scope: "col" }, "Capability"),
            ...state.sites.map((s) => h("th", { scope: "col" }, s.name)),
          ),
        ),
        h(
          "tbody",
          {},
          ...caps.map((c) =>
            h(
              "tr",
              {},
              h("th", { scope: "row" }, `L${c.level} · ${c.name}`),
              ...state.sites.map((s) => h("td", { class: "cell" }, cell(s, c))),
            ),
          ),
        ),
      ),
    ),
  );
}

async function renderSite() {
  const s = site();
  const panel = $("panel-site");
  const log = h("ul", { class: "list" }, h("li", {}, h("span", { class: "d" }, "Loading…")));
  panel.replaceChildren(
    h(
      "div",
      { class: "grid-2" },
      h(
        "div",
        { class: "box" },
        h("h2", {}, "Site"),
        h(
          "dl",
          { class: "facts" },
          h("dt", {}, "Store"),
          h("dd", {}, s.storeName),
          h("dt", {}, "Vertical"),
          h("dd", {}, s.vertical),
          h("dt", {}, "About"),
          h("dd", {}, s.summary || "—"),
          h("dt", {}, "Products"),
          h("dd", {}, String(s.items)),
          h("dt", {}, "Markets"),
          h("dd", {}, s.markets.join(", ")),
          h("dt", {}, "Live MCP URL"),
          h("dd", { class: "urls" }, h("code", {}, s.urls.mcp)),
          h("dt", {}, "Preset URLs"),
          h("dd", { class: "urls" }, ...Object.values(s.urls.presets).map((u) => h("div", {}, h("code", {}, u)))),
          h("dt", {}, "Overrides"),
          h(
            "dd",
            {},
            Object.keys(s.overrides).length
              ? Object.entries(s.overrides)
                  .map(([k, v]) => `${k}: ${v ? "on" : "off"}`)
                  .join(", ")
              : "None (site defaults)",
          ),
        ),
        state.writable
          ? h(
              "div",
              { class: "mt" },
              h("button", { class: "btn", type: "button", onclick: resetSite }, "Reset to site defaults"),
            )
          : null,
      ),
      h("div", { class: "box" }, h("h2", {}, "Change log"), log),
    ),
  );
  try {
    const r = await api(`/changes?site=${encodeURIComponent(s.id)}`);
    log.replaceChildren(
      ...(r.changes.length
        ? r.changes.map((c) =>
            h(
              "li",
              {},
              h("span", { class: "k" }, new Date(c.ts).toLocaleString("en-GB")),
              h(
                "span",
                { class: "d" },
                c.action === "preset"
                  ? `Preset ${c.preset?.toUpperCase()}`
                  : c.action === "reset"
                    ? "Reset to defaults"
                    : Object.entries(c.after)
                        .filter(([k, v]) => c.before[k] !== v)
                        .map(([k, v]) => `${k} ${v ? "on" : "off"}`)
                        .join(", ") || "No change",
              ),
            ),
          )
        : [h("li", {}, h("span", { class: "d" }, "No changes yet."))]),
    );
  } catch (e) {
    log.replaceChildren(h("li", {}, h("span", { class: "why" }, e.message)));
  }
}

/* ---------- actions ---------- */

function afterChange(r, what) {
  const i = state.sites.findIndex((s) => s.id === r.site.id);
  state.sites[i] = r.site;
  state.draft = {};
  state.summary = null;
  render();
  toast(`${what}. ${describe(r.summary)}${r.summary.refreshNote ? ` ${r.summary.refreshNote}` : ""}`);
}

async function apply() {
  try {
    afterChange(
      await api(`/sites/${state.id}/switches`, { method: "PUT", body: { switches: state.draft } }),
      "Applied",
    );
  } catch (e) {
    toast(e.message);
  }
}

async function applyPreset(id) {
  if (!id) return;
  try {
    afterChange(
      await api(`/sites/${state.id}/preset/${id}`, { method: "POST", body: {} }),
      `Preset ${id.toUpperCase()} applied`,
    );
  } catch (e) {
    toast(e.message);
  }
}

async function resetSite() {
  if (!confirm("Reset every switch on this site to its defaults?")) return;
  try {
    afterChange(await api(`/sites/${state.id}/reset`, { method: "POST", body: {} }), "Reset");
  } catch (e) {
    toast(e.message);
  }
}

/* ---------- wiring ---------- */

on("apply", "click", apply);
on("discard", "click", () => {
  state.draft = {};
  state.summary = null;
  render();
});
on("copy-mcp", "click", () =>
  copy(
    SHOWCASE ? site().urls.presets[state.level] : site().urls.mcp,
    SHOWCASE
      ? `Connector link for ${state.level.toUpperCase()} copied. In Claude, open Settings, Connectors, Add custom connector, and paste it`
      : "Connector link copied. In Claude, open Settings, Connectors, Add custom connector, and paste it",
  ),
);
on("tech", "change", (e) => {
  state.tech = e.target.checked;
  localStorage.setItem("console.tech", state.tech ? "1" : "0");
  renderTab();
});
on("theme", "click", () => {
  const light = document.documentElement.dataset.theme !== "light";
  setTheme(light ? "light" : "dark");
  localStorage.setItem("console.theme", light ? "light" : "dark");
});
function setTheme(t) {
  if (t === "light") document.documentElement.dataset.theme = "light";
  else delete document.documentElement.dataset.theme;
  $("theme").setAttribute("aria-pressed", String(t === "light"));
  $("theme-label").textContent = t === "light" ? "Dark mode" : "Light mode";
}
setTheme(localStorage.getItem("console.theme") === "light" ? "light" : "dark");
if ($("tech")) $("tech").checked = state.tech;
on("sign-out", "click", async () => {
  try {
    const res = await fetch("/console/sign-out", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    const data = await res.json().catch(() => ({}));
    location.assign(data.next || "/console/sign-in");
  } catch (e) {
    toast(e.message);
  }
});
on("new-site", "click", () => $("new-site-dialog").showModal());
$("showcase").addEventListener("close", () => {
  if (state.tab === "capabilities") writeRoute();
});
$("showcase-close").addEventListener("click", () => $("showcase").close());
$("showcase").addEventListener("click", (e) => {
  if (e.target === $("showcase")) $("showcase").close();
});

const tabs = ["capabilities", "preview", "scenes", "across", "site"].filter((t) => $(`tab-${t}`));
for (const t of tabs) {
  $(`tab-${t}`).addEventListener("click", () => {
    if (t !== "preview") state.tryTool = undefined;
    state.tab = t;
    renderTab();
  });
  $(`tab-${t}`).addEventListener("keydown", (e) => {
    const i = tabs.indexOf(t);
    const next =
      e.key === "ArrowRight"
        ? tabs[(i + 1) % tabs.length]
        : e.key === "ArrowLeft"
          ? tabs[(i + tabs.length - 1) % tabs.length]
          : null;
    if (!next) return;
    state.tab = next;
    renderTab();
    $(`tab-${next}`).focus();
  });
}

// ⌘K / Ctrl+K: jump to a site.
const dlg = $("switcher");
const input = $("switcher-input");
let active = 0;
function renderSwitcher() {
  const q = input.value.toLowerCase();
  const matches = state.sites.filter((s) => `${s.name} ${s.vertical}`.toLowerCase().includes(q));
  active = Math.min(active, Math.max(matches.length - 1, 0));
  $("switcher-list").replaceChildren(
    ...matches.map((s, i) =>
      h(
        "div",
        {
          role: "option",
          "aria-selected": String(i === active),
          onclick: () => {
            dlg.close();
            selectSite(s.id);
          },
        },
        `${s.name} · ${s.vertical}`,
      ),
    ),
  );
  return matches;
}
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    input.value = "";
    active = 0;
    renderSwitcher();
    dlg.showModal();
    input.focus();
  }
});
input.addEventListener("input", renderSwitcher);
input.addEventListener("keydown", (e) => {
  const m = renderSwitcher();
  if (e.key === "ArrowDown") active = Math.min(active + 1, m.length - 1);
  else if (e.key === "ArrowUp") active = Math.max(active - 1, 0);
  else if (e.key === "Enter" && m[active]) {
    dlg.close();
    selectSite(m[active].id);
    return;
  } else return;
  e.preventDefault();
  renderSwitcher();
});

/* ---------- the subtle site switcher: the site's name in the header opens a small menu ---------- */

function renderSiteSwitch(s) {
  const title = $("site-name");
  if (state.sites.length < 2) {
    title.textContent = s.name;
    return;
  }
  const button = h(
    "button",
    {
      type: "button",
      class: "site-switch",
      id: "site-switch",
      "aria-haspopup": "menu",
      "aria-expanded": "false",
      "aria-controls": "site-menu",
      "aria-label": `${s.name}. Switch site`,
      onclick: () => toggleSiteMenu(),
      onkeydown: (e) => {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          toggleSiteMenu(true);
        }
      },
    },
    h("span", {}, s.name),
    h("span", { class: "chev", "aria-hidden": "true" }, "⌄"),
  );
  const menu = h(
    "div",
    { class: "site-menu", id: "site-menu", role: "menu", "aria-label": "Switch site", hidden: true },
    ...state.sites.map((x) =>
      h(
        "button",
        {
          type: "button",
          role: "menuitemradio",
          class: "site-item",
          "aria-checked": String(x.id === s.id),
          tabindex: "-1",
          onclick: () => {
            toggleSiteMenu(false);
            selectSite(x.id);
            $("site-switch")?.focus();
          },
        },
        h("span", { class: "name" }, x.name),
        h("span", { class: "sub" }, x.vertical),
      ),
    ),
  );
  menu.addEventListener("keydown", (e) => {
    const items = [...menu.querySelectorAll("button")];
    const i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
    } else if (e.key === "Escape" || e.key === "Tab") {
      toggleSiteMenu(false);
      if (e.key === "Escape") $("site-switch")?.focus();
    }
  });
  title.replaceChildren(button, menu);
}

function toggleSiteMenu(open) {
  const menu = $("site-menu");
  const button = $("site-switch");
  if (!menu || !button) return;
  const show = open ?? menu.hidden;
  menu.hidden = !show;
  button.setAttribute("aria-expanded", String(show));
  if (show) (menu.querySelector('[aria-checked="true"]') ?? menu.querySelector("button"))?.focus();
}

document.addEventListener("click", (e) => {
  const menu = $("site-menu");
  if (menu && !menu.hidden && !e.target.closest?.("#site-menu, #site-switch")) toggleSiteMenu(false);
});

load().catch((e) => {
  $("site-name").textContent = "Can't reach the admin API";
  $("site-vertical").textContent = e.message;
});
