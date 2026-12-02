// Northfield stage 2 prototype: the shop page, with the contour map lifting into a real-time fell and the weather coming in.
// three.js is self-hosted in ./vendor (no CDN, no inline script), so the page runs under a strict CSP.
// Product data comes from data.json, which build-data.ts writes from the real catalogue.
import * as THREE from "./vendor/three.module.js";
import "./try-mcp.js";

const $ = (id) => document.getElementById(id);
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const capture = new URLSearchParams(location.search).has("capture");

// ---------- small DOM helper: text is always set with textContent, never parsed as HTML ----------
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else n.setAttribute(k, v);
  }
  for (const k of kids) if (k) n.append(k);
  return n;
}
const STOCK = { in: ["In stock", "in"], low: ["Low stock", "low"], out: ["Out of stock", "out-s"] };
const CURRENCY = { GB: "GBP", IE: "EUR", DE: "EUR", FR: "EUR", US: "USD" };
let currency = "GBP";
const priced = [];
const priceEl = (item, cls = "") => {
  const s = el("span", { class: cls, text: item.prices[currency] ?? "" });
  priced.push([s, item]);
  return s;
};

// ---------- the shop: header, key, inset, product row, range ----------
async function buildShop() {
  const data = await (await fetch("data.json")).json();
  const cats = $("cats");
  const drawer = $("drawer");
  for (const c of data.categories) {
    cats.append(el("a", { href: "#range", text: c.name }));
    drawer.append(el("a", { href: "#range" }, c.name, el("span", { text: `${c.count}` })));
  }
  drawer.append(el("a", { href: "#assistant", text: "Ask your assistant" }));

  const key = $("key");
  key.append(
    el("div", { class: "k-h" }, el("span", { text: "The range" }), el("span", { text: `${data.total} pieces` })),
  );
  for (const c of data.categories) {
    key.append(el("a", { href: "#range" }, c.name, el("span", { text: `${c.count}` })));
  }

  const byId = Object.fromEntries(data.photographed.map((p) => [p.id, p]));
  const lead = byId["nf-001"];
  if (lead) {
    const [st, sc] = STOCK[lead.stock];
    const sizes = el("div", { class: "sizes", "aria-label": "Sizes" });
    for (const z of lead.sizes) sizes.append(el("span", { class: z.stock === "out" ? "out" : "", text: z.label }));
    $("inset").append(
      img(lead, "(min-width: 760px) 252px, 128px"),
      el(
        "figcaption",
        {},
        el("span", { class: "t", text: lead.title }),
        el("span", { class: "row" }, priceEl(lead), el("span", { class: `st ${sc}`, text: st })),
        sizes,
        el("a", { href: `#p-${lead.id}`, text: "See the jacket" }),
        el("button", { class: "ask-it", type: "button", "data-try": "size" }, sigIcon(), "Ask an assistant about it"),
      ),
    );
  }

  const order = ["nf-005", "nf-001", "nf-010"].map((id) => byId[id]).filter(Boolean);
  const grid = $("season-grid");
  const [big, ...rest] = order;
  if (big) grid.append(tile(big, true));
  const intro = el(
    "div",
    { class: "intro" },
    el("h2", { id: "season-h", text: "Photographed this season" }),
    el("p", {
      text: "The first pieces through the studio. The rest of the range follows, and until then their pages say so.",
    }),
    el("a", { href: "#range", text: `Search all ${data.total} pieces` }),
  );
  const smalls = el("div", { class: "smalls" });
  for (const p of rest) smalls.append(tile(p, false));
  intro.append(smalls);
  grid.append(intro);

  $("range-p").textContent = `${data.total} pieces, each with its weight, rating and delivery stated. Nothing vague.`;
  const list = $("range-list");
  for (const c of data.categories) {
    list.append(
      el(
        "li",
        {},
        el(
          "a",
          { href: "#range" },
          el("span", { class: "n", text: c.name }),
          el("span", { class: "c", text: `${c.count} ${c.count === 1 ? "piece" : "pieces"}` }),
        ),
      ),
    );
  }

  $("market").addEventListener("change", (e) => {
    currency = CURRENCY[e.target.value] ?? "GBP";
    for (const [s, item] of priced) s.textContent = item.prices[currency] ?? "";
  });
  const menu = $("menu");
  menu.addEventListener("click", () => {
    const open = menu.getAttribute("aria-expanded") !== "true";
    menu.setAttribute("aria-expanded", String(open));
    drawer.hidden = !open;
  });
}
function sigIcon() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("class", "sig");
  svg.setAttribute("aria-hidden", "true");
  const c = document.createElementNS(ns, "circle");
  for (const [k, v] of Object.entries({ cx: 4, cy: 15, r: 2, fill: "currentColor" })) c.setAttribute(k, v);
  const path = document.createElementNS(ns, "path");
  for (const [k, v] of Object.entries({
    d: "M4 9a6 6 0 0 1 6 6M4 4a11 11 0 0 1 11 11",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": 1.7,
  }))
    path.setAttribute(k, v);
  svg.append(c, path);
  return svg;
}
function img(p, sizes) {
  return el("img", {
    src: `photos/${p.id}-640.webp`,
    srcset: `photos/${p.id}-640.webp 640w, photos/${p.id}-1080.webp 1080w`,
    sizes,
    width: "640",
    height: "800",
    alt: p.alt,
    loading: "lazy",
    decoding: "async",
  });
}
function tile(p, isBig) {
  const [st, sc] = STOCK[p.stock];
  return el(
    "a",
    { class: `tile${isBig ? " big" : ""}`, href: `#p-${p.id}`, id: `p-${p.id}` },
    img(p, isBig ? "(min-width: 760px) 48vw, 92vw" : "(min-width: 760px) 22vw, 46vw"),
    el(
      "span",
      { class: "cap" },
      el("span", { class: "n", text: p.title }),
      el("span", { class: "meta" }, priceEl(p), el("span", { class: sc, text: st })),
    ),
  );
}
buildShop().catch(() => {
  $("season-grid").append(el("p", { text: "The product list couldn't load. Run build-data.ts to create data.json." }));
});

