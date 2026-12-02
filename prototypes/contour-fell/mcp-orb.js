// The MCP orb: a dotted globe that morphs to show what it's carrying.
// Shapes: globe (idle), ring (routing a request), rows (the catalogue being read), product (the answer, sampled from its photo).
// Streams of particles carry requests and answers between the chat (left), the orb and the server (right).
import * as THREE from "./vendor/three.module.js";

const N = 2600; // orb particles
const M = 420; // stream particles
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (x) => Math.min(1, Math.max(0, x));

function fib(n) {
  const out = new Float32Array(n * 3);
  const g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    out.set([Math.cos(g * i) * r, y, Math.sin(g * i) * r], i * 3);
  }
  return out;
}
function ring(n) {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 * 7.0;
    const b = (((i * 7.31) % n) / n) * Math.PI * 2;
    const R = 0.92;
    const r = 0.16;
    out.set([(R + r * Math.cos(b)) * Math.cos(a), r * Math.sin(b), (R + r * Math.cos(b)) * Math.sin(a)], i * 3);
  }
  return out;
}
function rows(n) {
  const out = new Float32Array(n * 3);
  const R = 7;
  const per = Math.ceil(n / R);
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / per);
    const col = i % per;
    out.set([-1.15 + (col / (per - 1)) * 2.3, 0.78 - row * 0.26, 0], i * 3);
  }
  return out;
}
// sample a product silhouette (and its colours) from the studio photo: pixels that differ from the backdrop
async function silhouette(src, n) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const w = 160;
  const h = Math.round((w * img.naturalHeight) / img.naturalWidth);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data;
  const bg = [px[0], px[1], px[2]];
  const hits = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      const d = Math.abs(px[k] - bg[0]) + Math.abs(px[k + 1] - bg[1]) + Math.abs(px[k + 2] - bg[2]);
      if (d > 70) hits.push([x, y, px[k], px[k + 1], px[k + 2]]);
    }
  }
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const s = 2.1 / h;
  for (let i = 0; i < n; i++) {
    const [x, y, r, gg, b] = hits[Math.floor(Math.random() * hits.length)] ?? [w / 2, h / 2, 200, 200, 200];
    pos.set([(x + Math.random() - w / 2) * s, -(y + Math.random() - h / 2) * s, (Math.random() - 0.5) * 0.06], i * 3);
    // lift the photo's colours so they read on the dark panel
    col.set(
      [Math.min(1, (r / 255) * 1.7 + 0.08), Math.min(1, (gg / 255) * 1.7 + 0.08), Math.min(1, (b / 255) * 1.7 + 0.08)],
      i * 3,
    );
  }
  return { pos, col };
}

export class Orb {
  constructor(canvas, stage) {
    this.canvas = canvas;
    this.stage = stage;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -2000, 2000);
    this.shapes = { globe: fib(N), ring: ring(N), rows: rows(N) };
    this.from = this.shapes.globe.slice();
    this.to = this.shapes.globe;
    this.toName = "globe";
    this.morphT = 1;
    this.morphMs = 1;
    this.morphStart = 0;
    this.imgCol = null;
    this.colMix = 0;
    this.colTarget = 0;
    this.scanOn = false;
    this.streams = [];
    this.t = 0;
    this.paused = false;
    this.running = false;
    this.delay = new Float32Array(N).map(() => Math.random() * 0.35);

    const total = N + M;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(total * 3);
    this.col = new Float32Array(total * 3);
    this.alpha = new Float32Array(total);
    this.size = new Float32Array(total);
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aCol", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uPx: { value: this.renderer.getPixelRatio() } },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec3 aCol; attribute float aAlpha; attribute float aSize; uniform float uPx;
        varying vec3 vCol; varying float vA;
        void main(){ vCol = aCol; vA = aAlpha; gl_PointSize = aSize * uPx; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `
        varying vec3 vCol; varying float vA;
        void main(){ float d = length(gl_PointCoord - .5); if (d > .5) discard; gl_FragColor = vec4(vCol, vA * smoothstep(.5, .32, d)); }`,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(stage);
  }

  resize() {
    const w = this.stage.clientWidth;
    const h = this.stage.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.left = 0;
    this.camera.right = w;
    this.camera.top = 0;
    this.camera.bottom = h;
    this.camera.updateProjectionMatrix();
    this.w = w;
    this.h = h;
  }

  // the orb sits at the centre of the element with id "orb-spot"
  centre() {
    const s = this.stage.getBoundingClientRect();
    const r = document.getElementById("orb-spot").getBoundingClientRect();
    return { x: r.left - s.left + r.width / 2, y: r.top - s.top + r.height / 2, R: Math.min(r.width, r.height) * 0.36 };
  }
  edge(id, side) {
    const s = this.stage.getBoundingClientRect();
    const r = document.getElementById(id).getBoundingClientRect();
    const vertical = r.width > s.width * 0.8;
    if (vertical) return { x: r.left - s.left + r.width / 2, y: side === "near" ? r.top - s.top : r.bottom - s.top };
    const left = r.left - s.left < s.width / 2;
    return { x: left ? r.right - s.left : r.left - s.left, y: r.top - s.top + Math.min(r.height / 2, 110) };
  }

  async loadProduct(src) {
    const { pos, col } = await silhouette(src, N);
    this.shapes.product = pos;
    this.imgCol = col;
  }

