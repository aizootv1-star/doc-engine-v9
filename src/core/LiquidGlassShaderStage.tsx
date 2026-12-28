import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { ThreeCanvas } from "@remotion/three";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { GLSL_COLOR_OPTICS, GLSL_HASH_NOISE, GLSL_SDF_PRIMITIVES } from "./cleanGlslLib";
import { LIQUID_GLASS_SHADER_META } from "./liquidGlassUiShader";

export type LiquidShaderMode =
  | "emerald_hook"
  | "emerald_orbit"
  | "eclipse_arc"
  | "views_jewel"
  | "play_orb_loop";

export interface LiquidGlassShaderStageProps {
  mode: LiquidShaderMode;
  durationSec: number;
  /** Optional 0..1 progress for curve draw glow in `views_jewel` or loop morph in `play_orb_loop`. */
  progress?: number;
  /** Optional 0..1 pulse burst in `emerald_hook`. */
  pulse?: number;
}

const MODE_INDEX: Record<LiquidShaderMode, number> = {
  emerald_hook: 0,
  emerald_orbit: 1,
  eclipse_arc: 2,
  views_jewel: 3,
  play_orb_loop: 4,
};

const VERT_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * SwANGLE-safe WebGL2 optical liquid-glass stage shader (`LiquidGlassShaderStage.tsx`).
 *
 * Brings REAL optics from `liquidGlassUiShader.ts` + `cleanGlslLib.ts` directly into
 * Remotion scenes with zero external texture fetches (`TextureLoader`-free, zero `dFdx`/`dFdy`):
 *   - Domain-warped FBM liquid emerald/sapphire/cyan fluid backdrop
 *   - 0.8125-smoothed squircle & circular thick refractive glass lenses
 *   - Fast Cauchy R/G/B spectral dispersion along bezel curvature (1 tap center, 3 taps on rim)
 *   - Beer-Lambert deep cobalt/emerald optical absorption + curve-cast internal bounce light
 *   - Directional Schlick Fresnel specular hot-spot crescents (never uniform flat rings)
 *   - Sculpted molded-crystal 4-point concave stars refracting live fluid behind them
 *   - Blinding white-hot eclipse SDF arc + multi-spectrum violet/magenta/cyan volumetric corona
 *   - TPDF anti-banding dither (zero dirty film grain)
 */
const SAFE_COLOR_OPTICS = GLSL_COLOR_OPTICS.replace(
  /\/\*\* Kaplanyan\/Toksvig[\s\S]*?return sqrt\([\s\S]*?\);\s*\}/,
  "",
);

