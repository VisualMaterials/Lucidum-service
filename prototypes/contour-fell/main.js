// Contour fell prototype: the stage-1 contour map lifts into a real-time 3D fell, then the weather comes in.
// Standalone: three.js is self-hosted in ./vendor (no CDN), no inline script, so it runs under a strict CSP.
import * as THREE from "./vendor/three.module.js";

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const canvas = document.getElementById("gl");
const section = document.getElementById("fell");
const els = { intro: byId("intro"), beat: byId("beat"), product: byId("product") };
function byId(id) {
  return document.getElementById(id);
}

// ---------- terrain (seeded, same idea as the stage-1 SVG contours) ----------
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
  const xi = Math.floor(x) & 255,
    yi = Math.floor(y) & 255,
    xf = x - Math.floor(x),
    yf = y - Math.floor(y);
  const u = xf * xf * (3 - 2 * xf),
    v = yf * yf * (3 - 2 * yf);
  const a = grad(P[P[xi] + yi]),
    b = grad(P[P[xi + 1] + yi]),
    c = grad(P[P[xi] + yi + 1]),
    d = grad(P[P[xi + 1] + yi + 1]);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 0.5 + 0.5;
}
function fbm(x, y, o = 5) {
  let f = 0,
    amp = 0.5,
    fr = 1;
  for (let i = 0; i < o; i++) {
    f += amp * vnoise(x * fr, y * fr);
    fr *= 2.03;
    amp *= 0.5;
  }
  return f;
}

const W = 220,
  D = 176,
  NX = 280,
  NZ = 224;
function heightAt(u, v) {
  // u, v in [-1, 1]
  const a = 0.55,
    ru = u * Math.cos(a) - v * Math.sin(a),
    rv = u * Math.sin(a) + v * Math.cos(a);
  const ridge = Math.exp(-((ru - 0.08) ** 2) / 0.34 - (rv + 0.02) ** 2 / 0.07);
  const shoulder = 0.62 * Math.exp(-((u + 0.52) ** 2 + (v - 0.4) ** 2) / 0.06);
  const knott = 0.4 * Math.exp(-((u - 0.62) ** 2 + (v + 0.45) ** 2) / 0.035);
  const n = fbm(u * 2.4 + 7, v * 2.4 + 3);
  const r = 1 - Math.abs(fbm(u * 3.1 + 11, v * 3.1) * 2 - 1);
  let h = ridge * 0.78 + shoulder * 0.45 + knott + (n - 0.5) * 0.22 + r * r * 0.16 * (ridge + shoulder);
  // a crag: steepen the north-east face of the main ridge
  h += 0.08 * Math.max(0, ridge - 0.35) * Math.max(0, -rv) * 3;
  const e = Math.min(1, Math.hypot(u * 0.92, v * 1.05));
  const q = Math.max(0, (e - 0.62) / 0.38),
    fall = 1 - q * q * (3 - 2 * q);
  return Math.max(0, (h + 0.04 * fbm(u * 6, v * 6)) * fall);
}

const H = new Float32Array(NX * NZ);
let hmax = 0;
for (let j = 0; j < NZ; j++)
  for (let i = 0; i < NX; i++) {
    const h = heightAt((i / (NX - 1)) * 2 - 1, ((j / (NZ - 1)) * 2 - 1) * (D / W));
    H[j * NX + i] = h;
    hmax = Math.max(hmax, h);
  }
for (let k = 0; k < H.length; k++) H[k] /= hmax;

const pos = new Float32Array(NX * NZ * 3),
  hAttr = new Float32Array(NX * NZ),
  gAttr = new Float32Array(NX * NZ * 2);
const dx = W / (NX - 1),
  dz = D / (NZ - 1);
for (let j = 0; j < NZ; j++)
  for (let i = 0; i < NX; i++) {
    const k = j * NX + i;
    pos.set([i * dx - W / 2, 0, j * dz - D / 2], k * 3);
    hAttr[k] = H[k];
    const hx = (H[j * NX + Math.min(i + 1, NX - 1)] - H[j * NX + Math.max(i - 1, 0)]) / (2 * dx);
    const hz = (H[Math.min(j + 1, NZ - 1) * NX + i] - H[Math.max(j - 1, 0) * NX + i]) / (2 * dz);
    gAttr.set([hx, hz], k * 2);
  }
