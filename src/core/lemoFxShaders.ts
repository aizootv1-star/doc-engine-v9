/**
 * Curated MIT Shader & Procedural Engine Ports from `lemomo-ai/lemo-opuscar` (`main @ 439b98a`).
 *
 * Copyright (c) 2026 SecondFirst Pty Ltd, trading as LemoLab — MIT License.
 * Zero external runtime deps, 100% deterministic (no Math.random / Date.now),
 * SwANGLE WebGL2-safe (no MeshPhysicalMaterial.transmission; HalfFloat fallback ready).
 *
 * Modules included:
 *  1. Dual-Energy X-Ray Beer-Lambert Shader (`security-xray/demo/xr.js`)
 *  2. Radiometric Thermal Camera + 8-Stop IRON Palette (`thermal-camera/demo/src/{glsl,thermal}.js`)
 *  3. Object-Space Anti-Swimming Bayer 8x8 1-Bit Dither (`one-bit-dither/demo/pipe.js`)
 *  4. Exact Felzenszwalb Euclidean Distance Transform + Inflated Relief Normals (`woodcut/demo/engine/hatch.js`)
 *  5. Dry-Erase Whiteboard Stroke Physics (`whiteboard/demo/engine/wb.js`)
 *  6. Deterministic Agent/Blob Simulation Core (`pip-simulation/demo/filmsim.js`)
 *  7. NOAA Meeus Solar Position + Three.js Sun Vector (`white-model/demo/tools/sun.py`)
 */

// ─── 1. Dual-Energy X-Ray Beer-Lambert Shader ─────────────────────────────────

export const XRAY_MATERIAL_CLASSES = {
  ORGANIC: [1, 0, 0] as const,
  INORGANIC: [0, 1, 0] as const,
  METAL: [0, 0, 1] as const,
  ALUMINIUM: [0, 0.62, 0.38] as const,
  PVC: [0.4, 0.6, 0] as const,
  GLASS: [0.12, 0.88, 0] as const,
  LITHIUM_CELL: [0, 0.3, 0.7] as const,
  PCB: [0.35, 0.45, 0.2] as const,
} as const;

export const XRAY_THICKNESS_VS = /* glsl */ `
varying vec3 vXrayViewPos;
void main() {
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
  p = instanceMatrix * p;
  #endif
  vec4 v = viewMatrix * modelMatrix * p;
  vXrayViewPos = v.xyz;
  gl_Position = projectionMatrix * v;
}`;

export const XRAY_THICKNESS_FS = /* glsl */ `
uniform vec3 uCls;
uniform float uDen;
uniform float uRef;
varying vec3 vXrayViewPos;
void main() {
  float d = length(vXrayViewPos) - uRef;
  float s = gl_FrontFacing ? -1.0 : 1.0;
  gl_FragColor = vec4(uCls * (s * d * uDen), 1.0);
}`;

