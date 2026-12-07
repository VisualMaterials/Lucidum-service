// GLSL for the fell: terrain with contour lines, a sky that shares the weather volume, and precipitation.
import * as THREE from "three";
import { TERRAIN } from "./terrain";

// Value noise, read from small baked lattice textures instead of hashed in the shader: one filtered fetch per
// octave instead of 4 (2D) or 8 (3D) hashes. The fetch position is remapped with the same smoothstep the hashed
// version used, so the hardware's linear filter gives the same smooth interpolation (the look is unchanged; the
// lattice simply tiles every 256 cells in 2D and 64 in 3D, far beyond what one view shows at the octaves used).
const N2 = 256;
const N3 = 64;
const fract = (x: number) => x - Math.floor(x);
function h12(x: number, y: number) {
  let a = fract(x * 0.1031);
  let b = fract(y * 0.1031);
  let c = fract(x * 0.1031);
  const d = a * b + b * c + c * a + 33.33 * (a + b + c);
  [a, b, c] = [a + d, b + d, c + d];
  return fract((a + b) * c);
}
function h13(x: number, y: number, z: number) {
  let a = fract(x * 0.1031);
  let b = fract(y * 0.1031);
  let c = fract(z * 0.1031);
  const d = a * c + b * b + c * a + 31.32 * (a + b + c);
  [a, b, c] = [a + d, b + d, c + d];
  return fract((a + b) * c);
}
export function noiseTextures() {
  const d2 = new Uint8Array(N2 * N2);
  for (let j = 0; j < N2; j++) for (let i = 0; i < N2; i++) d2[j * N2 + i] = Math.round(h12(i, j) * 255);
  const d3 = new Uint8Array(N3 * N3 * N3);
  for (let k = 0; k < N3; k++)
    for (let j = 0; j < N3; j++)
      for (let i = 0; i < N3; i++) d3[(k * N3 + j) * N3 + i] = Math.round(h13(i, j, k) * 255);
  const t2 = new THREE.DataTexture(d2, N2, N2, THREE.RedFormat, THREE.UnsignedByteType);
  const t3 = new THREE.Data3DTexture(d3, N3, N3, N3);
  t3.format = THREE.RedFormat;
  t3.type = THREE.UnsignedByteType;
  for (const t of [t2, t3]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
  }
  t3.wrapR = THREE.RepeatWrapping;
  return { t2, t3 };
}

const NOISE = /* glsl */ `
uniform sampler2D uN2; uniform highp sampler3D uN3;
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return texture(uN2, (i + f + .5) / ${N2}.).r; }
float fbm(vec2 p){ float f = 0., a = .5; for (int i = 0; i < 5; i++){ f += a*vn(p); p = p*2.03 + 17.1; a *= .5; } return f; }
float vn3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return texture(uN3, (i + f + .5) / ${N3}.).r; }
float fbm3(vec3 p){ return .55*vn3(p) + .3*vn3(p*2.07 + 17.) + .15*vn3(p*4.11 + 31.); }
float ign(vec2 c){ return fract(52.9829189 * fract(dot(c, vec2(.06711056, .00583715)))); }`;

const WEATHER_UNIFORMS = /* glsl */ `
uniform vec3 uFog, uSun; uniform vec2 uWind;
uniform float uTime, uLift, uHaze, uCloudDen, uCloudBase, uCloudTop, uMist, uShaft;`;

