/**
 * Deterministic Liquid Spring Physics & OKLab Distortion-Wave Reveal (`liquidWaveTransition.ts`).
 *
 * Springs & `pressedLens()` ported from MIT `bilalgursen/liquid-glass`
 * (Copyright (c) 2026 Bilal Abdullah Gürşen).
 * OKLab wave shader adapted from MIT Distortion Waves 0.1.0 by Jakub Antalik
 * (`github.com/Jakubantalik/Libraries.dev`, via `bilalgursen/liquid-glass/glass-wave-renderer.ts`,
 * Copyright (c) 2026 Jakub Antalik).
 *
 * Strictly deterministic for headless frame-stepped capture (`t = frame / fps`, zero `Date.now()` / `rAF`).
 */

export interface SpringState {
  x: number;
  v: number;
}

export interface SpringConfig {
  omega: number;
  zeta: number;
}

/** Damped spring toward `target` (omega = angular speed, zeta = damping ratio; 1 = critical). */
export function stepSpring(
  s: SpringState,
  target: number,
  omega: number,
  zeta: number,
  dt: number,
): boolean {
  const d = s.x - target;
  if (zeta > 0.9995) {
    const b = s.v + omega * d;
    const e = Math.exp(-omega * dt);
    s.x = target + (d + b * dt) * e;
    s.v = (s.v - omega * b * dt) * e;
  } else {
    const wd = omega * Math.sqrt(Math.max(1e-6, 1 - zeta * zeta));
    const b = (s.v + zeta * omega * d) / wd;
    const e = Math.exp(-zeta * omega * dt);
    const cos = Math.cos(wd * dt);
    const sin = Math.sin(wd * dt);
    const x = (d * cos + b * sin) * e;
    s.x = target + x;
    s.v = e * wd * (b * cos - d * sin) - zeta * omega * x;
  }
  const settled =
    Math.abs(s.x - target) < 5e-4 * Math.max(1, Math.abs(target)) &&
    Math.abs(s.v) < 0.005;
  if (settled) {
    s.x = target;
    s.v = 0;
  }
  return !settled;
}

/** Deterministic closed-form spring position at elapsed seconds `tSec` (zero state drift). */
export function evaluateSpringAtTime(
  from: number,
  target: number,
  cfg: SpringConfig,
  tSec: number,
): number {
  if (tSec <= 0) return from;
  const s: SpringState = { x: from, v: 0 };
  stepSpring(s, target, cfg.omega, cfg.zeta, tSec);
  return s.x;
}

/** Hero press spring (pressSpeed 16, pressBounce 0.4). */
export const PRESS: SpringConfig = { omega: 16, zeta: 0.6 };
/** Out-of-phase liquid wobble swell springs (X vs Y oscillate cleanly). */
export const HOVER_X: SpringConfig = { omega: 17, zeta: 0.42 };
export const HOVER_Y: SpringConfig = { omega: 12, zeta: 0.34 };
/** Crisp editorial entrance matched to cubic-bezier(0.16, 1, 0.3, 1). */
export const GLASS_SETTLE: SpringConfig = { omega: 14, zeta: 0.88 };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const saturate = (v: number) => Math.max(0, Math.min(1, v));

export interface GlassOptics {
  refraction: number;
  restRefraction: number;
  bevelWidth: number;
  cornerRadius: number;
  magnification: number;
  dispersion: number;
  blurCenter: number;
  blurEdge: number;
  frostBlur: number;
  rimIntensity: number;
  topReflection: number;
  innerShading: number;
  causticStrength: number;
  shadowOpacity: number;
  shadowSoftness: number;
  shadowOffset: number;
}

export const sliderOptics: GlassOptics = {
  refraction: 37,
  restRefraction: 6,
  bevelWidth: 62,
  cornerRadius: 126,
  magnification: 0,
  dispersion: 0.12,
  blurCenter: 0.35,
  blurEdge: 2.2,
  frostBlur: 4,
  rimIntensity: 0.55,
  topReflection: 0.3,
  innerShading: 0.1,
  causticStrength: 0.08,
  shadowOpacity: 0.12,
  shadowSoftness: 34,
  shadowOffset: 22,
};

export interface PressedLensResult {
  hx: number;
  hy: number;
  radius: number;
  bevel: number;
  refract: number;
  mag: number;
  disp: number;
  blurCenter: number;
  blurEdge: number;
  frost: number;
  rim: number;
  caustic: number;
  inner: number;
  topRefl: number;
  shadowOpacity: number;
  shadowSoftness: number;
  shadowOffset: number;
}