export const XRAY_COLORIZER_FS = /* glsl */ `
uniform sampler2D tThickness;
uniform vec2 uPx;
uniform float uGain;
uniform float uSplit;
uniform float uCtMode;
varying vec2 vUv;

vec2 xrayAtt(vec2 uv) {
  vec3 t = max(texture2D(tThickness, uv).rgb, 0.0);
  float ah = 11.0 * t.r + 30.0 * t.g + 150.0 * t.b;
  float al = 1.45 * 11.0 * t.r + 2.2 * 30.0 * t.g + 3.1 * 150.0 * t.b;
  return vec2(ah, al) * uGain;
}

vec3 xrayDualHue(float ratio) {
  float k = clamp((ratio - 1.45) / (3.1 - 1.45), 0.0, 1.0);
  vec3 org = vec3(1.0, 0.52, 0.10);
  vec3 ino = vec3(0.45, 0.92, 0.20);
  vec3 met = vec3(0.18, 0.48, 1.00);
  return k < 0.42
    ? mix(org, ino, smoothstep(0.02, 0.42, k))
    : mix(ino, met, smoothstep(0.45, 0.82, k));
}

void main() {
  vec2 a = xrayAtt(vUv);
  float ah = a.x;
  float ratio = ah > 1e-4 ? a.y / a.x : 1.45;
  float ex = xrayAtt(vUv + vec2(uPx.x, 0.0)).x - xrayAtt(vUv - vec2(uPx.x, 0.0)).x;
  float ey = xrayAtt(vUv + vec2(0.0, uPx.y)).x - xrayAtt(vUv - vec2(0.0, uPx.y)).x;
  float edge = clamp(sqrt(ex * ex + ey * ey) * 0.55, 0.0, 1.0);
  vec3 c = xrayDualHue(ratio);
  vec3 col;
  if (uCtMode > 0.5) {
    float b = 1.0 - exp(-ah);
    col = c * (0.08 + pow(b, 0.8)) * step(0.004, ah) + c * edge * 0.8;
  } else {
    float occ = 1.0 - exp(-ah * 3.5);
    float lum = (1.0 - exp(-ah * 1.7)) * exp(-max(ah - 1.3, 0.0) * 0.62);
    vec3 bg = vec3(0.030, 0.058, 0.100);
    vec3 scanned = bg * (1.0 - occ) + c * lum * 0.92 + c * edge * 0.55 * (0.35 + 0.65 * occ);
    vec3 ghost = bg * (1.0 - occ * 0.35) + vec3(0.55, 0.63, 0.75) * ((1.0 - exp(-ah * 1.4)) * 0.32 + edge * 0.6);
    float dx = vUv.x - uSplit;
    col = dx > 0.0 ? ghost : scanned;
    float px = dx / max(uPx.x, 1e-5);
    float active = step(-0.5, uSplit) * step(uSplit, 1.0);
    col += vec3(0.55, 0.85, 1.0) * (exp(-abs(px) / 2.0) * 1.1 + exp(-abs(px) / 30.0) * 0.18) * active;
  }
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

function smoothstepJS(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** CPU helper matching `XRAY_COLORIZER_FS` hue curve (returns `[r, g, b]` in 0..255). */
export function xrayDualEnergyRgb(organic: number, inorganic: number, metal: number): [number, number, number] {
  const ah = 11 * Math.max(0, organic) + 30 * Math.max(0, inorganic) + 150 * Math.max(0, metal);
  const al = 1.45 * 11 * Math.max(0, organic) + 2.2 * 30 * Math.max(0, inorganic) + 3.1 * 150 * Math.max(0, metal);
  const ratio = ah > 1e-4 ? al / ah : 1.45;
  const k = Math.max(0, Math.min(1, (ratio - 1.45) / (3.1 - 1.45)));
  const org = [1.0, 0.52, 0.1];
  const ino = [0.45, 0.92, 0.2];
  const met = [0.18, 0.48, 1.0];
  const mix = (a: number[], b: number[], t: number): [number, number, number] => [
    Math.round((a[0] + (b[0] - a[0]) * t) * 255),
    Math.round((a[1] + (b[1] - a[1]) * t) * 255),
    Math.round((a[2] + (b[2] - a[2]) * t) * 255),
  ];
  return k < 0.42 ? mix(org, ino, smoothstepJS(0.02, 0.42, k)) : mix(ino, met, smoothstepJS(0.45, 0.82, k));
}

// ─── 2. Radiometric Thermal Camera + 8-Stop IRON Palette ──────────────────────

export const THERMAL_IRON_STOPS: ReadonlyArray<readonly [number, readonly [number, number, number]]> = [
  [0.0, [0, 0, 8]],
  [0.1, [18, 5, 84]],
  [0.25, [77, 8, 148]],
  [0.4, [153, 18, 148]],
  [0.55, [219, 51, 82]],
  [0.7, [250, 120, 18]],
  [0.86, [255, 191, 33]],
  [1.0, [255, 250, 219]],
];

export const THERMAL_RADIOMETRIC_GLSL = /* glsl */ `
float thermalEnvTemp(vec3 R) {
  if (R.y > 0.0) {
    float k = pow(clamp(R.y, 0.0, 1.0), 0.55);
    return mix(-11.0, -26.0, k);
  }
  return mix(-7.5, -8.5, clamp(-R.y * 2.0, 0.0, 1.0));
}