// ---------- terrain: seeded, the same idea as the stage 1 SVG contours ----------
function rng(seed) {
  let s = seed % 2147483647 || 7;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}
const rand = rng(2134);
const perm = Array.from({ length: 256 }, (_, i) => i).sort(() => rand() - 0.5);
const P = [...perm, ...perm];
const grad = (h) => (h & 1 ? 1 : -1) * ((h >> 1) & 1 ? 0.6 : 1);
function vnoise(x, y) {
  const xi = Math.floor(x) & 255;
  const yi = Math.floor(y) & 255;
  const xf = x - Math.floor(x);
  const yf = y - Math.floor(y);
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = grad(P[P[xi] + yi]);
  const b = grad(P[P[xi + 1] + yi]);
  const c = grad(P[P[xi] + yi + 1]);
  const d = grad(P[P[xi + 1] + yi + 1]);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 0.5 + 0.5;
}
function fbm(x, y, o = 6) {
  let f = 0;
  let amp = 0.5;
  let fr = 1;
  for (let i = 0; i < o; i++) {
    f += amp * vnoise(x * fr, y * fr);
    fr *= 2.03;
    amp *= 0.5;
  }
  return f;
}
const W = 240;
const D = 192;
const NX = 320;
const NZ = 256;
function heightAt(u, v) {
  const a = 0.55;
  const ru = u * Math.cos(a) - v * Math.sin(a);
  const rv = u * Math.sin(a) + v * Math.cos(a);
  const ridge = Math.exp(-((ru - 0.08) ** 2) / 0.3 - (rv + 0.02) ** 2 / 0.06);
  const shoulder = 0.62 * Math.exp(-((u + 0.5) ** 2 + (v - 0.38) ** 2) / 0.055);
  const knott = 0.42 * Math.exp(-((u - 0.6) ** 2 + (v + 0.42) ** 2) / 0.03);
  const n = fbm(u * 2.4 + 7, v * 2.4 + 3);
  const r = 1 - Math.abs(fbm(u * 3.1 + 11, v * 3.1) * 2 - 1);
  let h = ridge * 0.78 + shoulder * 0.45 + knott + (n - 0.5) * 0.22 + r * r * 0.18 * (ridge + shoulder);
  h += 0.1 * Math.max(0, ridge - 0.35) * Math.max(0, -rv) * 3; // a crag on the north-east face
  const e = Math.min(1, Math.hypot(u * 0.92, v * 1.05));
  const q = Math.max(0, (e - 0.6) / 0.4);
  const fall = 1 - q * q * (3 - 2 * q);
  return Math.max(0, (h + 0.035 * fbm(u * 7, v * 7)) * fall);
}
const H = new Float32Array(NX * NZ);
let hmax = 0;
let peak = 0;
for (let j = 0; j < NZ; j++) {
  for (let i = 0; i < NX; i++) {
    const h = heightAt((i / (NX - 1)) * 2 - 1, ((j / (NZ - 1)) * 2 - 1) * (D / W));
    H[j * NX + i] = h;
    if (h > hmax) {
      hmax = h;
      peak = j * NX + i;
    }
  }
}
for (let k = 0; k < H.length; k++) H[k] /= hmax;
const at = (i, j) => H[Math.min(NZ - 1, Math.max(0, j)) * NX + Math.min(NX - 1, Math.max(0, i))];