const idx = [];
for (let j = 0; j < NZ - 1; j++)
  for (let i = 0; i < NX - 1; i++) {
    const a = j * NX + i,
      b = a + 1,
      c = a + NX,
      d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
const terrainGeo = new THREE.BufferGeometry();
terrainGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
terrainGeo.setAttribute("aH", new THREE.BufferAttribute(hAttr, 1));
terrainGeo.setAttribute("aG", new THREE.BufferAttribute(gAttr, 2));
terrainGeo.setIndex(idx);

const GLSL_NOISE = /* glsl */ `
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float f=0., a=.5; for(int i=0;i<5;i++){ f+=a*vn(p); p*=2.03; a*=.5; } return f; }`;

const RELIEF = 46.0; // world units at full lift
const U = {
  uLift: { value: 0 },
  uDraw: { value: 0 },
  uTime: { value: 0 },
  uPaper: { value: new THREE.Color("#EEF1EB") },
  uContour: { value: new THREE.Color("#9C6B3C") },
  uFog: { value: new THREE.Color("#EEF1EB") },
  uSnowCol: { value: new THREE.Color("#F7F8F4") },
  uSun: { value: new THREE.Vector3(0.5, 0.8, 0.3) },
  uLight: { value: 1 },
  uFogDen: { value: 0.0016 },
  uMist: { value: 0 },
  uWet: { value: 0 },
  uSnow: { value: 0 },
  uCloud: { value: 0.35 },
  uWind: { value: new THREE.Vector2(1, 0.4) },
};
const terrainMat = new THREE.ShaderMaterial({
  uniforms: U,
  vertexShader: /* glsl */ `
    attribute float aH; attribute vec2 aG;
    uniform float uLift;
    varying float vH; varying vec3 vN; varying vec3 vW;
    void main(){
      vec3 p = position; p.y = aH * ${RELIEF.toFixed(1)} * uLift;
      vN = normalize(vec3(-aG.x * ${RELIEF.toFixed(1)} * uLift, 1.0, -aG.y * ${RELIEF.toFixed(1)} * uLift));
      vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vH = aH;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uLift, uDraw, uTime, uFogDen, uMist, uWet, uSnow, uCloud, uLight;
    uniform vec3 uPaper, uContour, uFog, uSnowCol, uSun; uniform vec2 uWind;
    varying float vH; varying vec3 vN; varying vec3 vW;
    ${GLSL_NOISE}
    void main(){
      float elev = vH * 640. + 80.;                       // metres, for the 25 m interval
      float f = elev / 25.;
      float d = abs(fract(f - .5) - .5) / max(fwidth(f), 1e-4);
      float isIndex = 1. - step(.5, abs(mod(floor(f + .5), 5.)));
      float w = mix(.55, 1.25, isIndex);
      float line = 1. - smoothstep(w - .5, w + .6, d);
      line *= 1. - smoothstep(uDraw * 780. - 70., uDraw * 780., elev);   // draw in from the valley up

      vec3 n = normalize(vN);
      float shade = clamp(dot(n, normalize(uSun)), 0., 1.);
      vec3 base = uPaper * mix(1., (.46 + .62 * shade) * uLight, uLift);
      base = mix(base, base * vec3(.93, .97, .98), (1. - shade) * uLift * .6);   // cool shadows
      base = mix(base, base * vec3(.8, .84, .82), uWet);                          // wet ground
      float sn = smoothstep(330., 400., elev + (fbm(vW.xz * .09) - .5) * 120.) * smoothstep(.45, .8, n.y) * uSnow;
      base = mix(base, uSnowCol * (.86 + .16 * shade), sn);
      float cl = fbm(vW.xz * .022 + uTime * uWind * .018);
      base *= 1. - uCloud * .24 * smoothstep(.42, .72, cl) * uLift;                // cloud shadows

      vec3 col = mix(base, uContour * mix(1., .86, uWet), line * mix(.92, .55, sn));

      float dist = length(vW - cameraPosition);
      float fogF = (1. - exp(-pow(dist * uFogDen, 2.))) * uLift;
      float mist = uMist * smoothstep(300., 110., elev) * (.55 + .45 * fbm(vW.xz * .035 + uTime * .025)) * uLift;
      float edge = smoothstep(.8, 1., max(abs(vW.x) / ${(W / 2).toFixed(1)}, abs(vW.z) / ${(D / 2).toFixed(1)}));
      col = mix(col, uFog, clamp(max(max(fogF, mist), edge), 0., 1.));
      gl_FragColor = vec4(col, 1.);
    }`,
});
const terrain = new THREE.Mesh(terrainGeo, terrainMat);

// ---------- weather: rain streaks, snow, a moving cloud deck ----------
function particleGeo(n, ends) {
  const seed = new Float32Array(n * ends * 3),
    end = new Float32Array(n * ends);
  for (let i = 0; i < n; i++) {
    const s = [Math.random(), Math.random(), Math.random()];
    for (let e = 0; e < ends; e++) {
      seed.set(s, (i * ends + e) * 3);
      end[i * ends + e] = e;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(seed, 3));
  g.setAttribute("aEnd", new THREE.BufferAttribute(end, 1));
  return g;
}
const PU = {
  uTime: U.uTime,
  uCenter: { value: new THREE.Vector3() },
  uBox: { value: new THREE.Vector3(150, 90, 150) },
  uAmount: { value: 0 },
  uSnowAmt: { value: 0 },
  uWindV: { value: new THREE.Vector3(-14, 0, 6) },
};
const PARTICLE_VS = (isSnow) => /* glsl */ `
  attribute float aEnd; uniform float uTime, uAmount; uniform vec3 uCenter, uBox, uWindV; varying float vA;
  void main(){
    vec3 s = position;
    float speed = ${isSnow ? "0.7 + 0.6 * fract(s.y * 7.13)" : "0.85 + 0.3 * fract(s.y * 7.13)"};
    vec3 vel = ${isSnow ? "vec3(uWindV.x * .35, -7., uWindV.z * .35)" : "vec3(uWindV.x, -62., uWindV.z)"} * speed;
    vec3 p = mod(s * uBox + vel * uTime, uBox) - uBox * .5 + uCenter;
    ${isSnow ? "p.x += sin(uTime * 1.3 + s.z * 40.) * 1.4; p.z += cos(uTime * 1.1 + s.x * 40.) * 1.4;" : "p -= vel * .028 * aEnd;"}
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    vA = step(fract(s.x * 13.7 + s.z * 3.1), uAmount) * smoothstep(-6., -30., mv.z) * smoothstep(-220., -120., mv.z);
    ${isSnow ? "gl_PointSize = (1.2 + 2.4 * fract(s.z * 9.1)) * 260. / -mv.z;" : ""}
    gl_Position = projectionMatrix * mv;
  }`;
const rain = new THREE.LineSegments(
  particleGeo(14000, 2),
  new THREE.ShaderMaterial({
    uniforms: PU,
    transparent: true,
    depthWrite: false,
    vertexShader: PARTICLE_VS(false),
    fragmentShader: `varying float vA; void main(){ gl_FragColor = vec4(.14,.19,.18, vA * .42); }`,
  }),
);
const snow = new THREE.Points(
  particleGeo(6000, 1),
  new THREE.ShaderMaterial({
    uniforms: { ...PU, uAmount: PU.uSnowAmt },
    transparent: true,
    depthWrite: false,
    vertexShader: PARTICLE_VS(true),
    fragmentShader: `varying float vA; void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(.985), vA * smoothstep(.5, .2, r) * .9); }`,
  }),
);
rain.frustumCulled = snow.frustumCulled = false;

const CU = { uTime: U.uTime, uCover: { value: 0 }, uFog: U.uFog, uWind: U.uWind };
const cloud = new THREE.Mesh(
  new THREE.PlaneGeometry(700, 700, 1, 1).rotateX(-Math.PI / 2),
  new THREE.ShaderMaterial({
    uniforms: CU,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `uniform float uTime, uCover; uniform vec3 uFog; uniform vec2 uWind; varying vec3 vW; ${GLSL_NOISE}
    void main(){
      float c = fbm(vW.xz * .012 + uTime * uWind * .012) * .7 + fbm(vW.xz * .04 - uTime * .01) * .3;
      float a = smoothstep(.62 - uCover * .38, .78, c) * uCover * smoothstep(340., 120., length(vW.xz));
      gl_FragColor = vec4(mix(uFog, vec3(.97), .3), min(1., a * 1.15));
    }`,
  }),
);

// ---------- scene ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const SKY = { uFog: U.uFog, uDark: { value: 0 } };
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(800, 32, 16),
  new THREE.ShaderMaterial({
    uniforms: SKY,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform vec3 uFog; uniform float uDark; varying vec3 vD;
    void main(){ float up = smoothstep(.0, .55, vD.y); gl_FragColor = vec4(mix(uFog, uFog * vec3(.7, .75, .76), up * uDark), 1.); }`,
  }),
);
sky.renderOrder = -1;
scene.add(sky, terrain, cloud, rain, snow);
const camera = new THREE.PerspectiveCamera(32, 1, 1, 1800);

// ---------- conditions ----------
const C = {
  clear: {
    dark: 0.05,
    fog: "#EEF1EB",
    fogDen: 0.0017,
    mist: 0,
    cloud: 0.35,
    cover: 0.18,
    cloudY: 78,
    rain: 0,
    snow: 0,
    wet: 0,
    snowCover: 0,
    sun: [0.55, 0.75, 0.35],
    light: 1.04,
  },
  rain: {
    dark: 0.95,
    fog: "#C7CEC9",
    fogDen: 0.0044,
    mist: 0.28,
    cloud: 0.9,
    cover: 0.55,
    cloudY: 56,
    rain: 1,
    snow: 0,
    wet: 1,
    snowCover: 0,
    sun: [-0.2, 0.9, 0.4],
    light: 0.86,
  },
  fog: {
    dark: 0.35,
    fog: "#D9DED9",
    fogDen: 0.0072,
    mist: 0.85,
    cloud: 0.45,
    cover: 1,
    cloudY: 30,
    rain: 0.12,
    snow: 0,
    wet: 0.55,
    snowCover: 0,
    sun: [0.1, 0.95, 0.2],
    light: 0.92,
  },
  snow: {
    dark: 0.3,
    fog: "#E6E9E5",
    fogDen: 0.0036,
    mist: 0.18,
    cloud: 0.55,
    cover: 0.45,
    cloudY: 64,
    rain: 0,
    snow: 1,
    wet: 0.15,
    snowCover: 1,
    sun: [0.4, 0.7, 0.5],
    light: 1.02,
  },
};
const toState = (c) => ({ ...c, fog: new THREE.Color(c.fog), sun: new THREE.Vector3(...c.sun) });
const cur = toState(C.clear);
let mode = "auto";
function target(s) {
  if (mode !== "auto") return toState(C[mode]);
  const t = smooth(0.38, 0.62, s); // the weather comes in with the scroll
  const a = toState(C.clear),
    b = toState(C.rain);
  return mixState(a, b, t);
}
function mixState(a, b, t) {
  const o = {};
  for (const k of Object.keys(a))
    o[k] = typeof a[k] === "number" ? a[k] + (b[k] - a[k]) * t : a[k].clone().lerp(b[k], t);
  return o;
}
for (const b of document.querySelectorAll(".conditions button")) {
  b.addEventListener("click", () => {
    mode = b.dataset.c;
    for (const x of document.querySelectorAll(".conditions button")) x.setAttribute("aria-pressed", String(x === b));
  });
}

// ---------- choreography ----------
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
let start = performance.now(),
  scrollP = 0,
  ptr = { x: 0, y: 0 },
  ptrS = { x: 0, y: 0 };
addEventListener("pointermove", (e) => {
  ptr.x = e.clientX / innerWidth - 0.5;
  ptr.y = e.clientY / innerHeight - 0.5;
});
function readScroll() {
  const r = section.getBoundingClientRect();
  scrollP = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
}
addEventListener("scroll", readScroll, { passive: true });

function resize() {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 0.8 ? 46 : 32;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
readScroll();

let visible = true;
new IntersectionObserver(([e]) => {
  visible = e.isIntersecting;
}).observe(section);

let last = performance.now(),
  frames = 0,
  fpsT = last;
window.__fps = 0;
function frame(now) {
  if (!capture) requestAnimationFrame(frame);
  if (!visible || document.hidden) {
    last = now;
    return;
  }
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = (now - start) / 1000;
  if (!reduced) U.uTime.value += dt;

  // intro: contours draw in (0-1.1 s), then the map lifts into a fell (0.9-3.4 s)
  const draw = reduced ? 1 : smooth(0, 1.1, t);
  const lift = reduced ? 1 : easeIO(Math.min(1, Math.max(0, (t - 0.9) / 2.5)));
  U.uDraw.value = draw;
  U.uLift.value = lift;
  const s = scrollP;

  // weather eases toward its target
  const tg = target(s),
    k = reduced ? 1 : 1 - Math.exp(-dt * 1.6);
  for (const key of Object.keys(cur)) {
    if (typeof cur[key] === "number") cur[key] += (tg[key] - cur[key]) * k;
    else cur[key].lerp(tg[key], k);
  }
  U.uFog.value.copy(cur.fog);
  U.uFogDen.value = cur.fogDen;
  U.uMist.value = cur.mist;
  U.uCloud.value = cur.cloud;
  U.uWet.value = cur.wet;
  U.uSnow.value = cur.snowCover;
  U.uSun.value.copy(cur.sun);
  U.uLight.value = cur.light;
  PU.uAmount.value = cur.rain * lift;
  PU.uSnowAmt.value = cur.snow * lift;
  CU.uCover.value = cur.cover * smooth(0.6, 1, lift);
  cloud.position.y = cur.cloudY;
  renderer.setClearColor(cur.fog);
  SKY.uDark.value = cur.dark * lift;
  sky.position.copy(camera.position);

  // camera: straight down on the flat map, then an oblique view; the scroll walks it round the ridge
  ptrS.x += (ptr.x - ptrS.x) * 0.05;
  ptrS.y += (ptr.y - ptrS.y) * 0.05;
  const az = -0.55 * lift - 1.05 * easeIO(s) + ptrS.x * 0.08 * lift;
  const polar = 0.02 + 1.0 * lift - 0.16 * easeIO(s) + ptrS.y * 0.05 * lift;
  const radius = 268 - 92 * lift - 38 * easeIO(s);
  const tgt = new THREE.Vector3(-34 * lift * (1 - s) + 22 * s, 10 * lift + 6 * s, -8 * lift * (1 - s) + 8 * s);
  camera.position.set(
    tgt.x + radius * Math.sin(polar) * Math.sin(az),
    tgt.y + radius * Math.cos(polar),
    tgt.z + radius * Math.sin(polar) * Math.cos(az),
  );
  camera.up.set(0, 1, 0);
  camera.lookAt(tgt);
  const fwd = new THREE.Vector3();
  camera.getWorldDirection(fwd);
  PU.uCenter.value.copy(camera.position).addScaledVector(fwd, 60);

  // HTML layers follow the same timeline (text is never in the canvas)
  els.intro.style.opacity = String(1 - smooth(0.12, 0.28, s));
  els.intro.style.transform = `translateY(${-40 * smooth(0.12, 0.3, s)}px)`;
  els.beat.style.opacity = String(smooth(0.36, 0.46, s) * (1 - smooth(0.62, 0.7, s)));
  const pv = smooth(0.7, 0.82, s);
  els.product.style.opacity = String(pv);
  els.product.style.transform = `translateY(${(1 - pv) * 30}px)`;

  renderer.render(scene, camera);
  frames++;
  if (now - fpsT > 1000) {
    window.__fps = (frames * 1000) / (now - fpsT);
    frames = 0;
    fpsT = now;
  }
}
const capture = new URLSearchParams(location.search).has("capture");
if (capture) {
  let fake = 0;
  start = 0;
  last = 0;
  window.__advance = (ms) => {
    readScroll();
    fake += ms;
    frame(fake);
  };
} else requestAnimationFrame(frame);
