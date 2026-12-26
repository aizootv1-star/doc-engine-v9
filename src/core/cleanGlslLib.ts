/**
 * MIT-Safe Original GLSL Utility Library (`cleanGlslLib.ts`).
 *
 * Clean alternative to `patriciogonzalezvivo/lygia` — intentionally built from scratch
 * because LYGIA ships under the **Prosperity Public License 3.0.0** (only a 30-day
 * commercial trial, unsuitable for permanent monetized YouTube production without a
 * paid Patron license).
 *
 * Implements core 8-Law PBR Realism GLSL primitives:
 *  - 2D/3D Hash, Value, Perlin, Simplex, Worley cellular, Gabor-like oriented & FBM noise
 *  - Curl-noise advection helper for suspended dust/mist particles
 *  - Toksvig / Kaplanyan geometric specular AA (`dFdx`/`dFdy` normal variance roughness filter)
 *  - Cauchy chromatic dispersion & Beer-Lambert volumetric absorption
 *  - AgX + ACES Filmic tone mapping, linear->sRGB OETF, TPDF/blue-noise-style dither & cos^4 vignette
 */

export const GLSL_HASH_NOISE = /* glsl */ `
float cgHash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float cgHash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 cgHash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

float cgValueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = cgHash12(i + vec2(0.0, 0.0));
  float b = cgHash12(i + vec2(1.0, 0.0));
  float c = cgHash12(i + vec2(0.0, 1.0));
  float d = cgHash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float cgPerlin3D(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n000 = dot(cgHash33(i + vec3(0,0,0)) * 2.0 - 1.0, f - vec3(0,0,0));
  float n100 = dot(cgHash33(i + vec3(1,0,0)) * 2.0 - 1.0, f - vec3(1,0,0));
  float n010 = dot(cgHash33(i + vec3(0,1,0)) * 2.0 - 1.0, f - vec3(0,1,0));
  float n110 = dot(cgHash33(i + vec3(1,1,0)) * 2.0 - 1.0, f - vec3(1,1,0));
  float n001 = dot(cgHash33(i + vec3(0,0,1)) * 2.0 - 1.0, f - vec3(0,0,1));
  float n101 = dot(cgHash33(i + vec3(1,0,1)) * 2.0 - 1.0, f - vec3(1,0,1));
  float n011 = dot(cgHash33(i + vec3(0,1,1)) * 2.0 - 1.0, f - vec3(0,1,1));
  float n111 = dot(cgHash33(i + vec3(1,1,1)) * 2.0 - 1.0, f - vec3(1,1,1));
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
    u.z
  ) * 0.5 + 0.5;
}

float cgSimplex3D(vec3 p) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  vec3 i = floor(p + dot(p, C.yyy));
  vec3 x0 = p - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - 0.5;
  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  m = m * m;
  vec4 n = vec4(
    dot(cgHash33(i) * 2.0 - 1.0, x0),
    dot(cgHash33(i + i1) * 2.0 - 1.0, x1),
    dot(cgHash33(i + i2) * 2.0 - 1.0, x2),
    dot(cgHash33(i + 1.0) * 2.0 - 1.0, x3)
  );
  return 0.5 + 0.5 * 32.0 * dot(m * m, n);
}

float cgWorley2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float minD = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = cgHash33(vec3(i + g, 0.37)).xy;
      vec2 r = g + o - f;
      minD = min(minD, dot(r, r));
    }
  }
  return sqrt(minD);
}

float cgGaborOriented2D(vec2 uv, float freq, float angleRad) {
  vec2 dir = vec2(cos(angleRad), sin(angleRad));
  float carrier = cos(6.2831853 * freq * dot(uv, dir));
  float env = 0.5 + 0.5 * cgPerlin3D(vec3(uv * freq * 0.25, angleRad));
  return clamp(0.5 + 0.5 * carrier * env, 0.0, 1.0);
}

float cgFbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    value += amp * cgValueNoise(p);
    p = rot * p * 2.02;
    amp *= 0.5;
  }
  return value;
}

float cgFbm3D(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * cgSimplex3D(p);
    p = p * 2.04 + vec3(13.1, 7.7, 3.3);
    a *= 0.5;
  }
  return v;
}

vec3 cgCurlNoise3D(vec3 p) {
  float e = 0.05;
  float dx = cgFbm3D(p + vec3(e, 0.0, 0.0)) - cgFbm3D(p - vec3(e, 0.0, 0.0));
  float dy = cgFbm3D(p + vec3(0.0, e, 0.0)) - cgFbm3D(p - vec3(0.0, e, 0.0));
  float dz = cgFbm3D(p + vec3(0.0, 0.0, e)) - cgFbm3D(p - vec3(0.0, 0.0, e));
  return normalize(vec3(dy - dz, dz - dx, dx - dy) + vec3(1e-5));
}
`;