float thermalApparentTemp(float trueTempC, float emissivity, vec3 N, vec3 V) {
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float e = emissivity * (1.0 - 0.55 * pow(1.0 - ndv, 5.0));
  vec3 R = reflect(-V, N);
  return e * trueTempC + (1.0 - e) * thermalEnvTemp(R);
}`;

export const THERMAL_IRON_GLSL = /* glsl */ `
vec3 thermalIronPalette(float v) {
  v = clamp(v, 0.0, 1.0);
  vec3 c0 = vec3(0.00, 0.00, 0.03);
  vec3 c1 = vec3(0.07, 0.02, 0.33);
  vec3 c2 = vec3(0.30, 0.03, 0.58);
  vec3 c3 = vec3(0.60, 0.07, 0.58);
  vec3 c4 = vec3(0.86, 0.20, 0.32);
  vec3 c5 = vec3(0.98, 0.47, 0.07);
  vec3 c6 = vec3(1.00, 0.75, 0.13);
  vec3 c7 = vec3(1.00, 0.98, 0.86);
  if (v < 0.10) return mix(c0, c1, v / 0.10);
  if (v < 0.25) return mix(c1, c2, (v - 0.10) / 0.15);
  if (v < 0.40) return mix(c2, c3, (v - 0.25) / 0.15);
  if (v < 0.55) return mix(c3, c4, (v - 0.40) / 0.15);
  if (v < 0.70) return mix(c4, c5, (v - 0.55) / 0.15);
  if (v < 0.86) return mix(c5, c6, (v - 0.70) / 0.16);
  return mix(c6, c7, (v - 0.86) / 0.14);
}`;

export function sampleThermalIronRgb(norm01: number): [number, number, number] {
  const v = Math.max(0, Math.min(1, norm01));
  for (let i = 0; i < THERMAL_IRON_STOPS.length - 1; i++) {
    const [t0, c0] = THERMAL_IRON_STOPS[i];
    const [t1, c1] = THERMAL_IRON_STOPS[i + 1];
    if (v <= t1) {
      const k = (v - t0) / Math.max(1e-6, t1 - t0);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * k),
        Math.round(c0[1] + (c1[1] - c0[1]) * k),
        Math.round(c0[2] + (c1[2] - c0[2]) * k),
      ];
    }
  }
  return [255, 250, 219];
}

// ─── 3. Object-Space Anti-Swimming Bayer 8x8 1-Bit Dither ─────────────────────

export const BAYER8_MATRIX: readonly number[] = [
  0, 32, 8, 40, 2, 34, 10, 42,
  48, 16, 56, 24, 50, 18, 58, 26,
  12, 44, 4, 36, 14, 46, 6, 38,
  60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41,
  51, 19, 59, 27, 49, 17, 57, 25,
  15, 47, 7, 39, 13, 45, 5, 37,
  63, 31, 55, 23, 61, 29, 53, 21,
];

export function bayer8Threshold(x: number, y: number): number {
  const xi = ((Math.floor(x) % 8) + 8) % 8;
  const yi = ((Math.floor(y) % 8) + 8) % 8;
  return (BAYER8_MATRIX[yi * 8 + xi] + 0.5) / 64.0;
}

export const BAYER8_GLSL = /* glsl */ `
float bayer8(vec2 p) {
  int x = int(mod(p.x, 8.0));
  int y = int(mod(p.y, 8.0));
  int M[64] = int[64](
    0,32,8,40,2,34,10,42,48,16,56,24,50,18,58,26,
    12,44,4,36,14,46,6,38,60,28,52,20,62,30,54,22,
    3,35,11,43,1,33,9,41,51,19,59,27,49,17,57,25,
    15,47,7,39,13,45,5,37,63,31,55,23,61,29,53,21
  );
  return (float(M[y * 8 + x]) + 0.5) / 64.0;
}`;

export const OCT_NORMAL_GLSL = /* glsl */ `
vec2 octEncode(vec3 n) {
  n /= (abs(n.x) + abs(n.y) + abs(n.z));
  vec2 s = vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  vec2 p = n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * s;
  return p * 0.5 + 0.5;
}
vec3 octDecode(vec2 e) {
  e = e * 2.0 - 1.0;
  vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  float t = clamp(-n.z, 0.0, 1.0);
  n.x += n.x >= 0.0 ? -t : t;
  n.y += n.y >= 0.0 ? -t : t;
  return normalize(n);
}`;

// ─── 4. Exact Felzenszwalb EDT + Copperplate Burin Taper ──────────────────────

export function edt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}

/** Exact 2D Euclidean Distance Transform (0 at mask==0, distance in px inside mask==1). */
export function edt2d(mask: Uint8Array, width: number, height: number): Float32Array {
  const grid = new Float64Array(width * height);
  for (let i = 0; i < grid.length; i++) grid[i] = mask[i] ? 1e20 : 0;
  const n = Math.max(width, height);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) f[y] = grid[y * width + x];
    edt1d(f, height, d, v, z);
    for (let y = 0; y < height; y++) grid[y * width + x] = d[y];
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) f[x] = grid[y * width + x];
    edt1d(f, width, d, v, z);
    for (let x = 0; x < width; x++) grid[y * width + x] = d[x];
  }
  const out = new Float32Array(grid.length);
  for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(grid[i]);
  return out;
}

/** Classic copperplate burin stroke width: swells mid-run and lifts out to a fine point at both ends. */
export function burinTaperWidth(u01: number, baseWidth: number, lengthPx: number, taperPx = 10, swell = 0.8): number {
  const u = Math.max(0, Math.min(1, u01));
  const tp = Math.max(taperPx, lengthPx * 0.22);
  const edgeDist = Math.min(u * lengthPx, (1 - u) * lengthPx);
  let w = baseWidth * ((1 - swell) + swell * Math.pow(Math.sin(Math.PI * u), 0.7));
  if (edgeDist < tp) w *= Math.pow(Math.max(0, edgeDist) / tp, 0.8);
  return w;
}

// ─── 5. Dry-Erase Whiteboard Stroke Physics ───────────────────────────────────

export function chaikinSmooth(flatPts: number[], iterations = 1): number[] {
  let p = flatPts.slice();
  for (let k = 0; k < iterations; k++) {
    if (p.length < 6) break;
    const o = [p[0], p[1]];
    for (let i = 0; i < p.length - 2; i += 2) {
      const ax = p[i];
      const ay = p[i + 1];
      const bx = p[i + 2];
      const by = p[i + 3];
      o.push(ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25, ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75);
    }
    o.push(p[p.length - 2], p[p.length - 1]);
    p = o;
  }
  return p;
}

export function resamplePolyline(flatPts: number[], step: number): number[] {
  if (flatPts.length < 4) return flatPts.slice();
  const o = [flatPts[0], flatPts[1]];
  let carry = 0;
  for (let i = 2; i < flatPts.length; i += 2) {
    const ax = flatPts[i - 2];
    const ay = flatPts[i - 1];
    const bx = flatPts[i];
    const by = flatPts[i + 1];
    const d = Math.hypot(bx - ax, by - ay);
    if (d < 1e-6) continue;
    let s = step - carry;
    while (s <= d) {
      o.push(ax + ((bx - ax) * s) / d, ay + ((by - ay) * s) / d);
      s += step;
    }
    carry = d - (s - step);
  }
  const n = flatPts.length;
  if (Math.hypot(o[o.length - 2] - flatPts[n - 2], o[o.length - 1] - flatPts[n - 1]) > step * 0.25) {
    o.push(flatPts[n - 2], flatPts[n - 1]);
  }
  return o;
}

function detHash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function detValueNoise(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return detHash(i) * (1 - u) + detHash(i + 1) * u;
}

/** Applies deterministic hand wobble along the stroke normal (no Math.random). */
export function wobbleStroke(flatPts: number[], seed = 1, jitter = 1.0, wavelength = 220): number[] {
  if (flatPts.length < 6 || jitter <= 0) return flatPts.slice();
  const q = flatPts.slice();
  let s = 0;
  for (let i = 0; i < flatPts.length; i += 2) {
    const j = Math.min(i, flatPts.length - 4);
    const tx = flatPts[j + 2] - flatPts[j];
    const ty = flatPts[j + 3] - flatPts[j + 1];
    const tl = Math.hypot(tx, ty) || 1;
    if (i > 0) s += Math.hypot(flatPts[i] - flatPts[i - 2], flatPts[i + 1] - flatPts[i - 1]);
    const off =
      jitter *
      2.6 *
      ((detValueNoise(s / wavelength + seed * 7.31) - 0.5) * 2 +
        0.45 * (detValueNoise(s / (wavelength * 0.23) + seed * 3.1) - 0.5));
    q[i] = flatPts[i] - (ty / tl) * off;
    q[i + 1] = flatPts[i + 1] + (tx / tl) * off;
  }
  return q;
}

// ─── 6. Deterministic Agent/Blob Simulation Core ──────────────────────────────

export interface BlobSimParams {
  arenaHalf: number;
  foodCount: number;
  initialPop: number;
  senseRadius: number;
  eatRadius: number;
  energyCoef: number;
  daySec: number;
  dt: number;
  mutationStd: number;
  seed: number;
  speedMin: number;
  speedMax: number;
}

export interface BlobGenSummary {
  gen: number;
  pop: number;
  ate0: number;
  ate1: number;
  ate2: number;
  nextPop: number;
  meanSpeed: number;
}

export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DEFAULT_BLOB_SIM: BlobSimParams = {
  arenaHalf: 14,
  foodCount: 180,
  initialPop: 80,
  senseRadius: 3.2,
  eatRadius: 0.55,
  energyCoef: 0.7,
  daySec: 20,
  dt: 0.1,
  mutationStd: 0.09,
  seed: 11,
  speedMin: 0.6,
  speedMax: 1.9,
};

/** 100% deterministic multi-generation foraging simulation (economics / game-theory / bio explainers). */
export function runDeterministicBlobSim(generations = 6, overrides: Partial<BlobSimParams> = {}): BlobGenSummary[] {
  const P: BlobSimParams = { ...DEFAULT_BLOB_SIM, ...overrides };
  const rand = mulberry32(P.seed);
  const gauss = () => {
    let u = 0;
    for (let i = 0; i < 6; i++) u += rand();
    return (u - 3) / Math.sqrt(0.5);
  };
  let pop = Array.from({ length: P.initialPop }, () => ({
    s: P.speedMin + (P.speedMax - P.speedMin) * rand(),
    x: 0,
    z: 0,
    h: 0,
    e: 1,
    ate: 0,
  }));
  const out: BlobGenSummary[] = [];
  for (let g = 1; g <= generations; g++) {
    const food = Array.from({ length: P.foodCount }, () => ({
      x: (rand() * 2 - 1) * (P.arenaHalf - 1),
      z: (rand() * 2 - 1) * (P.arenaHalf - 1),
      eaten: false,
    }));
    for (const b of pop) {
      b.x = (rand() * 2 - 1) * P.arenaHalf;
      b.z = (rand() * 2 - 1) * P.arenaHalf;
      b.h = rand() * Math.PI * 2;
      b.e = 1;
      b.ate = 0;
    }
    const sense2 = P.senseRadius * P.senseRadius;
    const eat2 = P.eatRadius * P.eatRadius;
    for (let t = 0; t < P.daySec; t += P.dt) {
      let active = 0;
      for (const b of pop) {
        if (b.ate >= 2 || b.e <= 0) continue;
        active++;
        let best = -1;
        let bd = sense2;
        for (let i = 0; i < food.length; i++) {
          if (food[i].eaten) continue;
          const d = (food[i].x - b.x) ** 2 + (food[i].z - b.z) ** 2;
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
        if (best >= 0) b.h = Math.atan2(food[best].z - b.z, food[best].x - b.x);
        else b.h += (rand() - 0.5) * 0.5;
        b.x = Math.max(-P.arenaHalf, Math.min(P.arenaHalf, b.x + Math.cos(b.h) * b.s * P.dt));
        b.z = Math.max(-P.arenaHalf, Math.min(P.arenaHalf, b.z + Math.sin(b.h) * b.s * P.dt));
        b.e -= P.energyCoef * b.s * b.s * P.dt;
        if (best >= 0 && (food[best].x - b.x) ** 2 + (food[best].z - b.z) ** 2 < eat2) {
          food[best].eaten = true;
          b.ate++;
        }
      }
      if (!active) break;
    }
    const ate0 = pop.filter((b) => b.ate === 0).length;
    const ate1 = pop.filter((b) => b.ate === 1).length;
    const ate2 = pop.filter((b) => b.ate >= 2).length;
    const next: typeof pop = [];
    for (const b of pop) {
      if (b.ate >= 1) next.push({ s: b.s, x: 0, z: 0, h: 0, e: 1, ate: 0 });
      if (b.ate >= 2) next.push({ s: Math.max(0.3, b.s + gauss() * P.mutationStd), x: 0, z: 0, h: 0, e: 1, ate: 0 });
    }
    const meanSpeed = pop.length ? pop.reduce((acc, b) => acc + b.s, 0) / pop.length : 0;
    out.push({ gen: g, pop: pop.length, ate0, ate1, ate2, nextPop: next.length, meanSpeed: Number(meanSpeed.toFixed(4)) });
    pop = next;
    if (!pop.length) break;
  }
  return out;
}

// ─── 7. NOAA Meeus Solar Position + Three.js Sun Vector ───────────────────────

export function computeSolarPosition(
  year: number,
  month: number,
  day: number,
  utcHours: number,
  lat: number,
  lon: number,
): { altitudeDeg: number; azimuthDeg: number } {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  const jd = Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + b - 1524.5 + utcHours / 24;
  const t = (jd - 2451545.0) / 36525.0;
  const l0 = (((280.46646 + t * (36000.76983 + t * 0.0003032)) % 360) + 360) % 360;
  const mm = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const ecc = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const deg = (r: number) => (r * 180) / Math.PI;
  const c =
    Math.sin(rad(mm)) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    Math.sin(rad(2 * mm)) * (0.019993 - 0.000101 * t) +
    Math.sin(rad(3 * mm)) * 0.000289;
  const lam = l0 + c - 0.00569 - 0.00478 * Math.sin(rad(125.04 - 1934.136 * t));
  const eps0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(rad(125.04 - 1934.136 * t));
  const dec = deg(Math.asin(Math.sin(rad(eps)) * Math.sin(rad(lam))));
  const yy = Math.tan(rad(eps / 2)) ** 2;
  const eqt =
    4 *
    deg(
      yy * Math.sin(2 * rad(l0)) -
        2 * ecc * Math.sin(rad(mm)) +
        4 * ecc * yy * Math.sin(rad(mm)) * Math.cos(2 * rad(l0)) -
        0.5 * yy * yy * Math.sin(4 * rad(l0)) -
        1.25 * ecc * ecc * Math.sin(2 * rad(mm)),
    );
  const tst = (((utcHours * 60 + eqt + 4 * lon) % 1440) + 1440) % 1440;
  const ha = tst / 4 - 180;
  const cosZen = Math.max(
    -1,
    Math.min(1, Math.sin(rad(lat)) * Math.sin(rad(dec)) + Math.cos(rad(lat)) * Math.cos(rad(dec)) * Math.cos(rad(ha))),
  );
  const zen = deg(Math.acos(cosZen));
  const az =
    (deg(Math.atan2(Math.sin(rad(ha)), Math.cos(rad(ha)) * Math.sin(rad(lat)) - Math.tan(rad(dec)) * Math.cos(rad(lat)))) +
      180 +
      360) %
    360;
  return { altitudeDeg: 90 - zen, azimuthDeg: az };
}

export function solarToThreeVec3(altitudeDeg: number, azimuthDeg: number): [number, number, number] {
  const alt = (altitudeDeg * Math.PI) / 180;
  const az = (azimuthDeg * Math.PI) / 180;
  const ca = Math.cos(alt);
  return [ca * Math.sin(az), Math.sin(alt), -ca * Math.cos(az)];
}
