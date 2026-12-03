// "How MCP works", as a short film: one stage, four scenes, one master timeline (docs/style.md, set piece 2).
// React renders the elements; this class only animates them. Every position, scale and opacity is a pure
// function of time, so the film pauses, scrubs and captures exactly.
import * as THREE from "three";
import { createRenderer } from "@/lib/webgl";

export const SCENES = [0, 3.6, 7.0, 10.8, 17.2] as const;
export const END = 17.8;
export const CAPTIONS: [string, string][] = [
  ["It starts with a question.", "Asked in your own words, in any assistant that speaks MCP."],
  [
    "Your assistant makes it precise.",
    "It picks one of Northfield's tools and fills in the details. MCP carries the request.",
  ],
  ["Northfield checks its catalogue.", "The server looks up live facts: price, stock, sizes and delivery."],
  ["You get real products back.", "Your assistant answers with what Northfield actually sells. Nothing is invented."],
];
/** Catalogue tiles in the film: 20 products, three of which match the question. */
export const TILE_COUNT = 20;
export const MATCHED_TILES = [7, 11, 13];

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const io = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2); // ease in-out cubic
const out = (x: number) => 1 - (1 - x) ** 4; // ease out quart
const back = (x: number) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2; // gentle overshoot
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const bez = (a: number, c: number, b: number, u: number) => (1 - u) * (1 - u) * a + 2 * (1 - u) * u * c + u * u * b;
const frac = (x: number) => x - Math.floor(x);