const pos = new Float32Array(NX * NZ * 3);
const hA = new Float32Array(NX * NZ);
const gA = new Float32Array(NX * NZ * 2);
const aoA = new Float32Array(NX * NZ);
const dx = W / (NX - 1);
const dz = D / (NZ - 1);
for (let j = 0; j < NZ; j++) {
  for (let i = 0; i < NX; i++) {
    const k = j * NX + i;
    pos.set([i * dx - W / 2, 0, j * dz - D / 2], k * 3);
    hA[k] = H[k];
    gA.set([(at(i + 1, j) - at(i - 1, j)) / (2 * dx), (at(i, j + 1) - at(i, j - 1)) / (2 * dz)], k * 2);
    // ambient occlusion from curvature: hollows sit below their neighbourhood
    let sum = 0;
    let cnt = 0;
    for (let r = 2; r <= 8; r += 3) {
      for (const [a, b] of [
        [r, 0],
        [-r, 0],
        [0, r],
        [0, -r],
        [r, r],
        [-r, -r],
        [r, -r],
        [-r, r],
      ]) {
        sum += at(i + a, j + b);
        cnt++;
      }
    }
    aoA[k] = Math.min(1, Math.max(0.55, 1 - (sum / cnt - H[k]) * 9));
  }
}
const idx = new Uint32Array((NX - 1) * (NZ - 1) * 6);
let w = 0;
for (let j = 0; j < NZ - 1; j++) {
  for (let i = 0; i < NX - 1; i++) {
    const a = j * NX + i;
    idx.set([a, a + NX, a + 1, a + 1, a + NX, a + NX + 1], w);
    w += 6;
  }
}
const terrainGeo = new THREE.BufferGeometry();
terrainGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
terrainGeo.setAttribute("aH", new THREE.BufferAttribute(hA, 1));
terrainGeo.setAttribute("aG", new THREE.BufferAttribute(gA, 2));
terrainGeo.setAttribute("aAO", new THREE.BufferAttribute(aoA, 1));
terrainGeo.setIndex(new THREE.BufferAttribute(idx, 1));

const RELIEF = 48;
const peakPos = new THREE.Vector3(pos[peak * 3], RELIEF, pos[peak * 3 + 2]);
const SUMMIT_M = Math.round(640 + 80); // the same metres scale the contour shader uses

// ---------- shared GLSL: 2D/3D value noise and the weather volume ----------
const NOISE = /* glsl */ `
float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
  return mix(mix(h12(i), h12(i+vec2(1,0)), u.x), mix(h12(i+vec2(0,1)), h12(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float f = 0., a = .5; for (int i = 0; i < 5; i++){ f += a*vn(p); p = p*2.03 + 17.1; a *= .5; } return f; }
float h13(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(h13(i), h13(i+vec3(1,0,0)), f.x), mix(h13(i+vec3(0,1,0)), h13(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(h13(i+vec3(0,0,1)), h13(i+vec3(1,0,1)), f.x), mix(h13(i+vec3(0,1,1)), h13(i+vec3(1,1,1)), f.x), f.y), f.z); }
float fbm3(vec3 p){ return .55*vn3(p) + .3*vn3(p*2.07 + 17.) + .15*vn3(p*4.11 + 31.); }
float ign(vec2 c){ return fract(52.9829189 * fract(dot(c, vec2(.06711056, .00583715)))); }`;