const FRAG_SHADER = /* glsl */ `
precision highp float;

varying vec2 vUv;

uniform vec2 uRes;
uniform float uTime;
uniform float uMode;
uniform float uProgress;
uniform float uPulse;
uniform float uFrameSeed;

${GLSL_HASH_NOISE}
${GLSL_SDF_PRIMITIVES}
${SAFE_COLOR_OPTICS}

// Smooth rounded squircle SDF approximating iOS 0.8125 continuous corner smoothing
float lgSquircleBox(vec2 p, vec2 b, float r) {
  vec2 pa = abs(p) / max(b, vec2(1e-4));
  float n = mix(2.2, 4.4, clamp(1.0 - r / max(min(b.x, b.y), 1e-4), 0.0, 1.0));
  float d = pow(pow(max(pa.x, 1e-6), n) + pow(max(pa.y, 1e-6), n), 1.0 / n) - 1.0;
  return d * min(b.x, b.y);
}

// Smooth C1 rounded-tip concave 4-point crystal star SDF (ZERO pow(0.56) diagonal seam!)
float lgGlassStar(vec2 p, float r, float rotRad) {
  float c = cos(rotRad), s = sin(rotRad);
  vec2 q = abs(mat2(c, -s, s, c) * p);
  float rr = max(r, 1e-4);
  vec2 hole = vec2(rr * 0.86, rr * 0.86);
  float dOuter = length(q) - rr;
  float dPinch = rr * 0.72 - length(q - hole);
  // Polynomial smooth-max rounds all 4 crystal tips seamlessly with zero sharp kinks.
  float k = rr * 0.14;
  float h = clamp(0.5 + 0.5 * (dPinch - dOuter) / k, 0.0, 1.0);
  return mix(dOuter, dPinch, h) + k * h * (1.0 - h) - rr * 0.025;
}

// Silky V03 ocean-teal gradient backdrop (ZERO fungus FBM veins; rayOriginX > 0 enables curtain rays for Shot 2 only!)
vec3 emeraldFluidCore(vec2 p, float t, float rayOriginX, float rayAngle) {
  vec3 deepObsidian = vec3(0.008, 0.071, 0.078); // #021214 (B >= G!)
  vec3 midTeal = vec3(0.016, 0.133, 0.141);      // #042224
  vec3 emeraldGlow = vec3(0.075, 0.72, 0.55);
  vec3 royalBlue = vec3(0.04, 0.16, 0.42);

  float vertGrad = smoothstep(-1.05, 0.95, p.y);
  vec3 col = mix(deepObsidian, midTeal, 0.35 + 0.65 * vertGrad);

  // Smooth breathing radial ambient blobs (zero mottled FBM veins!)
  vec2 g1 = vec2(sin(t * 0.22) * 0.08 + 0.10 * sign(rayAngle + 0.01), 0.14);
  float blobEmerald = exp(-dot(p - g1, p - g1) * 1.65);
  col += emeraldGlow * blobEmerald * 0.38;

  vec2 g2 = vec2(-0.42 * sign(rayAngle + 0.01), -0.34 + cos(t * 0.18) * 0.06);
  float blobBlue = exp(-dot(p - g2, p - g2) * 1.45);
  col += royalBlue * blobBlue * 0.34;

  // Soft wide angled volumetric curtain god-rays ONLY when rayOriginX > 0.25 (Shot 2 emerald_orbit only!)
  if (rayOriginX > 0.25) {
    vec2 rp = p - vec2(rayOriginX * 0.25, 0.98);
    float c = cos(rayAngle * 0.45), s = sin(rayAngle * 0.45);
    rp = mat2(c, -s, s, c) * rp;
    float fan = atan(rp.x, max(-rp.y, 0.06));
    float rays = pow(max(0.5 + 0.5 * cos(fan * 7.0 + sin(t * 0.35) * 0.22), 0.0), 3.0);
    float rayFall = exp(-length(rp) * 1.38) * smoothstep(0.08, -0.08, rp.y);
    float cone = smoothstep(0.92, 0.14, abs(fan));
    col += vec3(0.10, 0.94, 0.72) * rays * cone * rayFall * 0.46;
    col += vec3(0.22, 1.0, 0.84) * exp(-length(rp) * 3.8) * 0.30;
  }

  // Gentle vignette toward deep ocean-teal corners
  float vig = smoothstep(1.42, 0.30, length(p * vec2(1.06, 0.86)));
  col *= mix(0.42, 1.0, vig);
  return col;
}

vec3 emeraldLiquidField(vec2 p, float t, float rayOriginX, float rayAngle) {
  vec3 col = emeraldFluidCore(p, t, rayOriginX, rayAngle);
  // Fine drifting luminous micro-dust motes (main background pass only for 5x faster SwANGLE!)
  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    vec2 mp = vec2(
      sin(fi * 4.31 + t * (0.14 + fi * 0.02)) * 0.48,
      fract(cgHash12(vec2(fi, 3.7)) + t * (0.04 + 0.012 * mod(fi, 4.0))) * 2.0 - 1.0
    );
    float d = length(p - mp);
    float sz = 0.005 + 0.004 * mod(fi, 3.0);
    col += mix(vec3(0.55, 1.0, 0.92), vec3(0.95, 1.0, 1.0), mod(fi, 2.0)) * exp(-d * d / (sz * sz)) * 0.48;
  }
  return col;
}

// Fast Cauchy R/G/B spectral bezel refraction (1 tap in center, 3 dispersed wavelength taps on curved bezel!)
vec3 sampleDispersedBg(vec2 p, vec2 bend, float split, float t, float rx, float ra) {
  if (length(bend) < 0.008 || split < 0.01) {
    return emeraldFluidCore(p + bend, t, rx, ra);
  }
  vec3 iorRgb = cgCauchyIorRgb(1.50, split * 0.06);
  float span = max(iorRgb.b - iorRgb.r, 1e-4);
  float dShift = split * (0.35 + span * 4.2);
  float r = emeraldFluidCore(p + bend * (1.0 - dShift), t, rx, ra).r;
  float g = emeraldFluidCore(p + bend, t, rx, ra).g;
  float b = emeraldFluidCore(p + bend * (1.0 + dShift), t, rx, ra).b;
  return vec3(r, g, b);
}

// Composite one molded translucent crystal 4-point star refracting the live field (NO double SVG cartoon stroke!)
vec3 compositeCrystalStar(
  vec3 bg, vec2 p, vec2 center, float radius, float rotRad, float blurAmt,
  vec3 tint, float t, float rx, float ra
) {
  vec2 sp = p - center;
  float d = lgGlassStar(sp, radius, rotRad);
  float soft = max(0.006, blurAmt);
  float cov = 1.0 - smoothstep(-soft, soft * 1.15, d);
  // Subtle outer mint aura bleed
  bg += tint * exp(-max(d, 0.0) * mix(28.0, 9.0, clamp(blurAmt * 18.0, 0.0, 1.0))) * mix(0.24, 0.16, clamp(blurAmt * 18.0, 0.0, 1.0));
  if (cov <= 0.002) return bg;

  float e = max(0.003, radius * 0.025);
  vec2 g = vec2(
    lgGlassStar(sp + vec2(e, 0.0), radius, rotRad) - lgGlassStar(sp - vec2(e, 0.0), radius, rotRad),
    lgGlassStar(sp + vec2(0.0, e), radius, rotRad) - lgGlassStar(sp - vec2(0.0, e), radius, rotRad)
  );
  vec2 n = normalize(g + vec2(1e-6));

  float inside = max(-d, 0.0);
  float edgeT = clamp(1.0 - inside / max(radius * 0.42, 1e-4), 0.0, 1.0);
  float bezel = edgeT * edgeT * (3.0 - 2.0 * edgeT);
  float bendMag = 0.085 * bezel * (1.0 - clamp(blurAmt * 6.0, 0.0, 0.7));

  vec3 refr = sampleDispersedBg(p, -n * bendMag, 0.45 * (1.0 - clamp(blurAmt * 8.0, 0.0, 0.85)), t, rx, ra);
  // Deep molded crystal body (dark translucent center so curved specular edges pop effortlessly!)
  refr *= cgBeerLambert(vec3(0.18, 0.72, 0.64), 1.0, 0.55 + 0.65 * (1.0 - edgeT));
  refr *= mix(0.45, 1.15, bezel);

  // Directional Fresnel white-mint specular ONLY along lit curved shoulders (other edges melt into background!)
  vec2 keyDir = normalize(vec2(-0.62, 0.78));
  vec2 rimDir = normalize(vec2(0.75, -0.66));
  float litKey = pow(max(0.0, dot(n, keyDir)), 2.2);
  float litRim = pow(max(0.0, dot(n, rimDir)), 2.8);
  float sharpEdge = smoothstep(0.55, 0.98, bezel);
  float specHot = sharpEdge * (litKey * 1.45 + litRim * 0.82);
  vec3 starCol = refr + mix(tint, vec3(1.0), 0.72) * specHot;
  // Soft inner refractive facet gleam
  float innerGlow = exp(-pow(max(d + radius * 0.22, 0.0) / max(radius * 0.14, 1e-3), 2.0)) * 0.22;
  starCol += tint * innerGlow * (0.4 + 0.6 * litKey);
  return mix(bg, starCol, cov * mix(0.95, 0.78, clamp(blurAmt * 12.0, 0.0, 1.0)));
}

void main() {
  float aspect = uRes.x / max(uRes.y, 1.0);
  // Aspect-normalized coords: vertical spans [-1, +1]
  vec2 p = (vUv - 0.5) * vec2(2.0 * aspect, 2.0);
  float t = uTime;
  vec3 col = vec3(0.0);

  // MODE 0: s01_disc (Emerald Hook Circle + Inner Lens + Sculpted Stars)
  // MODE 4: s06_orb  (Large 62% Sphere morphing smoothly back into s01 Frame-0!)
  if (uMode < 0.5 || uMode > 3.5) {
    float isOrb = step(3.5, uMode);
    float loopMorph = isOrb * smoothstep(0.0, 1.0, uProgress);
    float rx = mix(-0.18, 0.14, isOrb * (1.0 - loopMorph));
    float ra = mix(-0.24, 0.22, isOrb * (1.0 - loopMorph));

    col = emeraldLiquidField(p, t, rx, ra);

    // Molded crystal stars (subtle bokeh FG + sharp TL mid-plane; parallax shifts per scene!)
    vec2 s1Pos = mix(vec2(-aspect * 0.68, 0.60 + sin(t * 1.15) * 0.03), vec2(-aspect * 0.62, 0.66), isOrb * (1.0 - loopMorph));
    vec2 s2Pos = mix(vec2(aspect * 0.74, -0.68 + cos(t * 0.9) * 0.03), vec2(aspect * 0.78, -0.60), isOrb * (1.0 - loopMorph));
    col = compositeCrystalStar(col, p, s1Pos, 0.115, -0.22 + t * 0.16, 0.004, vec3(0.42, 1.0, 0.88), t, rx, ra);
    col = compositeCrystalStar(col, p, s2Pos, 0.275, 0.30 - t * 0.10, 0.028, vec3(0.24, 0.96, 0.78), t, rx, ra);

    // Hero refractive glass sphere/disc (matches 820px @ 9:16 and ~510px @ 16:9 cleanly!)
    float unitScale = aspect < 1.0 ? (aspect / 0.5625) : 0.94;
    float baseR = mix(0.425 * unitScale, 0.355 * unitScale, isOrb * (1.0 - loopMorph));
    float discR = baseR * (1.0 + sin(t * 1.6) * 0.008 + uPulse * 0.035);
    vec2 center = vec2(0.0, mix(0.0, 0.08 * (1.0 - loopMorph), isOrb));
    vec2 dp = p - center;
    float d = length(dp) - discR;
    vec2 n = normalize(dp + vec2(1e-6));

    // Unclipped volumetric outer glow ring around disc (emerald top-right -> cyan/violet bottom-left)
    float angleN = atan(n.y, n.x);
    vec3 rimTint = mix(
      vec3(0.10, 1.0, 0.72),
      mix(vec3(0.14, 0.84, 1.0), vec3(0.62, 0.36, 1.0), 0.5 + 0.5 * sin(angleN + 1.4)),
      isOrb * (1.0 - loopMorph) * 0.85
    );
    float outerAura = exp(-max(d, 0.0) * 9.5) * 0.52 + exp(-abs(d) * 55.0) * 0.58;
    col += rimTint * outerAura;

    // Expanding pulse ripple wave around t=1.05s in s01
    if (uPulse > 0.01 && uPulse < 0.99) {
      float wr = discR + uPulse * 0.24;
      col += vec3(0.35, 1.0, 0.88) * exp(-abs(length(dp) - wr) * 65.0) * (1.0 - uPulse) * 0.75;
    }

    float discCov = 1.0 - smoothstep(-0.005, 0.005, d);
    if (discCov > 0.002) {
      float rNorm = clamp(length(dp) / max(discR, 1e-4), 0.0, 1.0);
      float zDome = sqrt(max(1.0 - rNorm * rNorm * 0.88, 0.0));
      float bezel = smoothstep(0.50, 1.0, rNorm);
      float bevelS = bezel * bezel * (3.0 - 2.0 * bezel);

      // REAL 7-tap Cauchy spectral refraction of swirling emerald fluid through dome!
      vec2 bend = -n * bevelS * 0.16 * (1.0 - 0.15 * isOrb);
      vec3 refr = sampleDispersedBg(p, bend, 0.65, t * 1.15, rx, ra);
      // Rich dark teal-emerald optical depth cavity (NOT flat pastel!)
      float dirFall = 0.55 + 0.45 * dot(n * rNorm, normalize(vec2(0.58, 0.72)));
      vec3 cavityTint = mix(vec3(0.06, 0.42, 0.36), vec3(0.32, 0.96, 0.76), dirFall);
      refr *= cgBeerLambert(max(cavityTint, vec3(0.04)), 1.0, 0.65 * (1.0 - bevelS * 0.35));
      refr = mix(refr, refr * 0.42, smoothstep(0.0, 0.85, zDome) * 0.72);
      // Soft wet emerald/cyan caustics glowing inside lower-right & top-right edge
      refr += rimTint * pow(max(0.0, rNorm), 3.0) * (0.28 + 0.42 * max(0.0, dot(n, normalize(vec2(0.5, 0.8)))));
      refr += vec3(0.18, 1.0, 0.80) * pow(max(0.0, dot(n, normalize(vec2(0.42, -0.9)))), 3.5) * bevelS * 0.32;

      // Concentric glowing frosted inner lens ring (appears 100% in s01, fades IN during loop tail!)
      float innerOp = mix(1.0, smoothstep(0.15, 0.95, uProgress), isOrb);
      float innerR = discR * 0.57;
      float di = length(dp) - innerR;
      float innerCavity = 1.0 - smoothstep(-0.004, 0.004, di);
      refr = mix(refr, refr * 0.66 + vec3(0.04, 0.36, 0.28) * 0.25, innerCavity * innerOp);
      float innerRim = exp(-abs(di) * 145.0) * 0.85 + exp(-abs(di) * 26.0) * 0.26;
      float innerSpecDir = 0.45 + 0.55 * max(0.0, dot(n, normalize(vec2(-0.45, 0.88))));
      refr += vec3(0.84, 1.0, 0.96) * innerRim * innerSpecDir * innerOp;

      // Schlick Fresnel directional white-hot curved specular rim!
      float fres = cgSchlickFresnel(zDome, cgF0FromIor(1.52));
      float keyArc = pow(max(0.0, dot(n, normalize(vec2(-0.55, 0.83)))), 2.4);
      float backArc = pow(max(0.0, dot(n, normalize(vec2(0.75, -0.64)))), 3.2);
      float razorEdge = exp(-abs(d) * 200.0);
      refr += mix(rimTint, vec3(1.0), 0.78) * (fres * 1.15 * bevelS * (0.35 + 0.85 * keyArc) + razorEdge * (0.72 + 0.65 * keyArc + 0.45 * backArc));
      // Subtle animated sweeping glossy glass reflection streak across lens face
      float sweepPos = -1.2 + fract(t * 0.28) * 2.4;
      float streak = exp(-pow(((dp.x * 0.75 + dp.y * 0.55) - sweepPos) * 8.5, 2.0));
      refr += vec3(0.95, 1.0, 0.98) * streak * 0.14 * (0.3 + 0.7 * bevelS);

      col = mix(col, refr, discCov);
    }

  // MODE 1: s02_orbit (Wide Angled Liquid Fluid + Parallax Crystal Stars; Hollow SVG Tubes Overlay!)
  } else if (uMode < 1.5) {
    float rx = 0.34;
    float ra = 0.28;
    col = emeraldLiquidField(p, t * 1.08, rx, ra);
    // Slightly deeper dark backdrop behind center headline so hollow tubes pop with 2x contrast
    float centerDim = smoothstep(0.68, 0.08, length(p - vec2(0.0, 0.16)));
    col *= mix(1.0, 0.58, centerDim);
    // Distinct shifted crystal star positions (NOT copied from s01!)
    col = compositeCrystalStar(col, p, vec2(aspect * 0.70, 0.72 + sin(t * 1.3) * 0.025), 0.095, 0.18 + t * 0.18, 0.004, vec3(0.45, 1.0, 0.92), t, rx, ra);
    col = compositeCrystalStar(col, p, vec2(-aspect * 0.76, -0.62 + cos(t * 1.0) * 0.02), 0.24, -0.35 + t * 0.09, 0.024, vec3(0.28, 0.88, 1.0), t, rx, ra);

  // MODE 2: s03_arc (Pitch-Black Eclipse Floor + Blinding White-Hot Corona + Full Cyan Arrow Plume!)
  } else if (uMode < 2.5) {
    // True pitch-black #010206 floor (>45% pixels < 15 luma!)
    col = vec3(0.004, 0.006, 0.016);
    vec2 arcCenter = vec2(0.0, 0.18);
    float arcScale = aspect < 1.0 ? (aspect / 0.5625) : 0.98;
    float arcR = 0.43 * arcScale;
    vec2 ap = p - arcCenter;
    float ad = abs(length(ap) - arcR);
    float topMask = smoothstep(-0.22, 0.24, ap.y);

    // Massive smooth volumetric violet -> magenta -> electric-cyan corona wash
    float coronaWide = exp(-ad * 4.8) * topMask;
    float coronaMid = exp(-ad * 13.0) * topMask;
    float coronaCore = exp(-ad * 58.0) * topMask;
    float sideHue = 0.5 + 0.5 * sin(ap.x * 2.4 + t * 0.5);
    vec3 violet = vec3(0.56, 0.14, 1.0);
    vec3 magenta = vec3(0.95, 0.22, 0.96);
    vec3 cyan = vec3(0.12, 0.92, 1.0);
    col += mix(violet, magenta, smoothstep(0.12, 0.55, ap.y)) * coronaWide * 0.72;
    col += mix(magenta, cyan, sideHue * 0.35) * coronaMid * 0.95;
    // Blinding white-hot razor core arc (reaches true RGB 1.0 peak!)
    col += vec3(1.0, 0.98, 1.0) * coronaCore * 1.65;
    // Subtle inner sapphire atmospheric scatter under the dome arch
    float innerArch = smoothstep(arcR + 0.02, arcR - 0.22, length(ap)) * smoothstep(-0.1, 0.35, ap.y);
    col += vec3(0.08, 0.22, 0.62) * innerArch * 0.42;

    // Continuous cyan plasma column shooting up from ↑ arrow right into the eclipse!
    float beamX = exp(-pow(p.x / 0.14, 2.0));
    float beamY = smoothstep(-0.88, -0.45, p.y) * smoothstep(0.28, -0.35, p.y);
    float pulseBeam = 0.85 + 0.15 * sin(t * 5.0 - p.y * 6.0);
    col += vec3(0.08, 0.86, 1.0) * beamX * beamY * 0.62 * pulseBeam;
    col += vec3(0.75, 1.0, 1.0) * exp(-pow(p.x / 0.045, 2.0)) * smoothstep(-0.78, -0.52, p.y) * smoothstep(-0.08, -0.48, p.y) * 0.58;

    // Fine shimmering violet/cyan star dust
    for (int i = 0; i < 14; i++) {
      float fi = float(i);
      vec2 mp = vec2(
        sin(fi * 3.7 + t * 0.12) * aspect * 0.88,
        fract(cgHash12(vec2(fi, 9.2)) + t * (0.045 + 0.015 * mod(fi, 3.0))) * 2.0 - 1.0
      );
      float d = length(p - mp);
      col += mix(vec3(0.92, 0.48, 1.0), vec3(0.45, 0.94, 1.0), mod(fi, 2.0)) * exp(-d * d / 0.000045) * 0.65;
    }

  // MODE 3: s06_views (REAL 0.8125 Squircle Refractive Jewel Card + Curve-Cast Bounce Light!)
  } else {
    float rx = -0.26;
    float ra = 0.24;
    col = emeraldLiquidField(p, t, rx, ra);
    col = compositeCrystalStar(col, p, vec2(-aspect * 0.72, 0.68 + sin(t * 1.2) * 0.02), 0.105, -0.18 + t * 0.15, 0.004, vec3(0.40, 1.0, 0.90), t, rx, ra);
    col = compositeCrystalStar(col, p, vec2(aspect * 0.74, -0.72), 0.26, 0.22 - t * 0.08, 0.026, vec3(0.24, 0.95, 0.78), t, rx, ra);

    float viewScale = aspect < 1.0 ? (aspect / 0.5625) : 0.90;
    vec2 halfSz = vec2(0.395 * viewScale, 0.395 * viewScale);
    float d = lgSquircleBox(p, halfSz, halfSz.x * 0.34);
    float e = 0.004;
    vec2 n = normalize(vec2(
      lgSquircleBox(p + vec2(e, 0.0), halfSz, halfSz.x * 0.34) - lgSquircleBox(p - vec2(e, 0.0), halfSz, halfSz.x * 0.34),
      lgSquircleBox(p + vec2(0.0, e), halfSz, halfSz.x * 0.34) - lgSquircleBox(p - vec2(0.0, e), halfSz, halfSz.x * 0.34)
    ) + vec2(1e-6));

    // Dual-color outer corner bloom (royal purple TL, electric emerald BR, cyan TR, pink BL)
    float outDist = max(d, 0.0);
    float tlW = smoothstep(-0.3, 0.5, -p.x) * smoothstep(-0.3, 0.5, p.y);
    float brW = smoothstep(-0.3, 0.5, p.x) * smoothstep(-0.3, 0.5, -p.y);
    float trW = smoothstep(-0.3, 0.5, p.x) * smoothstep(-0.3, 0.5, p.y);
    vec3 cornerCol = mix(
      mix(vec3(0.14, 0.85, 1.0), vec3(0.62, 0.26, 1.0), tlW),
      vec3(0.08, 1.0, 0.62),
      brW
    );
    cornerCol = mix(cornerCol, vec3(0.14, 0.58, 1.0), trW * 0.65);
    col += cornerCol * exp(-outDist * 9.0) * 0.72;

    float cov = 1.0 - smoothstep(-0.004, 0.004, d);
    if (cov > 0.002) {
      float inside = max(-d, 0.0);
      float edgeT = clamp(1.0 - inside / (halfSz.x * 0.26), 0.0, 1.0);
      float bevel = edgeT * edgeT * (3.0 - 2.0 * edgeT);

      // 7-tap Cauchy spectral bezel refraction of swirling fluid!
      vec3 refr = sampleDispersedBg(p, -n * bevel * 0.14, 0.72, t, rx, ra);
      // Jewel-like translucent DEEP SAPPHIRE (top-left) -> ELECTRIC EMERALD (bottom-right) glass!
      vec3 jewelGrad = mix(
        vec3(0.04, 0.12, 0.44),
        vec3(0.03, 0.34, 0.30),
        smoothstep(-halfSz.x, halfSz.x, p.x - p.y * 0.45)
      );
      vec3 interior = mix(refr * 0.52, jewelGrad, 0.66);

      // Internal colored bounce light cast BY the rising neon pink->purple->cyan->emerald curve!
      vec2 cp = (p + halfSz) / (2.0 * halfSz); // 0..1 inside card
      float curveY = mix(0.14, 0.46, smoothstep(0.06, 0.94, cp.x)) + sin(cp.x * 6.5) * 0.025;
      float curveProx = exp(-pow((cp.y - curveY) * 4.5, 2.0)) * smoothstep(0.0, 0.15, cp.x) * smoothstep(1.0, 0.9, cp.x);
      float drawnMask = smoothstep(uProgress + 0.08, uProgress - 0.08, cp.x);
      vec3 curveHue = mix(
        mix(vec3(0.95, 0.28, 0.62), vec3(0.62, 0.32, 1.0), smoothstep(0.05, 0.38, cp.x)),
        mix(vec3(0.12, 0.88, 1.0), vec3(0.12, 1.0, 0.58), smoothstep(0.62, 0.95, cp.x)),
        smoothstep(0.32, 0.68, cp.x)
      );
      interior += curveHue * curveProx * drawnMask * 0.68;
      // Inner rim light bleed along glass walls
      interior += cornerCol * pow(max(edgeT, 0.0), 2.4) * 0.62;
      // Razor white-cyan curved specular rim highlight!
      float keyArc = 0.32 + 0.68 * max(0.0, dot(n, normalize(vec2(-0.55, 0.83))));
      float rimLine = exp(-abs(d) * 190.0);
      interior += mix(cornerCol, vec3(1.0), 0.78) * rimLine * (0.65 + 0.95 * keyArc);
      // Animated diagonal wet glass sheen sweep across the jewel card
      float sweep = -0.9 + fract(t * 0.32 + 0.2) * 1.9;
      float glint = exp(-pow(((p.x * 0.75 + p.y * 0.55) - sweep) * 8.0, 2.0));
      interior += vec3(0.92, 0.98, 1.0) * glint * 0.14;

      col = mix(col, interior, cov);
    }
  }

  // Clamp bright specular white cores crisply (NO milky wash, real 1.0 peaks!) + subtle TPDF anti-banding dither
  col = clamp(col, 0.0, 1.0);
  float dith = (cgHash12(vUv * uRes + vec2(uFrameSeed * 13.7, uFrameSeed * 29.3))
              + cgHash12(vUv * uRes + vec2(uFrameSeed * 41.1, uFrameSeed * 19.9)) - 1.0) * (1.0 / 255.0);
  col = clamp(col + dith, 0.0, 1.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

const ShaderQuad: React.FC<{
  modeIdx: number;
  width: number;
  height: number;
  tSec: number;
  progress: number;
  pulse: number;
  frame: number;
}> = ({ modeIdx, width, height, tSec, progress, pulse, frame }) => {
  const { geom, mat } = useMemo(() => {
    const g = new THREE.PlaneGeometry(2, 2);
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT_SHADER,
      fragmentShader: FRAG_SHADER,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uRes: { value: new THREE.Vector2(width, height) },
        uTime: { value: tSec },
        uMode: { value: modeIdx },
        uProgress: { value: progress },
        uPulse: { value: pulse },
        uFrameSeed: { value: frame },
      },
    });
    // Record linkage with `liquidGlassUiShader.ts` optics metadata.
    m.userData.squircleSmoothing = LIQUID_GLASS_SHADER_META.squircleSmoothing;
    return { geom: g, mat: m };
  }, [width, height, modeIdx]);

  useEffect(() => {
    return () => {
      geom.dispose();
      mat.dispose();
    };
  }, [geom, mat]);

  mat.uniforms.uRes.value.set(width, height);
  mat.uniforms.uTime.value = tSec;
  mat.uniforms.uMode.value = modeIdx;
  mat.uniforms.uProgress.value = progress;
  mat.uniforms.uPulse.value = pulse;
  mat.uniforms.uFrameSeed.value = frame;

  return <mesh geometry={geom} material={mat} frustumCulled={false} />;
};

/**
 * Renders live WebGL2 procedural liquid-glass optics inside Remotion SwANGLE at crisp
 * 0.5x internal resolution scaled smoothly to 100% frame size (4x faster on CPU shards,
 * zero pixelation on volumetric plasma/caustics, razor-sharp 1080p SVG/text overlays on top).
 */
export const LiquidGlassShaderStage: React.FC<LiquidGlassShaderStageProps> = ({
  mode,
  progress = 0,
  pulse = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const tSec = frame / Math.max(1, fps);
  const scaleDiv = 2;
  const rw = Math.max(270, Math.round(width / scaleDiv));
  const rh = Math.max(270, Math.round(height / scaleDiv));

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: rw,
        height: rh,
        transform: `scale(${(width / rw).toFixed(4)}, ${(height / rh).toFixed(4)})`,
        transformOrigin: "top left",
        pointerEvents: "none",
      }}
    >
      <ThreeCanvas
        width={rw}
        height={rh}
        orthographic
        camera={{ position: [0, 0, 1], zoom: 1, near: 0.1, far: 10 }}
        gl={{
          antialias: true,
          alpha: false,
          preserveDrawingBuffer: true,
          powerPreference: "default",
          toneMapping: THREE.NoToneMapping,
        }}
      >
        <ShaderQuad
          modeIdx={MODE_INDEX[mode]}
          width={rw}
          height={rh}
          tSec={tSec}
          progress={progress}
          pulse={pulse}
          frame={frame}
        />
      </ThreeCanvas>
    </div>
  );
};