// Haze is exact (uniform density); cloud, valley mist and rain shafts are marched only inside the slab they live in.
const VOLUME = /* glsl */ `
${WEATHER_UNIFORMS}
float density(vec3 p){
  vec3 drift = vec3(uWind.x, 0., uWind.y) * uTime;
  vec3 q = p * .016 + drift * .03;
  float d = uHaze;
  // each term's noise is evaluated only where that term can be non-zero: most samples skip most of it
  float band = smoothstep(uCloudBase, uCloudBase + 9., p.y) * (1. - smoothstep(uCloudTop - 12., uCloudTop, p.y)) * uCloudDen;
  if (band > 0.) d += band * smoothstep(.38, .7, fbm3(q));
  float mist = uMist * exp(-max(p.y - 1., 0.) / 5.5);
  if (mist > 1e-4) d += mist * smoothstep(.3, .72, fbm3(q * 2.4 + 5.));
  float shaft = uShaft * (1. - smoothstep(uCloudBase - 6., uCloudBase + 4., p.y));
  if (shaft > 0.) d += shaft * smoothstep(.48, .78, vn3(vec3(p.x * .011, p.y * .0015, p.z * .011) + drift * .012));
  return d;
}
vec4 weather(vec3 ro, vec3 rd, float tmax, float jitter){
  float Th = exp(-uHaze * tmax * uLift);
  vec3 L = uFog * (1. - Th);
  float top = max(uCloudTop, 34.);
  float ta = (-2. - ro.y) / rd.y, tb = (top - ro.y) / rd.y;
  float t0 = max(min(ta, tb), 0.), t1 = min(max(ta, tb), tmax);
  if (abs(rd.y) < 1e-4) { t0 = 0.; t1 = (ro.y < top) ? tmax : 0.; }
  float T = 1.;
  // clear skies have nothing to march: the haze term above is exact
  if (t1 > t0 && uLift > .01 && uCloudDen + uMist + uShaft > 1e-4) {
    const int N = 12;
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

export function weatherUniforms() {
  const { t2, t3 } = noiseTextures();
  return {
    uN2: { value: t2 },
    uN3: { value: t3 },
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
}
export type WeatherUniforms = ReturnType<typeof weatherUniforms>;

export function terrainUniforms(vu: WeatherUniforms, grid: THREE.DataTexture) {
  return {
    ...vu,
    uGrid: { value: grid },
    uDraw: { value: 0 },
    uPaper: { value: new THREE.Color("#EEF1EB") },
    uContour: { value: new THREE.Color("#9C6B3C") },
    uSnowCol: { value: new THREE.Color("#F7F8F4") },
    uLight: { value: 1 },
    uWet: { value: 0 },
    uSnow: { value: 0 },
    uShadow: { value: 0.3 },
  };
}

/** The full-resolution grid (see gridData) as a texture the terrain shader reads per pixel. */
export function gridTexture(data: Float32Array) {
  const t = new THREE.DataTexture(data, TERRAIN.nx, TERRAIN.nz, THREE.RGBAFormat, THREE.FloatType);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

const R = TERRAIN.relief.toFixed(1);
const HW = (TERRAIN.width / 2).toFixed(1);
const HD = (TERRAIN.depth / 2).toFixed(1);
const DX = (TERRAIN.width / (TERRAIN.nx - 1)).toFixed(8);
const DZ = (TERRAIN.depth / (TERRAIN.nz - 1)).toFixed(8);

export function terrainMaterial(uniforms: ReturnType<typeof terrainUniforms>) {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aH;
      uniform float uLift;
      varying vec3 vW;
      void main(){
        vec3 p = position; p.y = aH * ${R} * uLift;
        vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uDraw, uLight, uWet, uSnow, uShadow;
      uniform vec3 uPaper, uContour, uSnowCol; uniform highp sampler2D uGrid;
      varying vec3 vW;
      ${NOISE}
      ${WEATHER_UNIFORMS}
      vec3 gridNormal(vec4 g){ return normalize(vec3(-g.y * ${R} * uLift, 1., -g.z * ${R} * uLift)); }
      void main(){
        // height, normal and occlusion from the full grid, interpolated over the same two triangles per cell
        // the full mesh had, so contours and shading match it exactly while the mesh itself is coarser
        vec2 gc = (vW.xz + vec2(${HW}, ${HD})) / vec2(${DX}, ${DZ});
        ivec2 c = clamp(ivec2(floor(gc)), ivec2(0), ivec2(${TERRAIN.nx - 2}, ${TERRAIN.nz - 2}));
        vec2 u = clamp(gc - vec2(c), 0., 1.);
        vec4 gA = texelFetch(uGrid, c, 0), gB = texelFetch(uGrid, c + ivec2(1, 0), 0);
        vec4 gC = texelFetch(uGrid, c + ivec2(0, 1), 0), gD = texelFetch(uGrid, c + ivec2(1, 1), 0);
        vec4 g; vec3 vN;
        if (u.x + u.y <= 1.) {
          vec3 k = vec3(1. - u.x - u.y, u.x, u.y);
          g = gA * k.x + gB * k.y + gC * k.z;
          vN = gridNormal(gA) * k.x + gridNormal(gB) * k.y + gridNormal(gC) * k.z;
        } else {
          vec3 k = vec3(u.x + u.y - 1., 1. - u.x, 1. - u.y);
          g = gD * k.x + gC * k.y + gB * k.z;
          vN = gridNormal(gD) * k.x + gridNormal(gC) * k.y + gridNormal(gB) * k.z;
        }
        float vH = g.x, vAO = g.w;
        float elev = vH * 640. + 80.;
        // contour lines: 25 m interval, a heavier index line every 125 m, drawn in from the valley up
        float f = elev / 25.;
        float d = abs(fract(f - .5) - .5) / max(fwidth(f), 1e-4);
        float isIndex = 1. - step(.5, abs(mod(floor(f + .5), 5.)));
        float lw = mix(.55, 1.25, isIndex);
        float line = (1. - smoothstep(lw - .5, lw + .6, d)) * (1. - smoothstep(uDraw * 800. - 70., uDraw * 800., elev));

        vec3 n0 = normalize(vN);
        float steep = smoothstep(.22, .62, 1. - n0.y);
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

        // the weather and the fade to fog at the map's edge are applied in the composite (see weatherPass)
        float edge = smoothstep(.78, 1., max(abs(vW.x) / ${HW}, abs(vW.z) / ${HD}));
        gl_FragColor = vec4(col, edge);
      }`,
  });
}

