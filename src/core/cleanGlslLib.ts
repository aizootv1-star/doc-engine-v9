/**
 * MIT-Safe Original GLSL Utility Library (`cleanGlslLib.ts`).
 *
 * Clean alternative to `patriciogonzalezvivo/lygia` — intentionally built from scratch
 * because LYGIA ships under the **Prosperity Public License 3.0.0** (only a 30-day
 * commercial trial, unsuitable for permanent monetized YouTube production without a
 * paid Patron license).
 *
 * Drop these reusable GLSL chunks into Three.js `ShaderMaterial` or `onBeforeCompile`.
 */

export const GLSL_HASH_NOISE = /* glsl */ `
float cgHash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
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

float cgSchlickFresnel(float ndotv, float f0) {
  return f0 + (1.0 - f0) * pow(clamp(1.0 - ndotv, 0.0, 1.0), 5.0);
}

vec3 cgVignette(vec3 col, vec2 uv, float strength, float softness) {
  float d = length(uv - 0.5) * 2.0;
  float v = 1.0 - smoothstep(1.0 - softness, 1.45, d) * strength;
  return col * v;
}

float cgFilmGrain(vec2 uv, float frameSeed) {
  return (cgHash12(uv * 1024.0 + vec2(frameSeed * 17.13, frameSeed * 31.71)) - 0.5);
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