const VOLUME = /* glsl */ `
uniform vec3 uFog, uSun; uniform vec2 uWind;
uniform float uTime, uLift, uHaze, uCloudDen, uCloudBase, uCloudTop, uMist, uShaft;
float density(vec3 p){
  vec3 drift = vec3(uWind.x, 0., uWind.y) * uTime;
  vec3 q = p * .016 + drift * .03;
  float band = smoothstep(uCloudBase, uCloudBase + 9., p.y) * (1. - smoothstep(uCloudTop - 12., uCloudTop, p.y));
  float cloud = band * smoothstep(.38, .7, fbm3(q)) * uCloudDen;
  float mist = uMist * exp(-max(p.y - 1., 0.) / 5.5) * smoothstep(.3, .72, fbm3(q * 2.4 + 5.));
  float below = 1. - smoothstep(uCloudBase - 6., uCloudBase + 4., p.y);
  float shaft = uShaft * below * smoothstep(.48, .78, vn3(vec3(p.x * .011, p.y * .0015, p.z * .011) + drift * .012));
  return uHaze + cloud + mist + shaft;
}
// haze is exact (uniform density); cloud, valley mist and rain shafts are marched only inside the slab they live in
vec4 weather(vec3 ro, vec3 rd, float tmax, float jitter){
  float Th = exp(-uHaze * tmax * uLift);
  vec3 L = uFog * (1. - Th);
  float top = max(uCloudTop, 34.);
  float ta = (-2. - ro.y) / rd.y, tb = (top - ro.y) / rd.y;
  float t0 = max(min(ta, tb), 0.), t1 = min(max(ta, tb), tmax);
  if (abs(rd.y) < 1e-4) { t0 = 0.; t1 = (ro.y < top) ? tmax : 0.; }
  float T = 1.;
  if (t1 > t0 && uLift > .01) {
    const int N = 20;
    float dt = (t1 - t0) / float(N);
    float t = t0 + dt * jitter;
    vec3 sun = normalize(uSun);
    float glow = pow(max(dot(rd, sun), 0.), 6.);
    vec3 acc = vec3(0.);
    for (int i = 0; i < N; i++){
      vec3 p = ro + rd * t;
      float d = (density(p) - uHaze) * dt * uLift;
      float hgt = clamp((p.y - uCloudBase) / max(uCloudTop - uCloudBase, 1.), 0., 1.);
      vec3 sc = mix(uFog * .9, vec3(.965, .97, .965), hgt * .7) + vec3(.06 * glow);
      float a = 1. - exp(-d);
      acc += T * a * sc; T *= 1. - a;
      t += dt;
      if (T < .02) break;
    }
    L = L * T + acc * sqrt(Th);
  }
  return vec4(L, T * Th);
}`;