export function skyMaterial(uniforms: WeatherUniforms & { uDark: { value: number } }) {
  return new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader:
      "varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }",
    fragmentShader: /* glsl */ `
      uniform float uDark; varying vec3 vD;
      ${WEATHER_UNIFORMS}
      void main(){
        vec3 rd = normalize(vD);
        float up = smoothstep(-.02, .5, rd.y);
        vec3 col = mix(uFog, uFog * vec3(.7, .75, .77), up * uDark);
        col += vec3(.05) * pow(max(dot(rd, normalize(uSun)), 0.), 12.) * (1. - uDark);
        gl_FragColor = vec4(col, 0.); // the weather is applied in the composite (see weatherPass)
      }`,
  });
}

// The weather is marched in screen space, once per pixel of a half-resolution target, instead of in the terrain
// and sky shaders. Shading it per triangle cost far more than its pixels: the fell's triangles are only a pixel
// or two across, so the GPU shaded most pixels several times over. The march reads the scene's depth to find
// where each ray stops, and the composite upsamples it with depth-aware weights so silhouettes stay sharp.
const FULLSCREEN_VERTEX = "void main(){ gl_Position = vec4(position.xy, 0., 1.); }";

export function passCamera() {
  return {
    uDepth: { value: null as THREE.Texture | null },
    uFull: { value: new THREE.Vector2(1, 1) },
    uInvProj: { value: new THREE.Matrix4() },
    uCamWorld: { value: new THREE.Matrix4() },
    uCamPos: { value: new THREE.Vector3() },
    uNear: { value: 1 },
    uFar: { value: 1800 },
  };
}
export type PassCamera = ReturnType<typeof passCamera>;

const DEPTH = /* glsl */ `
uniform highp sampler2D uDepth; uniform vec2 uFull; uniform float uNear, uFar;
float depthAt(ivec2 p){ return texelFetch(uDepth, clamp(p, ivec2(0), ivec2(uFull) - 1), 0).r; }
float viewZ(float d){ return uNear * uFar / (uFar - d * (uFar - uNear)); }`;

/** The weather volume, marched at half resolution: rgb is the in-scattered light, a the transmittance. */
export function weatherPassMaterial(uniforms: WeatherUniforms & PassCamera) {
  return new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader: /* glsl */ `
      uniform mat4 uInvProj, uCamWorld; uniform vec3 uCamPos;
      ${DEPTH}
      ${NOISE}
      ${VOLUME}
      void main(){
        ivec2 fp = ivec2(gl_FragCoord.xy) * 2 + 1; // the full-resolution pixel this half-resolution one stands for
        float d = depthAt(fp);
        vec4 v = uInvProj * vec4((vec2(fp) + .5) / uFull * 2. - 1., d * 2. - 1., 1.);
        vec3 w = (uCamWorld * vec4(v.xyz / v.w, 1.)).xyz - uCamPos;
        float dist = length(w);
        // nothing drawn (depth 1) is sky, which marches to the same 520 units it always did
        gl_FragColor = weather(uCamPos, w / dist, d >= 1. ? 520. : dist, ign(gl_FragCoord.xy));
      }`,
  });
}