export const GLSL_SDF_PRIMITIVES = /* glsl */ `
float cgSdCircle(vec2 p, float r) {
  return length(p) - r;
}

float cgSdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float cgSdSphere(vec3 p, float r) {
  return length(p) - r;
}

float cgSmin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / max(0.0001, k);
  return min(a, b) - h * h * k * 0.25;
}
`;

export const GLSL_COLOR_OPTICS = /* glsl */ `
vec3 cgAcesFilmic(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 cgAgXApprox(vec3 col) {
  const mat3 agxIn = mat3(
    0.842479062253094, 0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772, 0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104
  );
  const mat3 agxOut = mat3(
    1.19687900512017, -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433, 1.15107367264116
  );
  vec3 v = max(agxIn * max(col, vec3(0.0)), vec3(1e-6));
  v = clamp((log2(v) + 12.47393) / 16.5, 0.0, 1.0);
  vec3 v2 = v * v;
  vec3 v4 = v2 * v2;
  v = 15.5 * v4 * v2 - 40.14 * v4 * v + 31.96 * v4 - 6.868 * v2 * v + 0.4298 * v2 + 0.1191 * v - 0.00232;
  return clamp(agxOut * max(v, vec3(0.0)), 0.0, 1.0);
}

vec3 cgLinearToSrgb(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

/** AgX Punchy look (Benjamin Wrensch Minimal AgX, MIT; ported via Apache-2.0 Mdx2025/prisma-render). */
vec3 cgAgxPunchy(vec3 col) {
  const mat3 agxIn = mat3(
    0.842479062253094, 0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772, 0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104
  );
  const mat3 agxOut = mat3(
    1.19687900512017, -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433, 1.15107367264116
  );
  vec3 v = max(agxIn * max(col, vec3(0.0)), vec3(1e-6));
  v = clamp((log2(v) + 12.47393) / 16.5, 0.0, 1.0);
  vec3 v2 = v * v;
  vec3 v4 = v2 * v2;
  v = 15.5 * v4 * v2 - 40.14 * v4 * v + 31.96 * v4 - 6.868 * v2 * v + 0.4298 * v2 + 0.1191 * v - 0.00232;
  v = pow(max(v, vec3(0.0)), vec3(1.35));
  float grey = dot(v, vec3(0.2126, 0.7152, 0.0722));
  v = vec3(grey) + (v - vec3(grey)) * 1.4;
  return clamp(agxOut * max(v, vec3(0.0)), 0.0, 1.0);
}

/** Khronos PBR Neutral tone mapper (Apache-2.0) — preserves exact product hues below highlight shoulder. */
vec3 cgKhronosNeutral(vec3 col) {
  const float startCompression = 0.8 - 0.04;
  const float desaturation = 0.15;
  vec3 c = max(col, vec3(0.0));
  float x = min(c.r, min(c.g, c.b));
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  c -= vec3(offset);
  float peak = max(c.r, max(c.g, c.b));
  if (peak >= startCompression) {
    float d = 1.0 - startCompression;
    float newPeak = 1.0 - d * d / (peak + d - startCompression);
    c *= newPeak / max(peak, 1e-6);
    float g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
    c = mix(c, vec3(newPeak), g);
  }
  return clamp(c, 0.0, 1.0);
}

/** Turquin (2019) practical GGX multiple-scattering rough-metal energy compensation. */
vec3 cgTurquinGgxEnergy(vec3 f0, float singleScatterE) {
  float e = clamp(singleScatterE, 0.05, 1.0);
  return 1.0 + f0 * ((1.0 - e) / e);
}

float cgF0FromIor(float ior) {
  float k = (ior - 1.0) / max(0.001, ior + 1.0);
  return k * k;
}

float cgSchlickFresnel(float ndotv, float f0) {
  return f0 + (1.0 - f0) * pow(clamp(1.0 - ndotv, 0.0, 1.0), 5.0);
}

vec3 cgBeerLambert(vec3 attenuationColor, float attenuationDist, float travelDist) {
  vec3 sigma = -log(max(attenuationColor, vec3(0.001))) / max(0.001, attenuationDist);
  return exp(-sigma * max(0.0, travelDist));
}

vec3 cgCauchyIorRgb(float baseIor, float dispersionB) {
  // Approximate red (650nm), green (550nm), blue (450nm) wavelengths in micrometers
  return vec3(
    baseIor + dispersionB / (0.65 * 0.65),
    baseIor + dispersionB / (0.55 * 0.55),
    baseIor + dispersionB / (0.45 * 0.45)
  );
}

/** Kaplanyan/Toksvig screen-space geometric specular AA roughness boost. */
float cgSpecularRoughnessAA(vec3 normalW, float baseRoughness) {
  vec3 dndu = dFdx(normalW);
  vec3 dndv = dFdy(normalW);
  float variance = 0.25 * (dot(dndu, dndu) + dot(dndv, dndv));
  float kernelRoughness2 = min(2.0 * variance, 0.18);
  return sqrt(clamp(baseRoughness * baseRoughness + kernelRoughness2, 0.0025, 1.0));
}

vec3 cgVignetteCos4(vec3 col, vec2 uv, float strength) {
  vec2 q = (uv - 0.5) * 1.45;
  float r2 = dot(q, q);
  float cos4 = 1.0 / ((1.0 + r2 * strength) * (1.0 + r2 * strength));
  return col * clamp(cos4, 0.35, 1.0);
}

vec3 cgVignette(vec3 col, vec2 uv, float strength, float softness) {
  float d = length(uv - 0.5) * 2.0;
  float v = 1.0 - smoothstep(1.0 - softness, 1.45, d) * strength;
  return col * v;
}

float cgFilmGrain(vec2 uv, float frameSeed) {
  return (cgHash12(uv * 1024.0 + vec2(frameSeed * 17.13, frameSeed * 31.71)) - 0.5);
}

/** Triangular-PDF (TPDF) dither (-1..1 LSB) to eliminate 8-bit/10-bit dark gradient banding. */
float cgTpdfDither(vec2 pixelCoord, float frameSeed) {
  float r1 = cgHash12(pixelCoord + vec2(frameSeed * 13.7, frameSeed * 29.3));
  float r2 = cgHash12(pixelCoord + vec2(frameSeed * 41.1 + 7.9, frameSeed * 19.9 + 3.1));
  return (r1 + r2 - 1.0);
}

float cgHalftoneDot(vec2 uv, float scale, float luma) {
  vec2 cell = fract(uv * scale) - 0.5;
  float r = sqrt(clamp(1.0 - luma, 0.0, 1.0)) * 0.48;
  return 1.0 - smoothstep(r - 0.05, r + 0.05, length(cell));
}
`;

export function composeCleanGlsl(...chunks: string[]): string {
  return chunks.join("\n\n");
}