const VU = {
  uFog: { value: new THREE.Color("#EEF1EB") },
  uSun: { value: new THREE.Vector3(0.55, 0.75, 0.35) },
  uWind: { value: new THREE.Vector2(1, 0.4) },
  uTime: { value: 0 },
  uLift: { value: 0 },
  uHaze: { value: 0.0008 },
  uCloudDen: { value: 0 },
  uCloudBase: { value: 70 },
  uCloudTop: { value: 100 },
  uMist: { value: 0 },
  uShaft: { value: 0 },
};
const TU = {
  ...VU,
  uDraw: { value: 0 },
  uPaper: { value: new THREE.Color("#EEF1EB") },
  uContour: { value: new THREE.Color("#9C6B3C") },
  uSnowCol: { value: new THREE.Color("#F7F8F4") },
  uLight: { value: 1 },
  uWet: { value: 0 },
  uSnow: { value: 0 },
  uShadow: { value: 0.3 },
};
const R = RELIEF.toFixed(1);
const terrainMat = new THREE.ShaderMaterial({
  uniforms: TU,
  vertexShader: /* glsl */ `
    attribute float aH; attribute vec2 aG; attribute float aAO;
    uniform float uLift;
    varying float vH; varying float vAO; varying vec3 vN; varying vec3 vW;
    void main(){
      vec3 p = position; p.y = aH * ${R} * uLift;
      vN = normalize(vec3(-aG.x * ${R} * uLift, 1., -aG.y * ${R} * uLift));
      vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; vH = aH; vAO = aAO;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uDraw, uLight, uWet, uSnow, uShadow;
    uniform vec3 uPaper, uContour, uSnowCol;
    varying float vH; varying float vAO; varying vec3 vN; varying vec3 vW;
    ${NOISE}
    ${VOLUME}
    void main(){
      float elev = vH * 640. + 80.;
      // contour lines, 25 m interval with a heavier index line every 125 m, drawn in from the valley up
      float f = elev / 25.;
      float d = abs(fract(f - .5) - .5) / max(fwidth(f), 1e-4);
      float isIndex = 1. - step(.5, abs(mod(floor(f + .5), 5.)));
      float lw = mix(.55, 1.25, isIndex);
      float line = (1. - smoothstep(lw - .5, lw + .6, d)) * (1. - smoothstep(uDraw * 800. - 70., uDraw * 800., elev));

      vec3 n0 = normalize(vN);
      float steep = smoothstep(.22, .62, 1. - n0.y);
      // fine relief: grass ripples on gentle ground, broken rock on steep ground
      vec2 q = vW.xz * .42;
      float d0 = fbm(q), dX = fbm(q + vec2(.22, 0.)), dZ = fbm(q + vec2(0., .22));
      vec3 n = normalize(n0 + vec3(d0 - dX, 0., d0 - dZ) * mix(.7, 2.6, steep) * uLift);

      float hn = fbm(vW.xz * .045);
      vec3 grass = vec3(.80, .835, .765), heath = vec3(.815, .79, .76), rock = vec3(.765, .775, .77);
      vec3 terr = mix(grass, heath, smoothstep(.42, .66, vH + (hn - .5) * .35));
      terr = mix(terr, rock * (.92 + .16 * d0), steep);
      vec3 alb = mix(uPaper, terr, .72);

      vec3 sun = normalize(uSun);
      float dif = max(dot(n, sun), 0.);
      vec3 amb = mix(vec3(.6, .62, .6), vec3(.8, .84, .86), n.y * .5 + .5);
      float cs = smoothstep(.45, .7, fbm(vW.xz * .016 + uWind * uTime * .03));
      vec3 lit = alb * (amb * .62 + dif * .58 * uLight * (1. - cs * uShadow)) * mix(1., vAO, .9) * 1.1;
      lit *= mix(1., .82, uWet);
      vec3 v = normalize(cameraPosition - vW);
      float spec = pow(max(dot(n, normalize(v + sun)), 0.), 48.) * (.04 + .96 * pow(1. - max(dot(n, v), 0.), 5.));
      lit += spec * uWet * .35;
      float sn = smoothstep(330., 400., elev + (fbm(vW.xz * .09) - .5) * 120.) * smoothstep(.45, .8, n0.y) * uSnow;
      lit = mix(lit, uSnowCol * (.82 + .2 * dif), sn);

      vec3 col = mix(uPaper, lit, uLift);
      col = mix(col, uContour * mix(1., .86, uWet), line * mix(.92, .5, sn));

      float dist = length(vW - cameraPosition);
      vec4 wv = weather(cameraPosition, (vW - cameraPosition) / dist, dist, ign(gl_FragCoord.xy));
      col = col * wv.a + wv.rgb;
      float edge = smoothstep(.78, 1., max(abs(vW.x) / ${(W / 2).toFixed(1)}, abs(vW.z) / ${(D / 2).toFixed(1)}));
      col = mix(col, uFog, edge);
      col += (ign(gl_FragCoord.xy + 7.) - .5) / 255.;
      gl_FragColor = vec4(col, 1.);
    }`,
});
const terrain = new THREE.Mesh(terrainGeo, terrainMat);

// sky: drawn after the terrain with a depth test, so the weather march only runs where sky shows
const SU = { ...VU, uDark: { value: 0 } };
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(800, 32, 16),
  new THREE.ShaderMaterial({
    uniforms: SU,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader:
      "varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }",
    fragmentShader: /* glsl */ `
      uniform float uDark; varying vec3 vD;
      ${NOISE}
      ${VOLUME}
      void main(){
        vec3 rd = normalize(vD);
        float up = smoothstep(-.02, .5, rd.y);
        vec3 col = mix(uFog, uFog * vec3(.7, .75, .77), up * uDark);
        col += vec3(.05) * pow(max(dot(rd, normalize(uSun)), 0.), 12.) * (1. - uDark);
        vec4 wv = weather(cameraPosition, rd, 520., ign(gl_FragCoord.xy));
        col = col * wv.a + wv.rgb;
        col += (ign(gl_FragCoord.xy + 3.) - .5) / 255.;
        gl_FragColor = vec4(col, 1.);
      }`,
  }),
);
sky.renderOrder = 1;

