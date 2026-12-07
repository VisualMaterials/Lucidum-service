// The fell scene: the stage 1 contour map lifts into a real-time fell, and the weather comes in.
// Loaded on demand (its own chunk) by the FellHero component, after the page is interactive.
import * as THREE from "three";
import { createRenderer } from "@/lib/webgl";
import {
  compositeMaterial,
  gridTexture,
  type Precip,
  passCamera,
  precipitation,
  skyMaterial,
  terrainMaterial,
  terrainUniforms,
  weatherPassMaterial,
  weatherUniforms,
} from "./shaders";
import { buildTerrain, coarseMesh, gridData, TERRAIN, toMetres } from "./terrain";

export type Condition = "clear" | "rain" | "fog" | "snow";
export type Mode = "auto" | Condition;

interface Weather {
  fog: THREE.Color;
  sun: THREE.Vector3;
  haze: number;
  cloud: number;
  base: number;
  top: number;
  mist: number;
  shaft: number;
  dark: number;
  rain: number;
  snowfall: number;
  wet: number;
  snow: number;
  shadow: number;
  light: number;
}
type Numeric = Exclude<keyof Weather, "fog" | "sun">;
const NUMERIC: Numeric[] = [
  "haze",
  "cloud",
  "base",
  "top",
  "mist",
  "shaft",
  "dark",
  "rain",
  "snowfall",
  "wet",
  "snow",
  "shadow",
  "light",
];

