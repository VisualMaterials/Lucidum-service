// The fell: a seeded heightfield, the same idea as the stage 1 SVG contours lifted into 3D.
// Pure data (no three.js), so it can be tested and reused.

export const TERRAIN = { width: 240, depth: 192, nx: 320, nz: 256, relief: 48 } as const;
/** The contour shader's metres scale: elevation = height × 640 + 80. */
export const toMetres = (h: number) => h * 640 + 80;

function rng(seed: number) {
  let s = seed % 2147483647 || 7;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function noise2(seed: number) {
  const rand = rng(seed);
  const perm = Array.from({ length: 256 }, (_, i) => i).sort(() => rand() - 0.5);
  const P = Uint8Array.from([...perm, ...perm]);
  const p = (i: number) => P[i] ?? 0;
  const grad = (h: number) => (h & 1 ? 1 : -1) * ((h >> 1) & 1 ? 0.6 : 1);
  const vnoise = (x: number, y: number) => {
    const xi = Math.floor(x) & 255;
    const yi = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = grad(p(p(xi) + yi));
    const b = grad(p(p(xi + 1) + yi));
    const c = grad(p(p(xi) + yi + 1));
    const d = grad(p(p(xi + 1) + yi + 1));
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 0.5 + 0.5;
  };
  return (x: number, y: number, octaves = 6) => {
    let f = 0;
    let amp = 0.5;
    let fr = 1;
    for (let i = 0; i < octaves; i++) {
      f += amp * vnoise(x * fr, y * fr);
      fr *= 2.03;
      amp *= 0.5;
    }
    return f;
  };
}

export interface TerrainData {
  positions: Float32Array; // flat plane, y = 0; the vertex shader lifts it
  heights: Float32Array; // 0..1
  gradients: Float32Array; // dh/dx, dh/dz per vertex, for normals at any lift
  occlusion: Float32Array; // 0.55..1, from curvature
  index: Uint32Array;
  peak: { x: number; z: number };
}

export function buildTerrain(seed = 2134): TerrainData {
  const { width: W, depth: D, nx: NX, nz: NZ } = TERRAIN;
  const fbm = noise2(seed);
  const heightAt = (u: number, v: number) => {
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
    const fall = 1 - q * q * (3 - 2 * q); // sinks to a plain at the edges: no tabletop rim
    return Math.max(0, (h + 0.035 * fbm(u * 7, v * 7)) * fall);
  };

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
  for (let k = 0; k < H.length; k++) H[k] = (H[k] ?? 0) / hmax;
  const at = (i: number, j: number) => H[Math.min(NZ - 1, Math.max(0, j)) * NX + Math.min(NX - 1, Math.max(0, i))] ?? 0;

  const positions = new Float32Array(NX * NZ * 3);
  const gradients = new Float32Array(NX * NZ * 2);
  const occlusion = new Float32Array(NX * NZ);
  const dx = W / (NX - 1);
  const dz = D / (NZ - 1);
  const ring: [number, number][] = [];
  for (let r = 2; r <= 8; r += 3) ring.push([r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]);
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      positions.set([i * dx - W / 2, 0, j * dz - D / 2], k * 3);
      gradients.set([(at(i + 1, j) - at(i - 1, j)) / (2 * dx), (at(i, j + 1) - at(i, j - 1)) / (2 * dz)], k * 2);
      let sum = 0;
      for (const [a, b] of ring) sum += at(i + a, j + b);
      occlusion[k] = Math.min(1, Math.max(0.55, 1 - (sum / ring.length - at(i, j)) * 9));
    }
  }
  const index = new Uint32Array((NX - 1) * (NZ - 1) * 6);
  let w = 0;
  for (let j = 0; j < NZ - 1; j++) {
    for (let i = 0; i < NX - 1; i++) {
      const a = j * NX + i;
      index.set([a, a + NX, a + 1, a + 1, a + NX, a + NX + 1], w);
      w += 6;
    }
  }
  return {
    positions,
    heights: H,
    gradients,
    occlusion,
    index,
    peak: { x: positions[peak * 3] ?? 0, z: positions[peak * 3 + 2] ?? 0 },
  };
}

/**
 * A coarser mesh over the same grid: every `step`th row and column (and always the last), so the triangles
 * are a few pixels across instead of one or two. The terrain shader reads heights, gradients and occlusion
 * per pixel from the full grid (see gridTexture), so only the outline against the sky is coarser.
 */
export function coarseMesh(t: TerrainData, step = 2) {
  const { nx: NX, nz: NZ } = TERRAIN;
  const pick = (n: number) => {
    const out: number[] = [];
    for (let i = 0; i < n - 1; i += step) out.push(i);
    out.push(n - 1);
    return out;
  };
  const cols = pick(NX);
  const rows = pick(NZ);
  const cx = cols.length;
  const positions = new Float32Array(cx * rows.length * 3);
  const heights = new Float32Array(cx * rows.length);
  for (const [r, j] of rows.entries()) {
    for (const [c, i] of cols.entries()) {
      const k = j * NX + i;
      const v = r * cx + c;
      positions.set(t.positions.subarray(k * 3, k * 3 + 3), v * 3);
      heights[v] = t.heights[k] ?? 0;
    }
  }
  const index = new Uint32Array((cx - 1) * (rows.length - 1) * 6);
  let w = 0;
  for (let r = 0; r < rows.length - 1; r++) {
    for (let c = 0; c < cx - 1; c++) {
      const a = r * cx + c;
      index.set([a, a + cx, a + 1, a + 1, a + cx, a + cx + 1], w);
      w += 6;
    }
  }
  return { positions, heights, index };
}

/** The full grid as RGBA: height, dh/dx, dh/dz, occlusion. Row j, column i is vertex j × nx + i. */
export function gridData(t: TerrainData) {
  const n = t.heights.length;
  const out = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) {
    out[k * 4] = t.heights[k] ?? 0;
    out[k * 4 + 1] = t.gradients[k * 2] ?? 0;
    out[k * 4 + 2] = t.gradients[k * 2 + 1] ?? 0;
    out[k * 4 + 3] = t.occlusion[k] ?? 0;
  }
  return out;
}