  morph(name, ms = 900) {
    const cur = new Float32Array(N * 3);
    for (let i = 0; i < N * 3; i++) cur[i] = this.basePos ? this.basePos[i] : this.to[i];
    this.from = cur;
    this.to = this.shapes[name] ?? this.shapes.globe;
    this.toName = name;
    this.morphMs = reduced ? 1 : ms;
    this.morphStart = this.t;
    this.colTarget = name === "product" ? 1 : 0;
    this.scanOn = name === "rows";
  }

  // a stream of particles along a curve: from/to are {x, y} in stage pixels, or "orb"
  stream(from, to, kind, ms = 850) {
    if (reduced) return Promise.resolve();
    return new Promise((done) => this.streams.push({ from, to, kind, start: this.t, ms, done }));
  }

  start() {
    if (this.running) return;
    this.running = true;
    let last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      const dt = Math.min(50, now - last);
      last = now;
      if (!this.paused && !reduced) this.t += dt;
      this.frame();
    };
    requestAnimationFrame(loop);
  }
  stop() {
    this.running = false;
  }

  frame() {
    const { x: cx, y: cy, R } = this.centre();
    const t = this.t / 1000;
    const k = clamp((this.t - this.morphStart) / this.morphMs);
    this.colMix += (this.colTarget - this.colMix) * 0.06;
    if (reduced) this.colMix = this.colTarget;
    const rot = this.toName === "globe" || this.toName === "ring" ? t * (this.toName === "ring" ? 0.9 : 0.25) : 0;
    const tilt = this.toName === "ring" ? 1.15 : 0.35;
    const cr = Math.cos(rot);
    const sr = Math.sin(rot);
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    this.basePos = this.basePos ?? new Float32Array(N * 3);
    const scanY = 0.78 - ((t * 1.6) % 1) * 1.6;
    for (let i = 0; i < N; i++) {
      const e = ease(clamp((k - this.delay[i]) / (1 - 0.35)));
      let x = this.from[i * 3] + (this.to[i * 3] - this.from[i * 3]) * e;
      let y = this.from[i * 3 + 1] + (this.to[i * 3 + 1] - this.from[i * 3 + 1]) * e;
      let z = this.from[i * 3 + 2] + (this.to[i * 3 + 2] - this.from[i * 3 + 2]) * e;
      this.basePos[i * 3] = x;
      this.basePos[i * 3 + 1] = y;
      this.basePos[i * 3 + 2] = z;
      // rotate about Y, then tilt about X, for the 3D shapes
      const x1 = x * cr + z * sr;
      const z1 = -x * sr + z * cr;
      const y1 = y * ct - z1 * st;
      const z2 = y * st + z1 * ct;
      const breathe = 1 + Math.sin(t * 1.4 + i) * 0.006;
      x = x1 * breathe;
      y = y1 * breathe;
      z = z2;
      this.pos.set([cx + x * R, cy - y * R, z * R], i * 3);
      const depth = (z + 1) / 2;
      let a = 0.25 + 0.75 * depth;
      let c = [0.93, 0.95, 0.92];
      if (this.toName === "ring") c = [0.62, 0.73, 0.91];
      if (this.scanOn) {
        const hit = Math.abs(this.to[i * 3 + 1] - scanY) < 0.07 ? 1 : 0;
        c = hit ? [0.62, 0.73, 0.91] : [0.55, 0.6, 0.58];
        a = hit ? 1 : 0.7;
      }
      if (this.imgCol && this.colMix > 0.01) {
        const m = this.colMix;
        c = [
          c[0] + (this.imgCol[i * 3] - c[0]) * m,
          c[1] + (this.imgCol[i * 3 + 1] - c[1]) * m,
          c[2] + (this.imgCol[i * 3 + 2] - c[2]) * m,
        ];
        a = a + (1 - a) * m;
      }
      this.col.set(c, i * 3);
      this.alpha[i] = a;
      this.size[i] = this.toName === "product" ? 2.6 : 2.2 + depth * 1.2;
    }
    // streams
    for (let j = 0; j < M; j++) this.alpha[N + j] = 0;
    let slot = 0;
    const per = Math.floor(M / 3);
    for (const s of this.streams) {
      const p = clamp((this.t - s.start) / s.ms);
      const A = s.from === "orb" ? { x: cx, y: cy } : s.from;
      const B = s.to === "orb" ? { x: cx, y: cy } : s.to;
      const ctrl = { x: (A.x + B.x) / 2, y: Math.min(A.y, B.y) - 40 };
      const col = s.kind === "back" ? [0.85, 0.66, 0.47] : [0.62, 0.73, 0.91];
      for (let j = 0; j < per && slot < M; j++, slot++) {
        const u = p * 1.6 - (j / per) * 0.6;
        const idx = N + slot;
        if (u < 0 || u > 1) continue;
        const v = u;
        const wob = Math.sin(j * 0.32 - t * 7) * 3.5;
        const x = (1 - v) * (1 - v) * A.x + 2 * (1 - v) * v * ctrl.x + v * v * B.x;
        const y = (1 - v) * (1 - v) * A.y + 2 * (1 - v) * v * ctrl.y + v * v * B.y + wob * Math.sin(v * Math.PI);
        this.pos.set([x, y, 0], idx * 3);
        this.col.set(col, idx * 3);
        this.alpha[idx] = Math.sin(v * Math.PI) * 0.95;
        this.size[idx] = 2.4 + (j % 3);
      }
      if (p >= 1 && !s.ended) {
        s.ended = true;
        s.done();
      }
    }
    this.streams = this.streams.filter((s) => !s.ended);
    for (const name of ["position", "aCol", "aAlpha", "aSize"]) this.geo.attributes[name].needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }
}