function put(node: HTMLElement | null | undefined, x: number, y: number, s: number, o: number) {
  if (!node) return;
  node.style.opacity = o.toFixed(3);
  node.style.visibility = o < 0.004 ? "hidden" : "visible";
  node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${s.toFixed(4)})`;
}

export interface FilmElements {
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  halo: HTMLElement;
  tagAssistant: HTMLElement;
  tagMcp: HTMLElement;
  tagCatalogue: HTMLElement;
  question: HTMLElement;
  words: HTMLElement[];
  chips: HTMLElement[];
  catalogue: HTMLElement;
  tiles: HTMLElement[];
  flyers: HTMLElement[];
  reply: HTMLElement;
  replyHead: HTMLElement;
  cards: HTMLElement[];
  caption: HTMLElement;
  bars: HTMLElement[];
}

// ---------- orb shapes ----------
const N = 3200;
function globe(n: number) {
  const o = new Float32Array(n * 3);
  const g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    o.set([Math.cos(g * i) * r, y, Math.sin(g * i) * r], i * 3);
  }
  return o;
}
function torus(n: number) {
  const o = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = 2 * Math.PI * frac(i * 0.618034);
    const b = 2 * Math.PI * frac(i * 0.754878);
    const R = 0.84;
    const r = 0.17;
    o.set([(R + r * Math.cos(b)) * Math.cos(a), r * Math.sin(b), (R + r * Math.cos(b)) * Math.sin(a)], i * 3);
  }
  return o;
}
/** The product's silhouette (and its colours), sampled from the studio photo: pixels that differ from the backdrop. */
async function silhouette(src: string, n: number) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const w = 200;
  const h = Math.round((w * img.naturalHeight) / img.naturalWidth);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("no 2d context");
  g.drawImage(img, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data;
  const at = (k: number) => px[k] ?? 0;
  const bg = [at(0), at(1), at(2)] as const;
  const hits: number[] = [];
  let y0 = h;
  let y1 = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      if (Math.abs(at(k) - bg[0]) + Math.abs(at(k + 1) - bg[1]) + Math.abs(at(k + 2) - bg[2]) > 70) {
        hits.push(k);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
  }
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const s = 1.95 / Math.max(1, y1 - y0);
  const cy = (y0 + y1) / 2;
  const lift = (v: number) => Math.min(1, (v / 255) * 1.55 + 0.1);
  for (let i = 0; i < n; i++) {
    const k = hits[Math.floor(frac(i * 0.618034) * hits.length)] ?? 0;
    const x = (k / 4) % w;
    const y = Math.floor(k / 4 / w);
    pos.set([(x + frac(i * 0.37) - w / 2) * s, -(y + frac(i * 0.71) - cy) * s, 0], i * 3);
    col.set([lift(at(k)), lift(at(k + 1)), lift(at(k + 2))], i * 3);
  }
  return { pos, col };
}

interface Layout {
  W: number;
  H: number;
  wide: boolean;
  A: { x: number; y: number };
  C: { x: number; y: number };
  R: { x: number; y: number };
  top: { x: number; y: number };
  mid: { x: number; y: number };
  r: number;
  qs: number;
  qw: number;
  qh: number;
  ch: number;
}
type Comet = {
  uA: { value: THREE.Vector2 };
  uB: { value: THREE.Vector2 };
  uK: { value: THREE.Vector2 };
  uP: { value: number };
  uCol: { value: THREE.Color };
};

export class Film {
  t: number;
  paused = false;
  private readonly reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private running = false;
  private manual = false;
  private raf = 0;
  private scene = -1;
  private L: Layout | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly glScene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(0, 1, 0, 1, -10, 10);
  private U: {
    uTime: { value: number };
    uA: { value: number };
    uM1: { value: number };
    uM2: { value: number };
    uPulse: { value: number };
    uR: { value: number };
    uPx: { value: number };
    uC: { value: THREE.Vector2 };
  } | null = null;
  private comets: Comet[] = [];
  private readonly ro: ResizeObserver;
  /** Called when the scene changes, so React can update the caption text. */
  onScene?: (scene: number) => void;

  constructor(
    private readonly el: FilmElements,
    productPhoto: string | null,
    /** Allow software WebGL (frame-by-frame capture only). Without a GPU the film runs without the orb. */
    private readonly allowSoftware = false,
  ) {
    this.t = this.reduced ? 16 : 0;
    this.gl(productPhoto);
    this.ro = new ResizeObserver(() => {
      this.measure();
      this.render();
    });
    this.ro.observe(el.stage);
  }

  private gl(productPhoto: string | null) {
    try {
      this.renderer = createRenderer(
        {
          canvas: this.el.canvas,
          antialias: true,
          alpha: true,
        },
        this.allowSoftware,
      );
    } catch {
      this.renderer = null; // the captions and cards still tell the story
      return;
    }
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const g = new THREE.BufferGeometry();
    const G = globe(N);
    const seed = new Float32Array(N);
    for (let i = 0; i < N; i++) seed[i] = frac(i * 0.7548776662);
    g.setAttribute("position", new THREE.BufferAttribute(G, 3));
    g.setAttribute("aT", new THREE.BufferAttribute(torus(N), 3));
    g.setAttribute("aJ", new THREE.BufferAttribute(G.slice(), 3));
    g.setAttribute("aJc", new THREE.BufferAttribute(new Float32Array(N * 3).fill(0.9), 3));
    g.setAttribute("aS", new THREE.BufferAttribute(seed, 1));
    const U = {
      uTime: { value: 0 },
      uA: { value: 0 },
      uM1: { value: 0 },
      uM2: { value: 0 },
      uPulse: { value: 0 },
      uR: { value: 100 },
      uPx: { value: this.renderer.getPixelRatio() },
      uC: { value: new THREE.Vector2() },
    };
    this.U = U;
    const orb = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: U,
        transparent: true,
        depthTest: false,
        vertexShader: /* glsl */ `
          attribute vec3 aT, aJ, aJc; attribute float aS;
          uniform float uTime, uA, uM1, uM2, uPulse, uR, uPx; uniform vec2 uC;
          varying vec3 vCol; varying float vA;
          vec3 ry(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(p.x*c + p.z*s, p.y, -p.x*s + p.z*c); }
          vec3 rx(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(p.x, p.y*c - p.z*s, p.y*s + p.z*c); }
          float ez(float x){ x = clamp(x, 0., 1.); return x*x*(3. - 2.*x); }
          void main(){
            float m1 = ez((uM1 - aS * .4) / .6);
            float m2 = ez((uM2 - aS * .4) / .6);
            vec3 g = rx(ry(position, uTime * .22), .32);
            vec3 tr = rx(ry(aT, uTime * .7), 1.12);
            vec3 p = mix(g, tr, m1);
            vec3 n = vec3(sin(aS * 91. + uTime * 1.3), cos(aS * 57. + uTime * 1.1), sin(aS * 33. + uTime * 1.7));
            p += n * .2 * sin(3.14159 * m1);
            p = mix(p, aJ, m2) + n * .26 * sin(3.14159 * m2);
            p += n * .012;
            p *= (1. + .06 * uPulse) * mix(.15, 1., uA);
            float depth = clamp(p.z * .5 + .5, 0., 1.);
            vec2 sc = uC + vec2(p.x, -p.y) * uR;
            gl_Position = projectionMatrix * vec4(sc, 0., 1.);
            gl_PointSize = mix(1.5 + 2.3 * depth, 2.3, m2) * uPx * mix(.5, 1., uA) * clamp(uR / 120., .55, 1.2);
            vec3 cool = mix(vec3(.84, .89, .95), vec3(.50, .67, 1.), m1 * .75 + (1. - depth) * .2);
            vCol = mix(cool, aJc, m2);
            vA = uA * mix(.3 + .7 * depth, .95, m2);
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vCol; varying float vA;
          void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .18, d) * vA; if (a < .01) discard; gl_FragColor = vec4(vCol, a); }`,
      }),
    );
    orb.frustumCulled = false;
    this.glScene.add(orb);

    // comets: soft streams of light that carry the request and the answer
    const M = 220;
    this.comets = ["#8fb4ff", "#e6b98a"].map((colour) => {
      const cg = new THREE.BufferGeometry();
      const off = new Float32Array(M);
      const jit = new Float32Array(M * 2);
      for (let i = 0; i < M; i++) {
        off[i] = i / M;
        jit.set([frac(i * 0.618) - 0.5, frac(i * 0.414) - 0.5], i * 2);
      }
      cg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(M * 3), 3));
      cg.setAttribute("aOff", new THREE.BufferAttribute(off, 1));
      cg.setAttribute("aJit", new THREE.BufferAttribute(jit, 2));
      const u: Comet & { uPx: { value: number } } = {
        uA: { value: new THREE.Vector2() },
        uB: { value: new THREE.Vector2() },
        uK: { value: new THREE.Vector2() },
        uP: { value: -1 },
        uCol: { value: new THREE.Color(colour) },
        uPx: U.uPx,
      };
      const m = new THREE.Points(
        cg,
        new THREE.ShaderMaterial({
          uniforms: u,
          transparent: true,
          depthTest: false,
          blending: THREE.AdditiveBlending,
          vertexShader: /* glsl */ `
            attribute float aOff; attribute vec2 aJit;
            uniform vec2 uA, uB, uK; uniform float uP, uPx; varying float vA;
            void main(){
              float u = uP * 1.3 - aOff * .3;
              float on = step(0., u) * step(u, 1.);
              u = clamp(u, 0., 1.);
              vec2 p = (1.-u)*(1.-u)*uA + 2.*(1.-u)*u*uK + u*u*uB;
              p += aJit * (2. + 16. * aOff) * sin(3.14159 * u);
              gl_Position = projectionMatrix * vec4(p, 0., 1.);
              gl_PointSize = mix(7., 2., aOff) * uPx;
              vA = on * sin(3.14159 * u) * (1. - aOff * .85) * step(0., uP);
            }`,
          fragmentShader: /* glsl */ `
            uniform vec3 uCol; varying float vA;
            void main(){ float d = length(gl_PointCoord - .5); float a = exp(-d * d * 14.) * vA; if (a < .01) discard; gl_FragColor = vec4(uCol, a); }`,
        }),
      );
      m.frustumCulled = false;
      this.glScene.add(m);
      return u;
    });

    if (productPhoto)
      silhouette(productPhoto, N)
        .then(({ pos, col }) => {
          g.setAttribute("aJ", new THREE.BufferAttribute(pos, 3));
          g.setAttribute("aJc", new THREE.BufferAttribute(col, 3));
          this.render();
        })
        .catch(() => {});
  }

  private measure() {
    const { stage, question, catalogue } = this.el;
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    if (!W || !H) return;
    const wide = W >= 820;
    this.L = {
      W,
      H,
      wide,
      A: wide ? { x: W * 0.19, y: H * 0.4 } : { x: W * 0.5, y: H * 0.13 },
      C: { x: W * 0.5, y: wide ? H * 0.45 : H * 0.52 },
      R: wide ? { x: W * 0.81, y: H * 0.46 } : { x: W * 0.5, y: H * 0.84 },
      top: { x: W * 0.5, y: wide ? H * 0.13 : H * 0.12 },
      mid: { x: W * 0.5, y: wide ? H * 0.5 : H * 0.48 },
      r: wide ? Math.min(W * 0.125, H * 0.29) : Math.min(W * 0.26, H * 0.15),
      qs: 0.6,
      qw: question.offsetWidth,
      qh: question.offsetHeight,
      ch: catalogue.offsetHeight,
    };
    if (this.renderer) {
      this.renderer.setSize(W, H, false);
      this.camera.right = W;
      this.camera.bottom = H;
      this.camera.updateProjectionMatrix();
    }
  }

  play() {
    this.measure();
    if (this.running) return;
    this.running = true;
    let last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      if (!this.paused && !this.reduced && !this.manual) {
        this.t += dt;
        if (this.t >= END) this.t = 0;
      }
      this.render();
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }
  /** Jump to a scene (the progress bars). With reduced motion, show the scene's finished state. */
  goTo(scene: number) {
    const a = SCENES[scene] ?? 0;
    const b = SCENES[scene + 1] ?? END;
    this.t = this.reduced ? b - 0.4 : a + 0.01;
    this.render();
  }
  /** For frame-by-frame capture: hold the clock and show time t. */
  seek(t: number) {
    this.manual = true;
    this.t = t;
    this.measure();
    this.render();
  }
  dispose() {
    this.stop();
    this.ro.disconnect();
    this.glScene.traverse((o) => {
      if (o instanceof THREE.Points) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.renderer?.dispose();
  }

  render() {
    const L = this.L;
    if (!L) return;
    const el = this.el;
    const t = this.t;
    const { A, C, R, top, mid } = L;
    const fadeAll = out(seg(t, 0, 0.5)) * (1 - seg(t, 17.2, 17.7));
    const finale = io(seg(t, 13.0, 14.0));
    const leave = 1 - seg(t, 12.9, 13.5);

    // scene 1: the question, centre stage, then it steps aside
    const qMove = io(seg(t, 3.6, 4.6));
    const qx = mix(C.x, A.x, qMove);
    const qy = mix(C.y, A.y, qMove);
    const qs = mix(1, L.qs, qMove);
    put(el.question, qx, qy + (1 - out(seg(t, 0.15, 0.8))) * 18, qs, out(seg(t, 0.15, 0.7)) * leave * fadeAll);
    for (const [i, w] of el.words.entries()) {
      const k = out(seg(t, 0.55 + i * 0.085, 0.95 + i * 0.085));
      w.style.opacity = (0.12 + 0.88 * k).toFixed(3);
    }
    put(el.tagAssistant, qx, qy - (L.qh / 2) * qs - 20, 1, out(seg(t, 0.3, 0.9)) * leave * fadeAll);

    // scene 2: the orb arrives; the request leaves the question as chips and enters the orb
    const appear = out(seg(t, 4.45, 5.6)) * fadeAll;
    const orbC = { x: mix(C.x, top.x, finale), y: mix(C.y, top.y, finale) };
    const orbR = L.r * mix(1, L.wide ? 0.42 : 0.6, finale);
    const pulse =
      Math.exp(-Math.max(0, t - 5.75) * 3.2) * (t > 5.75 ? 1 : 0) +
      Math.exp(-Math.max(0, t - 11.65) * 3.2) * (t > 11.65 ? 1 : 0);
    put(el.tagMcp, orbC.x, orbC.y + orbR + 26, 1, out(seg(t, 5.0, 5.6)) * (1 - finale) * fadeAll);
    el.halo.style.width = el.halo.style.height = `${(orbR * 3.4).toFixed(0)}px`;
    put(el.halo, orbC.x, orbC.y, 1 + 0.08 * pulse, appear * (0.75 + 0.25 * pulse));
    for (const [i, c] of el.chips.entries()) {
      const s0 = 4.5 + i * 0.14;
      const u = io(seg(t, 5.05 + i * 0.16, 5.95 + i * 0.16));
      const x0 = L.wide ? A.x - (L.qw * L.qs) / 2 + c.offsetWidth / 2 : A.x;
      const y0 = A.y + (L.qh * L.qs) / 2 + 30 + i * (L.wide ? 44 : 31);
      put(
        c,
        bez(x0, (x0 + C.x) / 2, C.x, u),
        bez(y0, y0, C.y, u),
        mix(1, 0.55, seg(u, 0.6, 1)),
        out(seg(t, s0, s0 + 0.25)) * (1 - seg(u, 0.8, 1)) * fadeAll,
      );
    }

    // scene 3: the request reaches Northfield; the catalogue is checked and three products match
    const catIn = out(seg(t, 6.9, 7.6));
    const decided = io(seg(t, 9.3, 9.9));
    const sweep = mix(-0.3, 1.3, seg(t, 8.0, 9.3));
    put(el.catalogue, R.x, R.y, 1, catIn * leave * fadeAll);
    put(el.tagCatalogue, R.x, R.y + L.ch / 2 + 22, 1, out(seg(t, 7.3, 7.9)) * leave * fadeAll);
    const gone = MATCHED_TILES.map((_, i) => seg(t, 10.85 + i * 0.13, 11.0 + i * 0.13));
    for (const [i, tile] of el.tiles.entries()) {
      const mi = MATCHED_TILES.indexOf(i);
      const inn = out(seg(t, 6.95 + i * 0.028, 7.5 + i * 0.028));
      const hl = Math.exp(-(((i % 5) / 4 - sweep) ** 2) / 0.025) * (t < 9.5 ? 1 : 0);
      const isM = mi >= 0;
      tile.style.opacity = (inn * (isM ? 1 - (gone[mi] ?? 0) : mix(1, 0.38, decided))).toFixed(3);
      tile.style.transform = `scale(${(mix(0.7, 1, inn) * (isM ? mix(1, 1.12, decided) : 1) * (1 + 0.06 * hl)).toFixed(3)})`;
      tile.style.setProperty("--hl", (isM ? Math.max(hl, decided) : hl).toFixed(3));
    }

    // scene 4: the matches travel back through MCP; the orb becomes the product; the answer forms
    const cat = el.catalogue.getBoundingClientRect();
    const st = el.stage.getBoundingClientRect();
    for (const [i, f] of el.flyers.entries()) {
      const s0 = 10.85 + i * 0.13;
      const u = io(seg(t, s0, s0 + 0.9));
      const tr = el.tiles[MATCHED_TILES[i] ?? 0];
      if (!tr) continue;
      const sx = cat.left - st.left + tr.offsetLeft + tr.offsetWidth / 2;
      const sy = cat.top - st.top + tr.offsetTop + tr.offsetHeight / 2;
      put(
        f,
        bez(sx, (sx + C.x) / 2, C.x, u),
        bez(sy, Math.min(sy, C.y) - (L.wide ? 40 : 0), C.y, u),
        mix(1.12, 0.3, u),
        (t >= s0 ? 1 : 0) * (1 - seg(u, 0.78, 1)) * fadeAll,
      );
    }
    put(el.reply, mid.x, mid.y + (L.wide ? L.H * 0.1 : L.H * 0.12), 1, (t > 13.2 ? 1 : 0) * fadeAll);
    el.replyHead.style.opacity = out(seg(t, 13.5, 14.1)).toFixed(3);
    for (const [i, c] of el.cards.entries()) {
      const k = seg(t, 13.75 + i * 0.16, 14.5 + i * 0.16);
      c.style.opacity = out(k).toFixed(3);
      c.style.transform = `translateY(${((1 - out(k)) * 26).toFixed(1)}px) scale(${mix(0.94, 1, back(k)).toFixed(4)})`;
    }

    // captions and progress
    let sc = 0;
    for (const [i, s] of SCENES.entries()) if (t >= s) sc = Math.min(3, i);
    const local = t - (SCENES[sc] ?? 0);
    const next = SCENES[sc + 1] ?? END;
    const capO = this.reduced
      ? 1
      : out(seg(local, 0.05, 0.5)) * (1 - seg(t, next - 0.3, next)) * (sc === 3 ? 1 - seg(t, 17.1, 17.5) : 1);
    if (this.scene !== sc) {
      this.scene = sc;
      this.onScene?.(sc);
    }
    el.caption.style.opacity = Math.max(capO, 0).toFixed(3);
    el.caption.style.transform = `translateY(${((1 - out(seg(local, 0.05, 0.6))) * 10).toFixed(1)}px)`;
    for (const [i, b] of el.bars.entries())
      b.style.transform = `scaleX(${seg(t, SCENES[i] ?? 0, SCENES[i + 1] ?? END).toFixed(4)})`;

    // the orb and the comets
    const U = this.U;
    if (!this.renderer || !U) return;
    U.uTime.value = t;
    U.uA.value = appear;
    U.uM1.value = seg(t, 5.7, 6.9);
    U.uM2.value = seg(t, 11.3, 12.7);
    U.uPulse.value = pulse;
    U.uR.value = orbR;
    U.uC.value.set(orbC.x, orbC.y);
    const [c0, c1] = this.comets;
    if (c0 && c1) {
      const lift = L.wide ? 46 : 0;
      c0.uA.value.set(C.x, C.y);
      c0.uB.value.set(R.x, R.y);
      c0.uK.value.set((C.x + R.x) / 2, Math.min(C.y, R.y) - lift);
      c0.uP.value = t > 6.3 && t < 7.4 ? io(seg(t, 6.3, 7.4)) : -1;
      c1.uA.value.set(R.x, R.y);
      c1.uB.value.set(C.x, C.y);
      c1.uK.value.set((C.x + R.x) / 2, Math.min(C.y, R.y) - lift);
      c1.uP.value = t > 10.7 && t < 11.9 ? io(seg(t, 10.7, 11.9)) : -1;
    }
    this.renderer.render(this.glScene, this.camera);
  }
}