const def = (fog: string, sun: [number, number, number], n: Record<Numeric, number>): Weather => ({
  fog: new THREE.Color(fog),
  sun: new THREE.Vector3(...sun),
  ...n,
});
const CONDITIONS: Record<Condition, Weather> = {
  clear: def("#EEF1EB", [0.55, 0.75, 0.35], {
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
    light: 1.05,
  }),
  rain: def("#C4CCC8", [-0.2, 0.9, 0.4], {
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
    light: 0.84,
  }),
  fog: def("#D8DDD8", [0.1, 0.95, 0.2], {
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
    light: 0.9,
  }),
  snow: def("#E5E8E4", [0.4, 0.7, 0.5], {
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
    light: 1.02,
  }),
};
const clone = (w: Weather): Weather => ({ ...w, fog: w.fog.clone(), sun: w.sun.clone() });
function blend(a: Weather, b: Weather, t: number, out: Weather) {
  for (const k of NUMERIC) out[k] = a[k] + (b[k] - a[k]) * t;
  out.fog.copy(a.fog).lerp(b.fog, t);
  out.sun.copy(a.sun).lerp(b.sun, t);
  return out;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const easeIO = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** The lowest resolution (device pixels per CSS pixel) the scene drops to on a slow GPU. */
const MIN_DPR = 0.5;

export const SUMMIT_METRES = Math.round(toMetres(1));

export interface FellElements {
  canvas: HTMLCanvasElement;
  section: HTMLElement; // the pinned scroll section
  stage: HTMLElement; // the sticky stage inside it
  inset: HTMLElement; // the lead product inset the leader line ties to
  leader: { svg: SVGSVGElement; line: SVGLineElement; mark: SVGPathElement; label: SVGTextElement };
}

export class FellScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(32, 1, 1, 1800);
  private readonly vu = weatherUniforms();
  private readonly terrain = buildTerrain();
  private readonly tu = terrainUniforms(this.vu, gridTexture(gridData(this.terrain)));
  private readonly su = { ...this.vu, uDark: { value: 0 } };
  // three passes: the terrain and sky into `base` (with depth), the weather volume at half resolution into
  // `wx`, then the composite to the screen, with rain and snow drawn over it
  private readonly base = new THREE.WebGLRenderTarget(1, 1, {
    samples: 4,
    depthTexture: new THREE.DepthTexture(1, 1),
  });
  private readonly wx = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: false,
  });
  private readonly pc = passCamera();
  private readonly screen = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly weatherPass = new THREE.Scene();
  private readonly composite = new THREE.Scene();
  private readonly fx = new THREE.Scene();
  private readonly rain: Precip;
  private readonly snow: Precip;
  private readonly sky: THREE.Mesh;
  private readonly peak: THREE.Vector3;
  private readonly cur = clone(CONDITIONS.clear);
  private readonly target = clone(CONDITIONS.clear);
  private readonly reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly maxDpr: number;
  private dpr: number;
  private mode: Mode = "auto";
  private scroll = 0;
  private ptr = { x: 0, y: 0 };
  private ptrS = { x: 0, y: 0 };
  private visible = true;
  private paused = false;
  private raf = 0;
  private start = performance.now();
  private last = this.start;
  private frames = 0;
  private fpsT = this.start;
  private good = 0; // consecutive half-seconds with headroom
  private slow = 0; // consecutive half-seconds short of it
  private readonly cleanups: (() => void)[] = [];
  /** Called with the current fog colour, so the page's map-margin wash can follow the weather. */
  onFog?: (hex: string) => void;
  /** Called once the map has lifted, so the page can reveal the inset. */
  onLifted?: () => void;
  private lifted = false;
  private fogHex = "";
  /** With reduced motion the scene is a still: render only when something it depends on changes. */
  private stillKey = "";

  /**
   * Throws when only software WebGL is available (no GPU): the fell would saturate the main thread, so the
   * hero keeps its SVG contours instead. `allowSoftware` is for frame-by-frame capture only.
   */
  constructor(
    private readonly el: FellElements,
    allowSoftware = false,
  ) {
    this.renderer = createRenderer(
      {
        canvas: el.canvas,
        antialias: false, // the scene is antialiased in its own multisampled target
        powerPreference: "high-performance",
      },
      allowSoftware,
    );
    const phone = innerWidth < 760;
    this.maxDpr = phone ? 1.5 : 2;
    this.dpr = Math.min(devicePixelRatio, this.maxDpr);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.autoClear = false;

    const t = this.terrain;
    const mesh = coarseMesh(t);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(mesh.positions, 3));
    geo.setAttribute("aH", new THREE.BufferAttribute(mesh.heights, 1));
    geo.setIndex(new THREE.BufferAttribute(mesh.index, 1));
    this.peak = new THREE.Vector3(t.peak.x, TERRAIN.relief, t.peak.z);
    const terrain = new THREE.Mesh(geo, terrainMaterial(this.tu));
    // the sky draws after the terrain with a depth test, so the weather march only runs where sky shows
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16), skyMaterial(this.su));
    this.sky.renderOrder = 1;
    const depth = this.pc.uDepth;
    depth.value = this.base.depthTexture;
    this.rain = precipitation(phone ? 6000 : 18000, false, this.vu.uTime, depth);
    this.snow = precipitation(phone ? 3000 : 7000, true, this.vu.uTime, depth);
    this.scene.add(terrain, this.sky);
    this.fx.add(this.rain.mesh, this.snow.mesh);
    const quad = new THREE.PlaneGeometry(2, 2);
    const fullscreen = (m: THREE.Material) => Object.assign(new THREE.Mesh(quad, m), { frustumCulled: false });
    this.weatherPass.add(fullscreen(weatherPassMaterial({ ...this.vu, ...this.pc })));
    this.composite.add(
      fullscreen(
        compositeMaterial({
          ...this.pc,
          uBase: { value: this.base.texture },
          uWeather: { value: this.wx.texture },
          uFog: this.vu.uFog,
        }),
      ),
    );
    // compile every shader now: rain and snow are hidden until they fall, and compiling one on first use
    // would stall the frame where the shopper picks that weather
    this.renderer.compile(this.scene, this.camera);
    this.renderer.compile(this.fx, this.camera);
    this.renderer.compile(this.weatherPass, this.screen);
    this.renderer.compile(this.composite, this.screen);
    el.leader.label.textContent = `${SUMMIT_METRES} m`;

    const onPointer = (e: PointerEvent) => {
      this.ptr.x = e.clientX / innerWidth - 0.5;
      this.ptr.y = e.clientY / innerHeight - 0.5;
    };
    const onScroll = () => this.readScroll();
    const onResize = () => this.resize();
    addEventListener("pointermove", onPointer, { passive: true });
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onResize);
    const io = new IntersectionObserver(([e]) => {
      this.visible = e?.isIntersecting ?? true;
    });
    io.observe(el.section);
    this.cleanups.push(
      () => removeEventListener("pointermove", onPointer),
      () => removeEventListener("scroll", onScroll),
      () => removeEventListener("resize", onResize),
      () => io.disconnect(),
    );
    this.resize();
    this.readScroll();
  }

  setMode(mode: Mode) {
    this.mode = mode;
  }
  /** Pause while another scene (the MCP film) has the screen. */
  setPaused(paused: boolean) {
    this.paused = paused;
  }

  startLoop() {
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      this.frame(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** For frame-by-frame capture on machines without a GPU: advance the clock and render one frame. */
  advance(ms: number) {
    this.readScroll();
    const now = this.last + ms;
    this.frame(now, true);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    for (const c of this.cleanups) c();
    for (const scene of [this.scene, this.fx, this.weatherPass, this.composite])
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
    this.base.depthTexture?.dispose();
    this.base.dispose();
    this.wx.dispose();
    this.renderer.dispose();
  }

  private readScroll() {
    const r = this.el.section.getBoundingClientRect();
    const span = r.height - this.el.stage.clientHeight;
    this.scroll = span > 40 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
  }

  private resize() {
    const { canvas } = this.el;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    const px = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.base.setSize(px.x, px.y);
    this.wx.setSize(Math.ceil(px.x / 2), Math.ceil(px.y / 2));
    this.pc.uFull.value.copy(px);
    this.camera.aspect = w / h;
    this.camera.fov = this.camera.aspect < 0.8 ? 50 : 32;
    this.camera.updateProjectionMatrix();
  }

  private frame(now: number, captured = false) {
    if (!captured && (!this.visible || this.paused || document.hidden)) {
      this.last = now;
      return;
    }
    if (this.reduced && !captured) {
      const key = `${this.mode}|${this.scroll.toFixed(3)}|${this.el.canvas.clientWidth}x${this.el.canvas.clientHeight}`;
      if (key === this.stillKey) {
        this.last = now;
        return;
      }
      this.stillKey = key;
    }
    const dt = captured ? (now - this.last) / 1000 : Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const t = (now - this.start) / 1000;
    const { vu, tu, su, reduced, cur } = this;
    // read the layout the leader line needs before this frame writes any style, so the reads never force
    // a synchronous layout
    const geo = this.lifted ? this.readLeaderGeometry() : null;
    if (!reduced) vu.uTime.value += dt;

    const draw = reduced ? 1 : smooth(0, 1.1, t);
    const lift = reduced ? 1 : easeIO(Math.min(1, Math.max(0, (t - 0.9) / 2.5)));
    tu.uDraw.value = draw;
    vu.uLift.value = lift;
    const s = easeIO(this.scroll);
    if (lift > 0.9 && !this.lifted) {
      this.lifted = true;
      this.onLifted?.();
    }

    // the forecast: rain arrives with the scroll, or by itself after a few seconds
    if (this.mode === "auto") {
      const k = Math.max(smooth(0.1, 0.75, this.scroll), reduced ? 0 : smooth(7, 12, t));
      blend(CONDITIONS.clear, CONDITIONS.rain, k, this.target);
    } else blend(CONDITIONS[this.mode], CONDITIONS[this.mode], 0, this.target);
    const k = reduced ? 1 : 1 - Math.exp(-dt * 1.5);
    blend(cur, this.target, k, cur);

    vu.uFog.value.copy(cur.fog);
    vu.uSun.value.copy(cur.sun);
    vu.uHaze.value = cur.haze;
    vu.uCloudDen.value = cur.cloud;
    vu.uCloudBase.value = cur.base;
    vu.uCloudTop.value = cur.top;
    vu.uMist.value = cur.mist;
    vu.uShaft.value = cur.shaft;
    tu.uLight.value = cur.light;
    tu.uWet.value = cur.wet;
    tu.uSnow.value = cur.snow;
    tu.uShadow.value = cur.shadow;
    su.uDark.value = cur.dark * lift;
    this.rain.amount.value = cur.rain * lift;
    this.snow.amount.value = cur.snowfall * lift;
    this.rain.mesh.visible = this.rain.amount.value > 1e-3; // no draw call at all when it isn't raining
    this.snow.mesh.visible = this.snow.amount.value > 1e-3;
    this.renderer.setClearColor(cur.fog);
    // the page's map-margin wash follows the fog: only touch the style when the colour actually changes,
    // since every write restyles the hero
    const fog = cur.fog.getHexString();
    if (fog !== this.fogHex) {
      this.fogHex = fog;
      this.onFog?.(`#${fog}`);
    }

    // camera: plan view on the flat map, then oblique; the scroll walks it round the ridge
    const { ptr, ptrS, camera } = this;
    ptrS.x += (ptr.x - ptrS.x) * 0.05;
    ptrS.y += (ptr.y - ptrS.y) * 0.05;
    const portrait = camera.aspect < 0.8;
    const az = -0.55 * lift - 0.28 * s + ptrS.x * 0.07 * lift;
    const polar = 0.02 + (portrait ? 0.92 : 1.0) * lift - 0.04 * s + ptrS.y * 0.04 * lift;
    const radius = (portrait ? 330 : 268) - (portrait ? 70 : 92) * lift - 18 * s;
    const tgt = portrait
      ? new THREE.Vector3(6 * lift, 18 * lift, 14 * lift)
      : new THREE.Vector3(-34 * lift - 6 * s, 10 * lift + 15 * s, -8 * lift + 4 * s);
    camera.position.set(
      tgt.x + radius * Math.sin(polar) * Math.sin(az),
      tgt.y + radius * Math.cos(polar),
      tgt.z + radius * Math.sin(polar) * Math.cos(az),
    );
    camera.lookAt(tgt);
    const fwd = camera.getWorldDirection(new THREE.Vector3());
    for (const p of [this.rain, this.snow]) p.centre.value.copy(camera.position).addScaledVector(fwd, 46);
    this.sky.position.copy(camera.position);

    this.render();
    this.drawLeader(lift, geo);
    if (!captured) this.adapt(now);
  }

  private render() {
    const { renderer, camera, pc } = this;
    camera.updateMatrixWorld();
    pc.uInvProj.value.copy(camera.projectionMatrixInverse);
    pc.uCamWorld.value.copy(camera.matrixWorld);
    pc.uCamPos.value.copy(camera.position);
    pc.uNear.value = camera.near;
    pc.uFar.value = camera.far;
    renderer.setRenderTarget(this.base);
    renderer.clear();
    renderer.render(this.scene, camera);
    renderer.setRenderTarget(this.wx);
    renderer.render(this.weatherPass, this.screen);
    renderer.setRenderTarget(null);
    renderer.render(this.composite, this.screen);
    renderer.render(this.fx, camera);
  }

  // keep it smooth: drop resolution as soon as frames run long, in proportion to how long, and win it back
  // slowly once there's headroom. Checked twice a second, so a slow GPU reaches a smooth size in a second or
  // two rather than stepping down for ten.
  private adapt(now: number) {
    this.frames++;
    if (now - this.fpsT < 500) return;
    const fps = (this.frames * 1000) / (now - this.fpsT);
    this.frames = 0;
    this.fpsT = now;
    const cap = Math.min(devicePixelRatio, this.maxDpr);
    let next = this.dpr;
    this.slow = fps < 50 ? this.slow + 1 : 0;
    if (fps < 50 && this.base.samples > 0) {
      // the first thing a slow GPU gives up is multisampling: the fell's triangles are so small that it costs
      // as much as the shading, and the contour lines are antialiased in the shader anyway. It stays off, so
      // it takes a full second of slow frames (not one hitch) to turn it off.
      this.good = 0;
      if (this.slow < 2) return;
      this.base.samples = 0;
      this.base.dispose();
      return;
    }
    if (fps < 50) {
      this.good = 0;
      // cost scales with pixel count (dpr²), so scale dpr by the square root of the shortfall
      next = Math.max(MIN_DPR, this.dpr * Math.min(0.92, Math.max(0.6, Math.sqrt(fps / 58))));
    } else if (fps > 57 && ++this.good >= 4) {
      this.good = 0;
      next = Math.min(cap, this.dpr + 0.1);
    }
    next = Math.round(next * 20) / 20;
    if (next === this.dpr) return;
    this.dpr = next;
    this.renderer.setPixelRatio(this.dpr);
    this.resize();
  }

  private readLeaderGeometry() {
    const { inset, stage } = this.el;
    return {
      w: stage.clientWidth,
      h: stage.clientHeight,
      sr: stage.getBoundingClientRect(),
      ir: inset.getBoundingClientRect(),
    };
  }

  private leaderShown?: boolean;
  private drawLeader(lift: number, geo: ReturnType<FellScene["readLeaderGeometry"]> | null) {
    const { leader } = this.el;
    const show = lift > 0.98 && this.lifted && geo !== null;
    if (show !== this.leaderShown) {
      this.leaderShown = show;
      leader.svg.style.opacity = show ? "1" : "0";
    }
    if (!show) return;
    const { w, h, sr, ir } = geo;
    const v = this.peak
      .clone()
      .setY(TERRAIN.relief * lift + 0.5)
      .project(this.camera);
    const x = (v.x * 0.5 + 0.5) * w;
    const y = (-v.y * 0.5 + 0.5) * h;
    const ix = ir.left - sr.left + (x < ir.left - sr.left ? 0 : ir.width / 2);
    const iy = ir.top - sr.top;
    leader.line.setAttribute("x1", ix.toFixed(1));
    leader.line.setAttribute("y1", iy.toFixed(1));
    leader.line.setAttribute("x2", x.toFixed(1));
    leader.line.setAttribute("y2", (y + 6).toFixed(1));
    leader.mark.setAttribute("d", `M${x.toFixed(1)} ${(y - 5).toFixed(1)}l5.5 9.5h-11z`);
    leader.label.setAttribute("x", (x + 10).toFixed(1));
    leader.label.setAttribute("y", (y + 2).toFixed(1));
  }
}