/** Scene colour (edge fade in alpha) + upsampled weather + edge fade + dither: the same order as before. */
export function compositeMaterial(
  uniforms: PassCamera & {
    uBase: { value: THREE.Texture | null };
    uWeather: { value: THREE.Texture | null };
    uFog: { value: THREE.Color };
  },
) {
  return new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D uBase, uWeather; uniform vec3 uFog;
      ${DEPTH}
      float ign(vec2 c){ return fract(52.9829189 * fract(dot(c, vec2(.06711056, .00583715)))); }
      void main(){
        ivec2 p = ivec2(gl_FragCoord.xy);
        vec4 base = texelFetch(uBase, p, 0);
        float z = viewZ(depthAt(p));
        // bilinear over the four nearest half-resolution samples, each weighted down when its depth differs
        // from this pixel's, so fog doesn't bleed across a ridge line against the sky
        ivec2 hs = textureSize(uWeather, 0);
        vec2 hp = gl_FragCoord.xy * .5 - .5;
        ivec2 i0 = ivec2(floor(hp));
        vec2 f = hp - floor(hp);
        vec4 acc = vec4(0.);
        float ws = 0.;
        for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++){
          ivec2 q = clamp(i0 + ivec2(i, j), ivec2(0), hs - 1);
          float zq = viewZ(depthAt(q * 2 + 1));
          float w = (i == 0 ? 1. - f.x : f.x) * (j == 0 ? 1. - f.y : f.y) * (exp(-abs(zq - z) / (.04 * z)) + 1e-4);
          acc += w * texelFetch(uWeather, q, 0);
          ws += w;
        }
        vec4 wv = acc / ws;
        vec3 col = base.rgb * wv.a + wv.rgb;
        col = mix(col, uFog, base.a);
        col += (ign(gl_FragCoord.xy + 7.) - .5) / 255.;
        gl_FragColor = vec4(col, 1.);
      }`,
  });
}

export interface Precip {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  amount: { value: number };
  centre: { value: THREE.Vector3 };
}

/** Camera-facing rain streaks or snowflakes in a box that follows the camera. Double-sided: streak winding varies. */
export function precipitation(
  count: number,
  snow: boolean,
  time: { value: number },
  depth: { value: THREE.Texture | null },
): Precip {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0]), 3),
  );
  g.setIndex([0, 1, 2, 2, 1, 3]);
  const seed = new Float32Array(count * 3);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 3));
  g.instanceCount = count;
  const amount = { value: 0 };
  const centre = { value: new THREE.Vector3() };
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uTime: time,
      uAmount: amount,
      uCenter: centre,
      uBox: { value: new THREE.Vector3(110, 80, 110) },
      uWindV: { value: new THREE.Vector3(-14, 0, 6) },
      uDepth: depth,
    },
    transparent: true,
    // drawn over the composite, so it tests against the scene's depth texture itself
    depthTest: false,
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
        vA = step(fract(aSeed.x * 13.7 + aSeed.z * 3.1), uAmount) * (1. - smoothstep(-9., -2.5, mv.z)) * (1. - smoothstep(90., 200., -mv.z));
        vUv = position.xy;
        // a streak or flake that isn't falling is moved outside the clip volume, so it costs no fragments
        gl_Position = vA > 0. ? projectionMatrix * mv : vec4(2., 2., 2., 1.);
      }`,
    fragmentShader: snow
      ? /* glsl */ `varying vec2 vUv; varying float vA; varying float vNear; uniform highp sampler2D uDepth;
        void main(){ if (gl_FragCoord.z > texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r) discard;
          float r = length(vec2(vUv.x, vUv.y - .5)) * 2.; float e = mix(.25, .75, vNear);
          gl_FragColor = vec4(vec3(.985), vA * (1. - smoothstep(1. - e, 1., r)) * mix(.95, .5, vNear)); }`
      : /* glsl */ `varying vec2 vUv; varying float vA; varying float vNear; uniform highp sampler2D uDepth;
        void main(){ if (gl_FragCoord.z > texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r) discard;
          float across = 1. - pow(abs(vUv.x * 2.), 2.); float along = pow(1. - vUv.y, .7) * smoothstep(0., .1, vUv.y);
          gl_FragColor = vec4(mix(vec3(.26, .32, .34), vec3(.9, .93, .94), vNear), vA * across * along * mix(.66, .45, vNear)); }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return { mesh, amount, centre };
}