// ---------- precipitation: camera-facing streaks and flakes ----------
function precip(n, snow) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0]), 3),
  );
  g.setIndex([0, 1, 2, 2, 1, 3]);
  const seed = new Float32Array(n * 3);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 3));
  g.instanceCount = n;
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uTime: VU.uTime,
      uAmount: { value: 0 },
      uCenter: { value: new THREE.Vector3() },
      uBox: { value: new THREE.Vector3(110, 80, 110) },
      uWindV: { value: new THREE.Vector3(-14, 0, 6) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime, uAmount; uniform vec3 uCenter, uBox, uWindV;
      varying vec2 vUv; varying float vA; varying float vNear;
      void main(){
        float sp = ${snow ? ".7 + .6" : ".85 + .3"} * fract(aSeed.y * 7.13);
        vec3 vel = ${snow ? "vec3(uWindV.x * .3, -6.5, uWindV.z * .3)" : "vec3(uWindV.x, -58., uWindV.z)"} * sp;
        vec3 p = mod(aSeed * uBox + vel * uTime, uBox) - uBox * .5 + uCenter;
        ${
          snow
            ? `p.x += sin(uTime * 1.2 + aSeed.z * 40.) * 1.2; p.z += cos(uTime * .9 + aSeed.x * 40.) * 1.2;
               vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
               vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
               float size = .08 + .16 * fract(aSeed.z * 9.1);
               vec3 wp = p + (right * position.x + up * (position.y - .5)) * size;`
            : `vec3 dir = normalize(vel);
               vec3 side = normalize(cross(dir, normalize(cameraPosition - p)));
               float len = length(vel) * .045;
               float wid = .05 + .06 * fract(aSeed.z * 5.3);
               vec3 wp = p - dir * len * position.y + side * wid * position.x;`
        }
        vec4 mv = viewMatrix * vec4(wp, 1.);
        vNear = smoothstep(-24., -4., mv.z);
        vA = step(fract(aSeed.x * 13.7 + aSeed.z * 3.1), uAmount) * smoothstep(-2.5, -9., mv.z) * (1. - smoothstep(90., 200., -mv.z));
        vUv = position.xy;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: snow
      ? /* glsl */ `varying vec2 vUv; varying float vA; varying float vNear;
        void main(){ float r = length(vec2(vUv.x, vUv.y - .5)) * 2.; float e = mix(.25, .75, vNear);
          gl_FragColor = vec4(vec3(.985), vA * (1. - smoothstep(1. - e, 1., r)) * mix(.95, .5, vNear)); }`
      : /* glsl */ `varying vec2 vUv; varying float vA; varying float vNear;
        void main(){ float across = 1. - pow(abs(vUv.x * 2.), 2.); float along = pow(1. - vUv.y, .7) * smoothstep(0., .1, vUv.y);
          gl_FragColor = vec4(mix(vec3(.26, .32, .34), vec3(.9, .93, .94), vNear), vA * across * along * mix(.66, .45, vNear)); }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}
const phone = innerWidth < 760;
const rain = precip(phone ? 6000 : 18000, false);
const snow = precip(phone ? 3000 : 7000, true);

// ---------- renderer, with a plain fallback if WebGL isn't available ----------
const canvas = $("gl");
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch {
  document.documentElement.classList.add("nogl");
}
const MAX_DPR = phone ? 1.5 : 2;
let dpr = Math.min(devicePixelRatio, MAX_DPR);
renderer?.setPixelRatio(dpr);
const scene = new THREE.Scene();
scene.add(terrain, sky, rain, snow);
const camera = new THREE.PerspectiveCamera(32, 1, 1, 1800);

// ---------- conditions ----------
const C = {
  clear: {
    fog: "#EEF1EB",
    haze: 0.0008,
    cloud: 0,
    base: 74,
    top: 100,
    mist: 0,
    shaft: 0,
    dark: 0.05,
    rain: 0,
    snowfall: 0,
    wet: 0,
    snow: 0,
    shadow: 0.3,
    sun: [0.55, 0.75, 0.35],
    light: 1.05,
  },
  rain: {
    fog: "#C4CCC8",
    haze: 0.0017,
    cloud: 0.05,
    base: 54,
    top: 88,
    mist: 0.007,
    shaft: 0.01,
    dark: 0.95,
    rain: 1,
    snowfall: 0,
    wet: 1,
    snow: 0,
    shadow: 0.55,
    sun: [-0.2, 0.9, 0.4],
    light: 0.84,
  },
  fog: {
    fog: "#D8DDD8",
    haze: 0.0022,
    cloud: 0.12,
    base: 28,
    top: 64,
    mist: 0.016,
    shaft: 0,
    dark: 0.35,
    rain: 0.1,
    snowfall: 0,
    wet: 0.5,
    snow: 0,
    shadow: 0.2,
    sun: [0.1, 0.95, 0.2],
    light: 0.9,
  },
  snow: {
    fog: "#E5E8E4",
    haze: 0.0014,
    cloud: 0.04,
    base: 52,
    top: 88,
    mist: 0.005,
    shaft: 0,
    dark: 0.3,
    rain: 0,
    snowfall: 1,
    wet: 0.1,
    snow: 1,
    shadow: 0.35,
    sun: [0.4, 0.7, 0.5],
    light: 1.02,
  },
};
const toState = (c) => ({ ...c, fog: new THREE.Color(c.fog), sun: new THREE.Vector3(...c.sun) });
const mixState = (a, b, t) => {
  const o = {};
  for (const k of Object.keys(a))
    o[k] = typeof a[k] === "number" ? a[k] + (b[k] - a[k]) * t : a[k].clone().lerp(b[k], t);
  return o;
};
const STATES = Object.fromEntries(Object.entries(C).map(([k, v]) => [k, toState(v)]));
const cur = toState(C.clear);
let mode = "auto";
for (const b of document.querySelectorAll(".seg button")) {
  b.addEventListener("click", () => {
    mode = b.dataset.c;
    for (const x of document.querySelectorAll(".seg button")) x.setAttribute("aria-pressed", String(x === b));
  });
}

// ---------- choreography ----------
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const section = $("fell");
const stage = section.querySelector(".stage");
let scrollP = 0;
const ptr = { x: 0, y: 0 };
const ptrS = { x: 0, y: 0 };
addEventListener("pointermove", (e) => {
  ptr.x = e.clientX / innerWidth - 0.5;
  ptr.y = e.clientY / innerHeight - 0.5;
});
function readScroll() {
  const r = section.getBoundingClientRect();
  const span = r.height - stage.clientHeight;
  scrollP = span > 40 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
}
addEventListener("scroll", readScroll, { passive: true });
function resize() {
  const wPx = canvas.clientWidth;
  const hPx = canvas.clientHeight;
  renderer?.setSize(wPx, hPx, false);
  camera.aspect = wPx / hPx;
  camera.fov = camera.aspect < 0.8 ? 50 : 32;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
readScroll();
let visible = true;
new IntersectionObserver(([e]) => {
  visible = e.isIntersecting;
}).observe(section);

// ---------- the leader line from the inset to the summit ----------
const inset = $("inset");
const leader = { line: $("leader-l"), mark: $("leader-m"), text: $("leader-t") };
leader.text.textContent = `${SUMMIT_M} m`;
const v3 = new THREE.Vector3();
function drawLeader(lift) {
  const show = lift > 0.98 && inset.classList.contains("on");
  const svg = $("leader");
  svg.style.opacity = show ? "1" : "0";
  if (!show) return;
  v3.copy(peakPos)
    .setY(RELIEF * lift + 0.5)
    .project(camera);
  const sw = stage.clientWidth;
  const sh = stage.clientHeight;
  const x = (v3.x * 0.5 + 0.5) * sw;
  const y = (-v3.y * 0.5 + 0.5) * sh;
  const sr = stage.getBoundingClientRect();
  const ir = inset.getBoundingClientRect();
  const ix = ir.left - sr.left + (x < ir.left - sr.left ? 0 : ir.width / 2);
  const iy = ir.top - sr.top;
  leader.line.setAttribute("x1", ix.toFixed(1));
  leader.line.setAttribute("y1", iy.toFixed(1));
  leader.line.setAttribute("x2", x.toFixed(1));
  leader.line.setAttribute("y2", (y + 6).toFixed(1));
  leader.mark.setAttribute("d", `M${x.toFixed(1)} ${(y - 5).toFixed(1)}l5.5 9.5h-11z`);
  leader.text.setAttribute("x", (x + 10).toFixed(1));
  leader.text.setAttribute("y", (y + 2).toFixed(1));
}

// ---------- frame ----------
let start = performance.now();
let last = start;
let frames = 0;
let fpsT = start;
let slow = 0;
window.__fps = 0;
const tgtV = new THREE.Vector3();
const fwd = new THREE.Vector3();
function frame(now) {
  if (!capture) requestAnimationFrame(frame);
  if (!renderer || !visible || document.hidden || document.getElementById("try")?.open) {
    last = now;
    return;
  }
  const dt = capture ? (now - last) / 1000 : Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = (now - start) / 1000;
  if (!reduced) VU.uTime.value += dt;

  const draw = reduced ? 1 : smooth(0, 1.1, t);
  const lift = reduced ? 1 : easeIO(Math.min(1, Math.max(0, (t - 0.9) / 2.5)));
  TU.uDraw.value = draw;
  VU.uLift.value = lift;
  const s = easeIO(scrollP);
  if (lift > 0.9) inset.classList.add("on");

  // the forecast: rain arrives with the scroll, or by itself after a few seconds
  const auto = Math.max(smooth(0.1, 0.75, scrollP), reduced ? 0 : smooth(7, 12, t));
  const tg = mode === "auto" ? mixState(STATES.clear, STATES.rain, auto) : STATES[mode];
  const k = reduced ? 1 : 1 - Math.exp(-dt * 1.5);
  for (const key of Object.keys(cur)) {
    if (typeof cur[key] === "number") cur[key] += (tg[key] - cur[key]) * k;
    else cur[key].lerp(tg[key], k);
  }
  VU.uFog.value.copy(cur.fog);
  VU.uSun.value.copy(cur.sun);
  VU.uHaze.value = cur.haze;
  VU.uCloudDen.value = cur.cloud;
  VU.uCloudBase.value = cur.base;
  VU.uCloudTop.value = cur.top;
  VU.uMist.value = cur.mist;
  VU.uShaft.value = cur.shaft;
  TU.uLight.value = cur.light;
  TU.uWet.value = cur.wet;
  TU.uSnow.value = cur.snow;
  TU.uShadow.value = cur.shadow;
  SU.uDark.value = cur.dark * lift;
  rain.material.uniforms.uAmount.value = cur.rain * lift;
  snow.material.uniforms.uAmount.value = cur.snowfall * lift;
  renderer.setClearColor(cur.fog);
  stage.style.setProperty("--fog", `#${cur.fog.getHexString()}`);

  // camera: plan view on the flat map, then oblique; the scroll walks it round the ridge
  ptrS.x += (ptr.x - ptrS.x) * 0.05;
  ptrS.y += (ptr.y - ptrS.y) * 0.05;
  const portrait = camera.aspect < 0.8;
  const az = -0.55 * lift - 0.28 * s + ptrS.x * 0.07 * lift;
  const polar = 0.02 + (portrait ? 0.92 : 1.0) * lift - 0.04 * s + ptrS.y * 0.04 * lift;
  const radius = (portrait ? 330 : 268) - (portrait ? 70 : 92) * lift - 18 * s;
  if (portrait) tgtV.set(6 * lift, 18 * lift, 14 * lift);
  else tgtV.set(-34 * lift - 6 * s, 10 * lift + 15 * s, -8 * lift + 4 * s);
  camera.position.set(
    tgtV.x + radius * Math.sin(polar) * Math.sin(az),
    tgtV.y + radius * Math.cos(polar),
    tgtV.z + radius * Math.sin(polar) * Math.cos(az),
  );
  camera.lookAt(tgtV);
  camera.getWorldDirection(fwd);
  for (const m of [rain, snow]) m.material.uniforms.uCenter.value.copy(camera.position).addScaledVector(fwd, 46);
  sky.position.copy(camera.position);

  renderer.render(scene, camera);
  drawLeader(lift);

  // keep it smooth: drop resolution if frames run long, recover when there's headroom
  frames++;
  if (now - fpsT > 1000) {
    const fps = (frames * 1000) / (now - fpsT);
    window.__fps = fps;
    if (!capture) {
      slow = fps < 40 ? slow + 1 : 0;
      if (slow >= 2 && dpr > 0.75) {
        dpr = Math.max(0.75, dpr - 0.25);
        renderer.setPixelRatio(dpr);
        resize();
        slow = 0;
      } else if (fps > 58 && dpr < Math.min(devicePixelRatio, MAX_DPR)) {
        dpr = Math.min(Math.min(devicePixelRatio, MAX_DPR), dpr + 0.25);
        renderer.setPixelRatio(dpr);
        resize();
      }
    }
    frames = 0;
    fpsT = now;
  }
}
if (capture) {
  window.__dbg = { rain, snow, cur, camera };
  let fake = 0;
  start = 0;
  last = 0;
  window.__advance = (ms) => {
    readScroll();
    fake += ms;
    frame(fake);
  };
} else requestAnimationFrame(frame);