/** Morph between resting pill and pressed liquid lens (`press` may overshoot 0..1 with spring). */
export function pressedLens(
  press: number,
  rest: { w: number; h: number },
  lens: { w: number; h: number },
  frostAtRest: number,
  o: GlassOptics = sliderOptics,
): PressedLensResult {
  const p = Math.max(-0.12, Math.min(1.15, press));
  const pc = saturate(press);
  const hx = lerp(rest.w / 2, lens.w / 2, p);
  const hy = lerp(rest.h / 2, lens.h / 2, p);
  const frost = frostAtRest * (1 - pc);
  const clear = 1 - frost;
  return {
    hx,
    hy,
    radius: Math.min(lerp(rest.h / 2, o.cornerRadius, pc), Math.min(hx, hy) - 1),
    bevel: Math.max(lerp(rest.h * 0.42, o.bevelWidth, pc), 2),
    refract: lerp(o.restRefraction, o.refraction, pc) * lerp(0.06, 1, clear),
    mag: o.magnification * pc,
    disp: o.dispersion * clear,
    blurCenter: lerp(o.blurCenter, o.frostBlur, frost),
    blurEdge: lerp(o.blurEdge, o.frostBlur, frost),
    frost,
    rim: o.rimIntensity * lerp(0.04, 1, clear),
    caustic: o.causticStrength * clear,
    inner: o.innerShading * clear,
    topRefl: o.topReflection * clear,
    shadowOpacity: o.shadowOpacity * lerp(0.55, 1, pc) * clear,
    shadowSoftness: o.shadowSoftness * lerp(0.6, 1, pc),
    shadowOffset: o.shadowOffset * lerp(0.5, 1, pc),
  };
}

/**
 * Compact WebGL2 / GLSL ES 3.00 OKLab wave reveal shader with 5-tap chromatic dispersion
 * and explicit `textureLod(..., 0.0)` sampling (zero branch derivative glitches on SwANGLE).
 * MIT License — Copyright (c) 2026 Jakub Antalik (adapted from Distortion Waves 0.1.0).
 */
export const LIQUID_WAVE_GLSL3_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform vec2 uSize;
uniform float uProgress;      // 0..1 deterministic reveal progress
uniform float uTime;          // frame / fps
uniform float uSwell;         // organic wave ripple amplitude
uniform float uDispersion;    // 5-tap RGB split px
uniform vec3 uBandA;          // OKLab front tint A
uniform vec3 uBandB;          // OKLab front tint B

const vec3 WAVE_SPECTRUM[5] = vec3[5](
  vec3(0.571, 0.000, 0.000),
  vec3(0.343, 0.206, 0.000),
  vec3(0.086, 0.588, 0.086),
  vec3(0.000, 0.206, 0.343),
  vec3(0.000, 0.000, 0.571)
);

vec3 wOklabToSRGB(vec3 c) {
  float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  l = l * l * l; m = m * m * m; s = s * s * s;
  vec3 lin = clamp(vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  ), 0.0, 1.0);
  return mix(12.92 * lin, 1.055 * pow(max(lin, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), lin));
}

vec3 sampleDisp(sampler2D tex, vec2 uv, vec2 split) {
  if (dot(split, split) < 1e-7) {
    return textureLod(tex, clamp(uv, vec2(0.001), vec2(0.999)), 0.0).rgb;
  }
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    float along = float(i) / 4.0 * 2.0 - 1.0;
    acc += textureLod(tex, clamp(uv + split * along, vec2(0.001), vec2(0.999)), 0.0).rgb * WAVE_SPECTRUM[i];
  }
  return acc;
}

float wDither(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5;
}

void main() {
  vec2 p = vUv * uSize;
  float diag = (vUv.x * 0.72 + vUv.y * 0.28);
  float bend = 0.62 * sin(vUv.x * 5.8 + uTime * 1.1) + 0.38 * sin(vUv.x * 12.18 - uTime * 1.5 + 1.7);
  float front = (uProgress * 1.32 - 0.16) + bend * uSwell * 0.045;
  float d = diag - front;

  float bandW = 0.11;
  float lensMask = exp(-pow(abs(d) / bandW, 2.0));
  float reveal = smoothstep(0.035, -0.035, d);

  vec2 normDir = normalize(vec2(0.72, 0.28));
  vec2 offset = normDir * lensMask * (uDispersion / max(uSize.x, 1.0)) * 2.4;
  vec3 colFrom = sampleDisp(uFrom, vUv - offset * 0.6, offset);
  vec3 colTo = sampleDisp(uTo, vUv + offset * 0.6, offset);
  vec3 base = mix(colFrom, colTo, reveal);

  vec3 bandLab = mix(uBandA, uBandB, smoothstep(-0.5, 0.5, bend));
  vec3 tint = wOklabToSRGB(bandLab);
  vec3 outRgb = base + tint * lensMask * 0.36;
  outRgb = clamp(outRgb + wDither(p) / 255.0, 0.0, 1.0);
  outColor = vec4(outRgb, 1.0);
}
`;
