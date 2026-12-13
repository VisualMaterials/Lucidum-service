// Demo console (specs/demo-console, DC3). Plain ES module, no framework, no dependencies.
// Talks only to the admin API on the same origin. All text goes in through textContent.

const API = "/admin/api";
const $ = (id) => document.getElementById(id);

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
    toast(`${label} copied`);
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
  const fromHash = decodeURIComponent(location.hash.slice(1));
  state.id = [keepId, fromHash, state.id].find((x) => x && state.sites.some((s) => s.id === x)) || state.sites[0]?.id;
  render();
}

function selectSite(id) {
  if (id === state.id) return;
  if (Object.keys(state.draft).length && !confirm("Discard the changes you haven't applied?")) return;
  state.id = id;
  state.draft = {};
  state.summary = null;
  history.replaceState(null, "", `#${encodeURIComponent(id)}`);
  render();
}

/* ---------- rendering ---------- */

function render() {
  renderRail();
  renderHead();
  renderPending();
  renderTab();
}

function renderRail() {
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
  $("site-name").textContent = s.name;
  $("site-vertical").textContent = `${s.vertical} · ${s.items} products · ${s.markets.join(", ")}`;
  document.title = `${s.name} · Demo console`;
  // Northfield's store is the root of the deployed app; other stores come with DC4 under /s/<id>/.
  const storeUrl = s.isRoot ? s.urls.mcp.replace(/\/s\/[^/]+\/mcp$/, "/") : s.urls.mcp.replace(/mcp$/, "");
  $("open-store").href = storeUrl.startsWith("/") ? storeUrl : storeUrl;
  const sel = $("preset");
  sel.replaceChildren(
    h("option", { value: "" }, "Apply a preset…"),
    ...state.registry.presets.map((p) => h("option", { value: p.id }, p.name)),
  );
  sel.disabled = !state.writable;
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

async function stage(id, value) {
  const s = site();
  const current = id in s.switches ? s.switches[id] : cap(id).status !== "planned";
  if (value === current) delete state.draft[id];
  else state.draft[id] = value;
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
  const n = Object.keys(state.draft).length;
  $("pending").hidden = n === 0;
  if (n) $("pending-text").textContent = describe(state.summary);
}

function renderTab() {
  for (const t of ["capabilities", "preview", "scenes", "across", "site"]) {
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
  if (!state.writable) {
    kids.push(
      h("p", { class: "note" }, "Switches are read-only on this server (no state file). Showing the site's defaults."),
    );
  }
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
    { class: `cap${changed ? " changed" : ""}${c.status === "planned" ? " planned" : ""}` },
    h("button", {
      type: "button",
      role: "switch",
      class: `switch${locked ? " locked" : ""}`,
      "aria-checked": String(checked),
      "aria-label": c.name,
      disabled: locked || !state.writable,
      onclick: () => stage(c.id, !checked),
    }),
    h(
      "div",
      {},
      h("h3", {}, c.name),
      h("p", {}, c.oneLiner),
      why && !changed ? h("p", { class: "why" }, why) : null,
      h(
        "div",
        { class: "bits" },
        ...c.surfaces.map((sf) =>
          h("span", { class: `chip${sf === "chatgpt" ? " unverified" : ""}` }, SURFACE_LABEL[sf]),
        ),
        ...provides.slice(0, 6).map((t) => h("span", { class: "chip code" }, t)),
        provides.length > 6 ? h("span", { class: "chip" }, `+${provides.length - 6} more`) : null,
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
              ? "Live"
              : "Off",
    ),
  );
}

async function renderPreview() {
  const s = site();
  const panel = $("panel-preview");
  const targets = [["live", "Live URL"], ...state.registry.presets.map((p) => [p.id, p.id.toUpperCase()])];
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
      h("p", { class: "muted" }, "Read live over MCP from this server, exactly as a connector gets it."),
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
  const tools = s.effective.tools.filter(
    (t) => !["add_to_basket", "update_basket_line", "get_basket", "start_checkout"].includes(t),
  );
  const select = h("select", { id: "try-tool" }, ...tools.map((t) => h("option", { value: t }, t)));
  const args = h("textarea", { id: "try-args", spellcheck: "false" });
  const out = h("pre", { class: "out", hidden: true });
  const fill = () => (args.value = JSON.stringify(sampleArgs(select.value, s), null, 2));
  select.addEventListener("change", fill);
  fill();
  const run = async () => {
    out.hidden = false;
    out.textContent = "Running…";
    try {
      const r = await api(`/sites/${s.id}/try`, {
        method: "POST",
        body: { tool: select.value, arguments: JSON.parse(args.value || "{}") },
      });
      const res = r.result;
      out.textContent = res?.isError
        ? (res.content?.[0]?.text ?? "Error")
        : JSON.stringify(res?.structuredContent ?? res, null, 2);
    } catch (e) {
      out.textContent = e.message;
    }
  };
  return h(
    "div",
    { class: "box" },
    h("h2", {}, "Try a call"),
    h(
      "p",
      { class: "muted mb" },
      "Runs on the live server with the current switches. In-chat views render in Claude; here you see the data they get.",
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
            state.writable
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

$("apply").addEventListener("click", apply);
$("discard").addEventListener("click", () => {
  state.draft = {};
  state.summary = null;
  render();
});
$("preset").addEventListener("change", (e) => {
  const v = e.target.value;
  e.target.value = "";
  applyPreset(v);
});
$("copy-mcp").addEventListener("click", () => copy(site().urls.mcp, "MCP URL"));
$("new-site").addEventListener("click", () => $("new-site-dialog").showModal());

const tabs = ["capabilities", "preview", "scenes", "across", "site"];
for (const t of tabs) {
  $(`tab-${t}`).addEventListener("click", () => {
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

load().catch((e) => {
  $("site-name").textContent = "Can't reach the admin API";
  $("site-vertical").textContent = e.message;
});
