/**
 * SwANGLE-Safe GLSL ES 3.00 Liquid & Frosted Glass UI Shader Primitives (`liquidGlassUiShader.ts`).
 *
 * Extracted and adapted from MIT `bilalgursen/liquid-glass` (Copyright (c) 2026 Bilal Abdullah Gürşen),
 * preserving upstream MIT credits cited in `glass-surface.tsx`:
 *   - Bilal Abdullah Gürşen (`bilalgursen/liquid-glass`, MIT)
 *   - `Glass-HQ` (MIT), `unzoid/liquid-glass` (`corners.glsl` squircle 0.8125, MIT),
 *     `0kzh/glisse` (bezel bend + mip-matched dispersion, MIT), `iyinchao`, Jakub Antalik, `glimm.dev`.
 *
 * Modifications for `doc-engine-v9` headless CPU SwANGLE stability:
 *   - Removed desktop-only `KEEP` frame-cache, `sampler2DArray uKeptPic`, and `floatBitsToUint`.
 *   - Always uses `textureLod(..., lod)` inside branches to eliminate derivative speckles.
 *   - Reuses `src/core/cleanGlslLib.ts` physical optics (`cgF0FromIor`, `cgSchlickFresnel`,
 *     `cgBeerLambert`, `cgCauchyIorRgb`).
 *   - Requires `glslVersion: THREE.GLSL3` when mounted in Three.js `ShaderMaterial` / `RawShaderMaterial`.
 */

import { GLSL_COLOR_OPTICS } from "./cleanGlslLib";

export const LIQUID_GLASS_UI_VERT_GLSL3 = /* glsl */ `#version 300 es
precision highp float;
in vec3 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const LIQUID_GLASS_UI_FRAG_GLSL3 = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uBackdrop;
uniform vec2 uResolution;
uniform vec2 uHalf;           // half width/height in design units
uniform vec4 uCorners;        // per-corner radii (tl, tr, br, bl)
uniform float uSquircle;      // 0..1 (1 = Apple iOS 0.8125 smoothing)
uniform float uUnit;          // device px per design unit
uniform float uBevel;         // bezel width in design units
uniform float uRefract;       // refraction shift strength
uniform float uDispersion;    // chromatic spread along bezel bend
uniform float uFrostSigma;    // 0 = clear liquid, >0 = frosted spiral sigma
uniform float uFrostMix;      // 0 = clear liquid glass, 1 = matte frosted glass
uniform float uRim;           // directional specular rim intensity
uniform float uCaustic;       // warm bottom caustic glow strength
uniform vec3 uTintColor;      // Beer-Lambert glass tint color
uniform float uTintDensity;   // Beer-Lambert tint attenuation density
uniform float uBodyX;         // optional horizontal offset
uniform vec4 uDrop;           // (x, radius, smoothK, unused)
uniform float uDropCount;     // 0..4 chain droplets
uniform vec4 uDrops[4];       // (x, y, radius, smoothK)
uniform vec4 uBlob;           // secondary metaball box (cx, cy, hx, hy)
uniform vec2 uBlobShape;      // (radius, bridgeSoftnessK)
uniform vec2 uBlobNeck;       // (neckCenterX, neckWidth)
uniform vec2 uBlobFade;       // (fadeAmount, fadeDepth)
uniform vec2 uLightDir;       // normalized key light direction (2D)
uniform float uFrameSeed;     // deterministic frame seed for TPDF dither

${GLSL_COLOR_OPTICS}

// Corners that ease into straight edges: squircle smoothing 0.8125 (unzoid/liquid-glass, MIT).
vec2 lgSquircleTurn(float s, float psi) {
  float from = 1.5707963 - 0.7853982 * s;
  if (s < 1e-3 || psi <= from) return vec2(1.0, 0.0);
  float span = 1.5707963 + atan(s) - from;
  float root = sqrt(1.0 + s * s);
  float m1 = s * root * span;
  float k1 = s * s * (-0.76417 + s * (0.00658 + s * (1.63745 - 0.77474 * s)));
  float k2 = s * s * (0.29963 + s * (-0.15395 + s * (0.60184 + 0.57503 * s)));
  float u = clamp((psi - from) / span, 0.0, 1.0);
  float v = 1.0 - u;
  float bump = u * u * v * v;
  float bumps = 2.0 * u * v * v - 2.0 * u * u * v;
  float at = 1.0 + u * u * ((3.0 - 2.0 * u) * (root - 1.0) + (u - 1.0) * m1) + k1 * bump + k2 * bump * u;
  float slope = u * (6.0 * v * (root - 1.0) + (3.0 * u - 2.0) * m1) + k1 * bumps + k2 * (bumps * u + bump);
  return vec2(at, slope / span);
}

float lgSquircle(vec2 p, vec2 b, float r, float much) {
  r = min(r, min(b.x, b.y));
  vec2 q = abs(p) - b + r;
  float edge = max(q.x, q.y) - r;
  if (r < 1e-3) return edge;
  vec2 s = clamp(b / r - 1.0, 0.0, 0.8125 * much);
  float span = length(q);
  if (span < 1e-4 || q.y < -s.y * q.x || q.x < -s.x * q.y) return edge;
  float phi = atan(q.y, q.x);
  bool top = phi > 0.7853982;
  vec2 turn = lgSquircleTurn(top ? s.x : s.y, top ? phi : 1.5707963 - phi);
  float slope = turn.y / turn.x;
  return max((span - r * turn.x) * inversesqrt(1.0 + slope * slope), edge);
}

float lgRoundRect(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float lgMelt(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (a - b) / max(k, 1e-3), 0.0, 1.0);
  return mix(a, b, h) - k * h * (1.0 - h);
}

float lgBodyShape(vec2 p) {
  vec2 bp = p - vec2(uBodyX, 0.0);
  float r = bp.x < 0.0 ? (bp.y < 0.0 ? uCorners.x : uCorners.w) : (bp.y < 0.0 ? uCorners.y : uCorners.z);
  float body = uSquircle > 0.0 ? lgSquircle(bp, uHalf, r, uSquircle) : lgRoundRect(bp, uHalf, r);
  if (uDrop.y > 0.0) {
    float d = length(p - vec2(uDrop.x, 0.0)) - uDrop.y;
    body = lgMelt(d, body, max(uDrop.z, 1e-3));
  }
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uDropCount) break;
    float di = length(p - uDrops[i].xy) - uDrops[i].z;
    body = lgMelt(di, body, max(uDrops[i].w, 1e-3));
  }
  return body;
}

float lgBlobSoft(vec2 p) {
  float k = uBlobShape.y;
  if (uBlobNeck.y > 0.0) {
    float n = (p.x - uBlobNeck.x) / uBlobNeck.y;
    k *= exp(0.2 - sqrt(n * n + 0.04));
  }
  if (uBlobFade.x > 0.0) {
    float sgn = uBlob.y >= 0.0 ? 1.0 : -1.0;
    float back = smoothstep(-uHalf.y, -uHalf.y + 2.0 * uHalf.y * max(uBlobFade.y, 0.01), p.y * sgn);
    k *= mix(1.0, back, uBlobFade.x);
  }
  return max(k, 1e-3);
}

float lgSelfShape(vec2 p) {
  float s = lgBodyShape(p);
  if (uBlobShape.y <= 0.0) return s;
  float blob = uSquircle > 0.0
    ? lgSquircle(p - uBlob.xy, uBlob.zw, uBlobShape.x, 1.0)
    : lgRoundRect(p - uBlob.xy, uBlob.zw, uBlobShape.x);
  return lgMelt(blob, s, lgBlobSoft(p));
}

vec2 lgGrad(vec2 p) {
  const float e = 0.6;
  return normalize(vec2(
    lgSelfShape(p + vec2(e, 0.0)) - lgSelfShape(p - vec2(e, 0.0)),
    lgSelfShape(p + vec2(0.0, e)) - lgSelfShape(p - vec2(0.0, e))
  ) + vec2(1e-5));
}

vec2 lgToUv(vec2 pDesign) {
  vec2 px = pDesign * uUnit + uResolution * 0.5;
  return clamp(px / max(uResolution, vec2(1.0)), vec2(0.001), vec2(0.999));
}

// 32-tap golden-angle spiral frost blur (SwANGLE-safe explicit textureLod).
vec3 lgFrosted(vec2 p, float sigma) {
  float lod = max(log2(max(sigma * 0.8 * uUnit, 1.0)) - 0.5, 0.0);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 32; i++) {
    float f = float(i) + 0.5;
    float r = sqrt(f / 32.0) * 2.5 * sigma;
    float a = f * 2.39996323;
    float w = exp(-0.5 * r * r / max(sigma * sigma, 1e-4));
    sum += textureLod(uBackdrop, lgToUv(p + r * vec2(cos(a), sin(a))), lod).rgb * w;
    total += w;
  }
  return sum / max(total, 1e-4);
}

// 7-tap Glisse bezel bend with Cauchy spectral dispersion across RGB wavelengths.
const vec3 LG_SPEC_W[7] = vec3[7](
  vec3(0.42, 0.00, 0.00),
  vec3(0.32, 0.14, 0.00),
  vec3(0.18, 0.24, 0.00),
  vec3(0.08, 0.24, 0.08),
  vec3(0.00, 0.24, 0.18),
  vec3(0.00, 0.14, 0.32),
  vec3(0.00, 0.00, 0.42)
);

vec3 lgBentDispersion(vec2 p, vec2 bend, float split, float lod) {
  vec3 iorRgb = cgCauchyIorRgb(1.50, max(0.0, split) * 0.045);
  float normSpan = max(iorRgb.b - iorRgb.r, 1e-4);
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    float along = (float(i) / 6.0) * 2.0 - 1.0;
    float shift = 1.0 + along * split * (0.35 + normSpan * 3.0);
    acc += textureLod(uBackdrop, lgToUv(p + bend * shift), lod).rgb * LG_SPEC_W[i];
  }
  return acc;
}

void main() {
  vec2 p = (vUv * uResolution - uResolution * 0.5) / max(uUnit, 1e-4);
  float d = lgSelfShape(p);
  float aa = max(1.0 / max(uUnit, 1e-4), 0.75);
  float cov = 1.0 - smoothstep(-aa * 0.5, aa * 0.5, d);
  if (cov <= 0.001) {
    fragColor = vec4(0.0);
    return;
  }

  vec2 n = lgGrad(p);
  float inside = max(-d, 0.0);
  float edgeT = clamp(1.0 - inside / max(uBevel, 1.0), 0.0, 1.0);
  float bezelCurve = edgeT * edgeT * (3.0 - 2.0 * edgeT);
  float bendMag = uRefract * bezelCurve * (1.0 - uFrostMix * 0.92);
  vec2 bend = -n * bendMag;

  float lod = max(log2(max(uFrostSigma * 0.45 * uUnit, 1.0)) - 0.5, 0.0);
  vec3 clearCol = lgBentDispersion(p, bend, uDispersion * (1.0 - uFrostMix), lod);
  vec3 frostCol = uFrostSigma > 0.05 ? lgFrosted(p + bend * 0.35, uFrostSigma) : clearCol;
  vec3 col = mix(clearCol, frostCol, clamp(uFrostMix, 0.0, 1.0));

  // Beer-Lambert optical tint absorption (physical color bias without muddy fill).
  col *= cgBeerLambert(max(uTintColor, vec3(0.02)), 1.0, uTintDensity * (0.35 + 0.65 * bezelCurve));

  // Schlick Fresnel specular rim aligned to key light (top-left default).
  float ndotv = clamp(1.0 - bezelCurve * 0.85, 0.0, 1.0);
  float f0 = cgF0FromIor(1.52);
  float fresnel = cgSchlickFresnel(ndotv, f0);
  float lightAlign = 0.5 + 0.5 * dot(-n, normalize(uLightDir));
  float rimArc = smoothstep(0.0, 1.0, bezelCurve) * (0.35 + 0.65 * lightAlign);
  col += vec3(0.92, 0.97, 1.0) * fresnel * rimArc * uRim * 1.4;

  // Warm bottom internal caustic bounce for physical liquid lens depth.
  float bottomFactor = smoothstep(-0.1, 0.9, p.y / max(uHalf.y, 1.0));
  col += vec3(1.0, 0.88, 0.68) * uCaustic * bottomFactor * bezelCurve * (1.0 - uFrostMix * 0.85);

  // Subtle TPDF anti-banding dither (prevents 8-bit yuv420p gradient banding).
  float dith = (cgHash12(vUv * uResolution + vec2(uFrameSeed * 13.7, uFrameSeed * 29.3))
              + cgHash12(vUv * uResolution + vec2(uFrameSeed * 41.1, uFrameSeed * 19.9)) - 1.0) * (1.0 / 255.0);
  col = clamp(col + dith, 0.0, 1.0);

  fragColor = vec4(col, cov);
}
`;

export const LIQUID_GLASS_SHADER_META = {
  glslVersion: "300 es" as const,
  swangleSafe: true,
  dispersionTaps: 7,
  frostSpiralTaps: 32,
  goldenAngleRad: 2.39996323,
  squircleSmoothing: 0.8125,
  upstreamCredits: [
    "bilalgursen/liquid-glass (MIT, © 2026 Bilal Abdullah Gürşen)",
    "unzoid/liquid-glass corners.glsl (MIT)",
    "0kzh/glisse bezel bend + dispersion (MIT)",
    "Glass-HQ / iyinchao / Jakub Antalik / glimm.dev (MIT)",
  ],
};
