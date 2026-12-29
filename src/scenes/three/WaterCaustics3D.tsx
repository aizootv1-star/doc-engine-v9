import React, { useEffect, useMemo, useRef } from "react";
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";

export interface WaterCaustics3DProps {
  uiLabel?: string;
  uiSublabel?: string;
  totalFrames?: number;
  startFrame?: number;
  width?: number;
  height?: number;
  fps?: number;
}

const VERT_GLSL = /* glsl */ `
precision highp float;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Pure WebGL2 ray-heightfield shallow sea water simulation (Prompt #4):
 *  - Clean-room water physics using waterDispersion / fresnelDielectric / beerTransmittance
 *    from vendor/shader_art_coding/glsl/water.glsl (MIT).
 *  - ZERO async textures (zero L074 strobe risk), ZERO MeshPhysicalMaterial.transmission
 *    (zero L013/L035 SwANGLE grey fog).
 *  - Exact Prompt #4 palette:
 *      deep teal      #1E4A4A
 *      sea green      #3F7F74
 *      caustic mint   #BFE8D8
 *      pebble shadow  #1A2A28
 *      sun glints     #FFFFFF
 *      hazy horizon   #9FB3B5
 */
const FRAG_GLSL = /* glsl */ `
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform float uLoopSec;
uniform vec3 uCamPos;
uniform mat3 uCamMat;
uniform float uFovScale;

varying vec2 vUv;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;

// Exact Prompt #4 palette in linear RGB (sRGB -> linear approx pow 2.2)
vec3 srgbToLin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }

const vec3 DEEP_TEAL_S      = vec3(0.118, 0.290, 0.290); // #1E4A4A
const vec3 SEA_GREEN_S      = vec3(0.247, 0.498, 0.455); // #3F7F74
const vec3 CAUSTIC_MINT_S   = vec3(0.749, 0.910, 0.847); // #BFE8D8
const vec3 PEBBLE_SHADOW_S  = vec3(0.102, 0.165, 0.157); // #1A2A28
const vec3 HORIZON_HAZE_S   = vec3(0.624, 0.702, 0.710); // #9FB3B5

// --- Deterministic hashes ---
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

// Smooth value noise
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

// --- Clean-room water.glsl optics ---
float fresnelDielectric(float cosIncident, float etaI, float etaT) {
  float ci = clamp(abs(cosIncident), 0.0, 1.0);
  float sinT2 = (etaI * etaI) / (etaT * etaT) * max(0.0, 1.0 - ci * ci);
  if (sinT2 >= 1.0) return 1.0;
  float ct = sqrt(max(0.0, 1.0 - sinT2));
  float rs = (etaI * ci - etaT * ct) / max(etaI * ci + etaT * ct, 1e-6);
  float rp = (etaT * ci - etaI * ct) / max(etaT * ci + etaI * ct, 1e-6);
  return clamp(0.5 * (rs * rs + rp * rp), 0.0, 1.0);
}

vec3 beerTransmittance(vec3 ext, float pathLen) {
  return exp(-max(ext, vec3(0.0)) * max(pathLen, 0.0));
}

// Loop-periodic wave phase: integer cycle count per uLoopSec guarantees seamless loop!
float waveCycle(float rawOmega) {
  float cycles = max(1.0, floor(rawOmega * uLoopSec / TAU + 0.5));
  return cycles * TAU / uLoopSec;
}

// Returns vec3(height, dh/dx, dh/dz) for 8 layered finite-depth gravity & capillary ripples
vec3 evalWater(vec2 xz, float t, float detailFade) {
  float h = 0.0;
  vec2 grad = vec2(0.0);

  // 4 broad gentle swells + 4 crisp cross-chop ripples (loop-exact!)
  vec2 dirs[8];
  dirs[0] = normalize(vec2( 0.88,  0.47));
  dirs[1] = normalize(vec2(-0.56,  0.83));
  dirs[2] = normalize(vec2( 0.24, -0.97));
  dirs[3] = normalize(vec2(-0.92, -0.39));
  dirs[4] = normalize(vec2( 0.69,  0.72));
  dirs[5] = normalize(vec2(-0.77,  0.64));
  dirs[6] = normalize(vec2( 0.95, -0.31));
  dirs[7] = normalize(vec2(-0.28, -0.96));

  float wl[8];
  wl[0] = 2.65; wl[1] = 1.78; wl[2] = 1.24; wl[3] = 0.88;
  wl[4] = 0.58; wl[5] = 0.41; wl[6] = 0.27; wl[7] = 0.19;

  float amp[8];
  amp[0] = 0.026; amp[1] = 0.019; amp[2] = 0.014; amp[3] = 0.010;
  amp[4] = 0.0068; amp[5] = 0.0046; amp[6] = 0.0029; amp[7] = 0.0019;

  float depth = 0.95;
  for (int i = 0; i < 8; i++) {
    float k = TAU / wl[i];
    float omegaRaw = sqrt(9.81 * k * tanh(k * depth)) * (i < 4 ? 0.52 : 0.62);
    float omega = waveCycle(omegaRaw);
    float keep = (i >= 4) ? detailFade : 1.0;
    float a = amp[i] * keep;
    float p = k * dot(dirs[i], xz) - omega * t + float(i) * 1.37;
    // Slight trochoidal sharpening on wave crests
    float s = sin(p);
    float c = cos(p);
    float steep = (i < 4) ? 0.22 : 0.14;
    h += a * (s + steep * 0.5 * sin(2.0 * p));
    grad += a * k * (c + steep * cos(2.0 * p)) * dirs[i];
  }
  return vec3(h, grad);
}

// High-detail isotropic rotated capillary perturbation (zero grid-like blotches!)
vec2 capillaryGrad(vec2 xz, float t) {
  float w1 = waveCycle(2.8);
  float w2 = waveCycle(3.9);
  float w3 = waveCycle(5.1);
  float w4 = waveCycle(6.4);
  vec2 g = vec2(0.0);
  // Irrational rotation matrices break all axis-aligned square/checker symmetry
  const mat2 r1 = mat2( 0.80, -0.60,  0.60,  0.80);
  const mat2 r2 = mat2(-0.42, -0.91,  0.91, -0.42);
  const mat2 r3 = mat2( 0.31,  0.95, -0.95,  0.31);
  vec2 p1 = r1 * xz * 10.7 + vec2(0.51, -0.37) * (t * w1);
  vec2 p2 = r2 * xz * 17.3 + vec2(-0.44, 0.62) * (t * w2);
  vec2 p3 = r3 * xz * 29.1 + vec2(0.39, 0.28) * (t * w3);
  vec2 p4 = (r1 * r2) * xz * 43.0 + vec2(-0.22, -0.49) * (t * w4);
  g += 0.018 * r1 * vec2(cos(p1.x + sin(p1.y * 0.7)), cos(p1.y + cos(p1.x * 0.6)));
  g += 0.013 * r2 * vec2(sin(p2.x - sin(p2.y * 0.8)), cos(p2.y - sin(p2.x * 0.5)));
  g += 0.009 * r3 * vec2(cos(p3.x + cos(p3.y * 0.9)), sin(p3.y + sin(p3.x * 0.7)));
  g += 0.006 * (r1 * r2) * vec2(sin(p4.x), cos(p4.y));
  return g;
}

// Rounded pebble cellular layer returning vec4(height01, nx, nz, stoneId) + AO in y-packed via out param
float pebbleLayer(vec2 uv, float scale, float seed, out vec3 localNormal, out vec3 stoneCol, out float aoMask) {
  vec2 p = uv * scale;
  vec2 cell = floor(p);
  vec2 f = fract(p);

  float minD = 8.0;
  float secD = 8.0;
  vec2 bestVec = vec2(0.0);
  vec2 bestCell = vec2(0.0);
  float bestRad = 0.38;

  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 id = cell + g;
      vec2 rnd = hash22(id + seed);
      vec2 center = g + 0.16 + 0.68 * rnd;
      vec2 diff = f - center;
      // Anisotropic ellipse orientation per pebble for authentic river/sea stones
      float ang = rnd.x * TAU;
      float ca = cos(ang), sa = sin(ang);
      vec2 rd = vec2(ca * diff.x - sa * diff.y, sa * diff.x + ca * diff.y);
      float stretch = 0.78 + 0.50 * rnd.y;
      vec2 ed = vec2(rd.x * stretch, rd.y / max(stretch, 0.7));
      float d = length(ed);
      if (d < minD) {
        secD = minD;
        minD = d;
        bestVec = diff;
        bestCell = id;
        bestRad = 0.34 + 0.14 * hash21(id * 1.7 + seed + 3.1);
      } else if (d < secD) {
        secD = d;
      }
    }
  }

  float edgeGap = secD - minD;
  float r = clamp(minD / bestRad, 0.0, 1.0);
  // Smooth plump river-stone dome profile
  float dome = sqrt(max(0.0, 1.0 - r * r * 0.94));
  float mask = smoothstep(0.015, 0.085, edgeGap) * smoothstep(1.04, 0.80, r);
  float hStone = dome * mask;

  // Dome surface normal + subtle stone micro-grain
  float micro = (vnoise(uv * scale * 9.0 + bestCell * 7.3) - 0.5) * 0.14;
  vec2 nxz = clamp(bestVec / max(bestRad * 0.68, 0.05), -0.85, 0.85) * mask;
  nxz += vec2(micro, -micro * 0.7);
  localNormal = normalize(vec3(nxz.x, 1.0, nxz.y));

  // Rich dark wet coastal pebble palette anchored against #1A2A28 shadows
  float tint = hash21(bestCell + seed * 2.13);
  float val  = 0.42 + 0.56 * hash21(bestCell * 2.91 + seed);
  vec3 cCharcoal  = srgbToLin(vec3(0.09, 0.13, 0.13)); // Dark wet basalt
  vec3 cSlate     = srgbToLin(vec3(0.17, 0.25, 0.24)); // Deep sea slate
  vec3 cOchre     = srgbToLin(vec3(0.44, 0.35, 0.24)); // Warm submerged amber stone
  vec3 cMoss      = srgbToLin(vec3(0.22, 0.31, 0.26)); // Olive pebble
  vec3 cLimestone = srgbToLin(vec3(0.50, 0.53, 0.48)); // Pale quartz accent
  vec3 base = tint < 0.22 ? cCharcoal : (tint < 0.46 ? cSlate : (tint < 0.66 ? cOchre : (tint < 0.84 ? cMoss : cLimestone)));
  // Mineral speckling & wet micro-grain on stones
  float mottle = 0.72 + 0.48 * vnoise(uv * scale * 8.5 + bestCell * 3.1);
  float speck  = 0.88 + 0.24 * vnoise(uv * scale * 24.0 + bestCell * 9.7);
  stoneCol = base * val * mottle * speck;
  aoMask = smoothstep(0.0, 0.20, edgeGap) * mix(0.14, 1.0, smoothstep(0.0, 0.52, dome));
  return hStone;
}

// Seabed shading: 3-scale pebble bed + fine coastal sand
void evalSeabed(vec2 xz, out vec3 albedo, out vec3 normal, out float ao, out float bedDepth) {
  float gentleUndulation = 0.09 * (vnoise(xz * 0.42) - 0.5) + 0.04 * (vnoise(xz * 1.15 + 4.0) - 0.5);
  bedDepth = 0.84 + gentleUndulation; // ~0.78 - 0.90m crystal shallow sea!

  vec3 n1, c1, n2, c2, n3, c3;
  float ao1, ao2, ao3;
  float h1 = pebbleLayer(xz, 2.35, 11.4, n1, c1, ao1); // Medium cobbles
  float h2 = pebbleLayer(xz, 5.10, 37.2, n2, c2, ao2); // Smooth sea pebbles
  float h3 = pebbleLayer(xz, 10.6, 71.8, n3, c3, ao3); // Fine gravel

  // Darker wet sandy substrate between stones so stones & caustics pop!
  float sandRip = 0.5 + 0.5 * sin(xz.x * 4.2 + xz.y * 1.9 + vnoise(xz * 2.1) * 2.5);
  vec3 sandBase = mix(srgbToLin(vec3(0.12, 0.19, 0.18)), srgbToLin(vec3(0.24, 0.30, 0.27)), sandRip * 0.65);

  // Layer pebbles cleanly over sand (depth-sorted)
  float cov1 = smoothstep(0.14, 0.34, h1);
  float cov2 = smoothstep(0.16, 0.36, h2) * (1.0 - cov1 * 0.65);
  float cov3 = smoothstep(0.18, 0.38, h3) * (1.0 - max(cov1, cov2) * 0.72);

  albedo = sandBase;
  normal = normalize(vec3(0.06 * cos(xz.x * 4.2 + xz.y * 1.9), 1.0, 0.03 * cos(xz.x * 4.2 + xz.y * 1.9)));
  ao = 0.62;

  albedo = mix(albedo, c3, cov3 * 0.90);
  normal = normalize(mix(normal, n3, cov3 * 0.78));
  ao = mix(ao, ao3, cov3 * 0.65);

  albedo = mix(albedo, c2, cov2 * 0.96);
  normal = normalize(mix(normal, n2, cov2 * 0.92));
  ao = mix(ao, ao2, cov2 * 0.88);

  albedo = mix(albedo, c1, cov1);
  normal = normalize(mix(normal, n1, cov1 * 0.96));
  ao = mix(ao, ao1, cov1 * 0.96);

  // Deep crevice contact shadow anchored to #1A2A28
  float crevice = smoothstep(0.0, 0.28, max(h1, max(h2 * 0.85, h3 * 0.6)));
  ao *= mix(0.22, 1.0, crevice);
  bedDepth -= 0.07 * max(h1, h2 * 0.7);
}

// Crisp cellular Voronoi ridge caustic (gives iconic interconnected mint light-web net!)
float voronoiCaustic(vec2 p, float t) {
  float w = waveCycle(1.45);
  vec2 i = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 rnd = hash22(i + g);
      vec2 anim = 0.5 + 0.36 * sin(t * w + TAU * rnd);
      vec2 r = g + anim - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; }
      else if (d < d2) { d2 = d; }
    }
  }
  float ridge = sqrt(d2) - sqrt(d1);
  // Crisp luminous focusing web, soft outer falloff (zero milky fill between lines!)
  float fine = exp(-ridge * 22.0);
  float broad = exp(-ridge * 7.5) * 0.14;
  return fine + broad;
}

vec3 evalCausticsRGB(vec2 xz, float t, float depthFade) {
  float wDrift = waveCycle(0.75);
  vec2 adv = vec2(sin(t * wDrift) * 0.14, cos(t * wDrift) * 0.11);
  // Distort caustic projection using live water surface gradients (authentic focusing!)
  vec3 wg = evalWater(xz * 1.15, t, 1.0);
  vec2 refr = xz + wg.yz * 1.45 + adv;

  // Dual overlapping scales + subtle RGB prism dispersion!
  float disp = 0.032;
  vec3 cA = vec3(
    voronoiCaustic(refr * 1.85 + vec2( disp, 0.0), t),
    voronoiCaustic(refr * 1.85, t),
    voronoiCaustic(refr * 1.85 + vec2(-disp, 0.008), t)
  );
  vec3 cB = vec3(
    voronoiCaustic(refr * 3.15 - adv * 1.4 + vec2(-disp * 0.6, disp * 0.5), t * 1.0 + 1.7),
    voronoiCaustic(refr * 3.15 - adv * 1.4, t * 1.0 + 1.7),
    voronoiCaustic(refr * 3.15 - adv * 1.4 + vec2(disp * 0.6, -disp * 0.5), t * 1.0 + 1.7)
  );
  // Bright crest intensity with natural cell intersections (no clipping mush!)
  vec3 web = pow(cA * 0.78 + cB * 0.52, vec3(1.18));
  // Subtle sparkling nodes where lines cross
  vec3 nodes = pow(max(cA * cB, vec3(0.0)), vec3(1.35)) * 1.4;
  vec3 mint = srgbToLin(CAUSTIC_MINT_S);
  return (web + nodes) * mix(mint, vec3(1.0), 0.35) * depthFade;
}

// Clear hazy coastal sky (only seen when camera tilts up toward the horizon)
vec3 evalSky(vec3 rd, vec3 sunDir) {
  float h = clamp(rd.y, 0.0, 1.0);
  vec3 haze   = srgbToLin(HORIZON_HAZE_S);
  vec3 zenith = srgbToLin(vec3(0.42, 0.62, 0.69));
  vec3 sky = mix(haze, zenith, pow(h, 0.55));
  // Soft warm-white sun disc & wide gentle atmospheric halo
  float sunCos = max(dot(rd, sunDir), 0.0);
  sky += vec3(1.0, 0.97, 0.90) * (0.28 * pow(sunCos, 10.0) + 1.15 * pow(sunCos, 140.0) + 3.2 * pow(sunCos, 1800.0));
  return sky;
}

// AgX-punchy approximation for rich crisp teal contrast without grey milky shadows
vec3 agxPunchy(vec3 col) {
  col = max(col, vec3(0.0));
  // Subtle AgX matrix blend
  const mat3 agxMat = mat3(
    0.84247906, 0.04232824, 0.04237565,
    0.07843360, 0.87846864, 0.07843360,
    0.07922375, 0.07916613, 0.87914297
  );
  const mat3 agxInv = mat3(
     1.19687900, -0.05289685, -0.05297163,
    -0.09802088,  1.15190313, -0.09804345,
    -0.09902974, -0.09896118,  1.15107367
  );
  col = agxMat * col;
  col = clamp((log2(max(col, vec3(1e-6))) + 12.47393) / 16.5, 0.0, 1.0);
  // Sigmoid contrast polynomial
  vec3 x2 = col * col;
  vec3 x4 = x2 * x2;
  col = + 15.5 * x4 * x2
        - 40.14 * x4 * col
        + 31.96 * x4
        - 6.868 * x2 * col
        + 0.4298 * x2
        + 0.1191 * col
        - 0.00232;
  col = max(agxInv * col, vec3(0.0));
  // Punchy saturation/power lift matching REALISM_CONSTITUTION agx_punchy
  col = pow(col, vec3(1.16));
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, 1.18);
  return clamp(col, 0.0, 1.0);
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  ndc.x *= uRes.x / max(uRes.y, 1.0);
  vec3 rd = normalize(uCamMat * vec3(ndc.x * uFovScale, ndc.y * uFovScale, -1.0));
  vec3 ro = uCamPos;

  // High crisp morning/midday sun angled to throw vivid caustics & glints when looking up
  vec3 sunDir = normalize(vec3(0.46, 0.72, -0.52));
  vec3 deepTeal = srgbToLin(DEEP_TEAL_S);
  vec3 seaGreen = srgbToLin(SEA_GREEN_S);
  vec3 pebbleSh = srgbToLin(PEBBLE_SHADOW_S);
  vec3 horizonH = srgbToLin(HORIZON_HAZE_S);

  vec3 col;
  if (rd.y >= -0.002) {
    col = evalSky(rd, sunDir);
  } else {
    // Intersect nominal plane y = 0 then refine 4 Newton steps onto moving wave surface
    float tHit = -ro.y / rd.y;
    vec3 hitP = ro + rd * tHit;
    float detailFade = 1.0 - smoothstep(4.5, 22.0, tHit);
    for (int i = 0; i < 4; i++) {
      vec3 wh = evalWater(hitP.xz, uTime, detailFade);
      float err = hitP.y - wh.x;
      tHit -= err / min(rd.y, -0.04);
      tHit = max(0.05, tHit);
      hitP = ro + rd * tHit;
    }

    // Distance fade keeps far water crisp without horizon aliasing
    float farFade = 1.0 - smoothstep(14.0, 48.0, tHit);
    vec3 waterInfo = evalWater(hitP.xz, uTime, detailFade);
    vec2 cap = capillaryGrad(hitP.xz, uTime) * detailFade * 1.15;
    vec3 N = normalize(vec3(-(waterInfo.y + cap.x), 1.0, -(waterInfo.z + cap.y)));
    vec3 V = -rd;

    // 1. Dielectric air-water Fresnel (exact IOR 1.0 -> 1.333)
    float fresnel = fresnelDielectric(max(dot(N, V), 0.0), 1.0, 1.333);
    // Boost slight bright-angle sheen while keeping straight-down view super crystal clear!
    float reflW = clamp(fresnel * 0.92 + 0.03, 0.02, 0.96);

    // 2. Refracted ray onto pebbled seabed
    vec3 refrDir = refract(rd, N, 1.0 / 1.333);
    // Approximate optical path to variable-depth bed (single extra depth refine for crisp parallax!)
    float baseDepth = 0.82;
    float pathT = baseDepth / max(-refrDir.y, 0.14);
    vec2 bedXZ = hitP.xz + refrDir.xz * pathT;
    vec3 bedAlbedo, bedN;
    float bedAO, bedDepth;
    evalSeabed(bedXZ, bedAlbedo, bedN, bedAO, bedDepth);
    // Refine once using real seabed depth for authentic curved refraction over stones
    pathT = max(0.18, bedDepth) / max(-refrDir.y, 0.14);
    bedXZ = hitP.xz + refrDir.xz * pathT;
    evalSeabed(bedXZ, bedAlbedo, bedN, bedAO, bedDepth);

    // Underwater lighting on pebbled seabed — deep rich #1A2A28 shadows + crisp sun!
    vec3 sunUnder = normalize(refract(-sunDir, vec3(0.0, 1.0, 0.0), 1.0 / 1.333));
    float ndl = max(dot(bedN, -sunUnder), 0.0);
    vec3 ambientFloor = mix(pebbleSh * 0.42, deepTeal * 0.48, bedAO);
    vec3 diffuseFloor = bedAlbedo * (ambientFloor + vec3(0.88, 0.95, 0.90) * ndl * bedAO * 1.15);

    // Iconic luminous #BFE8D8 mint caustic web popping sharply over darker pebbles!
    float causticFade = exp(-bedDepth * 0.38) * smoothstep(28.0, 2.5, tHit);
    vec3 caustics = evalCausticsRGB(bedXZ, uTime, causticFade) * (0.38 + 0.95 * ndl) * mix(0.18, 1.0, bedAO);
    vec3 litBed = diffuseFloor + caustics * (0.42 + 0.65 * bedAlbedo) * 1.48;

    // Beer-Lambert RGB attenuation (red absorbs fast -> sea green #3F7F74 -> deep teal #1E4A4A!)
    vec3 ext = vec3(1.65, 0.56, 0.48);
    vec3 trans = beerTransmittance(ext, pathT * 0.88);
    vec3 inScatter = mix(seaGreen * 0.46, deepTeal * 0.52, clamp(pathT * 0.36, 0.0, 1.0));
    vec3 refractedCol = mix(inScatter, litBed, trans);

    // 3. Crisp sky reflection + razor-sharp pinprick diamond sun glints (ZERO fat white blobs!)
    vec3 reflDir = reflect(rd, N);
    reflDir.y = max(reflDir.y, 0.02);
    vec3 skyRefl = evalSky(reflDir, sunDir) * 0.62;

    vec3 H = normalize(sunDir + V);
    float ndh = max(dot(N, H), 0.0);
    float specPin = pow(ndh, 1450.0) * 3.4;
    float specSheen = pow(ndh, 240.0) * 0.28;
    // Ultra-fine non-grid capillary diamond sparkles
    vec3 Nglint = normalize(vec3(-(waterInfo.y * 1.1 + cap.x * 2.1), 1.0, -(waterInfo.z * 1.1 + cap.y * 2.1)));
    float glintDot = max(dot(Nglint, H), 0.0);
    float sparkle = pow(glintDot, 2900.0) * 9.5 * detailFade;
    // Delicate thin horizontal anamorphic streak ONLY on tightest sparkles
    float anam = exp(-abs(ndc.y + 0.10) * 28.0) * pow(glintDot, 680.0) * 0.55 * farFade;
    vec3 sunGlints = vec3(1.0, 0.99, 0.96) * (specPin + specSheen + sparkle + anam);

    col = mix(refractedCol, skyRefl, reflW * 0.78) + sunGlints;

    // 4. Subtle aerial perspective ONLY near the very distant horizon (#9FB3B5)
    float distHaze = smoothstep(14.0, 56.0, tHit);
    col = mix(col, mix(deepTeal * 0.78, horizonH * 0.85, 0.76), distHaze * 0.82);
  }

  // Gentle soft highlight bloom (no white washout!)
  vec3 bloomExcess = max(col - vec3(1.35), vec3(0.0));
  col += bloomExcess * vec3(0.18, 0.20, 0.19);

  // AgX-punchy polynomial outputs display-encoded sRGB directly — DO NOT apply a second pow(1/2.2)!
  // (Double-gamma was the exact cause of wc02's milky pastel wash.)
  col *= 1.05;
  col = agxPunchy(col);
  float vig = 1.0 - 0.18 * dot(vUv - 0.5, vUv - 0.5);
  col *= vig;

  // +/-0.5/255 TPDF dither directly on display sRGB (zero 8-bit banding in deep teal!)
  float dither = (hash21(gl_FragCoord.xy + fract(uTime * 17.3)) + hash21(gl_FragCoord.xy + 19.7) - 1.0) / 255.0;
  col = clamp(col + dither, 0.0, 1.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic single-take camera path (exact seamless loop at t=0 == t=loopSec):
 *   0.0 - 6.5s : Oblique sunlit sea view (horizon peeks gently at very top edge)
 *   6.5 - 12.5s: Hand cursor drags down -> straight-down zenith over caustics net
 *  12.5 - 17.5s: Hero top-down caustics showcase (razor-sharp mint web over pebbles)
 *  17.5 - 23.5s: Hand cursor drags back up -> low oblique revealing #9FB3B5 hazy horizon + sun glints
 *  23.5 - 27.0s: Smooth loop return into opening oblique view
 */
function sampleCameraAndCursor(tNorm: number): {
  pos: [number, number, number];
  target: [number, number, number];
  fovDeg: number;
  cursorVisible: number;
  cursorX: number;
  cursorY: number;
  grabbing: boolean;
} {
  const t = tNorm * 27.0;

  // Elevation pitch (radians from horizontal; 1.46 rad ~= 84° straight down; 0.14 rad reveals #9FB3B5 hazy horizon!)
  let pitch = 0.58; // ~33 deg oblique opening
  if (t < 6.2) {
    pitch = 0.58 + 0.08 * smoothstep(0.0, 6.2, t);
  } else if (t < 12.4) {
    const u = smoothstep(6.2, 12.4, t);
    pitch = 0.66 + (1.46 - 0.66) * u;
  } else if (t < 17.4) {
    pitch = 1.46 - 0.04 * smoothstep(12.4, 17.4, t);
  } else if (t < 22.8) {
    const u = smoothstep(17.4, 20.4, t);
    pitch = 1.42 + (0.14 - 1.42) * u; // low oblique -> clearly shows soft hazy #9FB3B5 horizon & sun glints!
  } else {
    const u = smoothstep(22.8, 27.0, t);
    pitch = 0.14 + (0.58 - 0.14) * u; // exact loop match with t=0!
  }

  // Smooth continuous 1-full-turn orbit (cos/sin loop exact at tNorm=0 & 1!)
  const yaw = tNorm * Math.PI * 2.0 * 0.5 - 0.55;
  // Return yaw smoothly via sine modulation so start/end angles match 100%!
  const orbitYaw = -0.35 + 0.62 * Math.sin(tNorm * Math.PI * 2.0);
  void yaw;

  // Camera distance gently closer straight-down so pebbles fill frame luxuriously
  const dist = 4.65 - 1.35 * smoothstep(0.6, 1.45, pitch) + 0.75 * smoothstep(0.55, 0.26, pitch);
  const cx = Math.sin(orbitYaw) * Math.cos(pitch) * dist;
  const cy = Math.max(0.52, Math.sin(pitch) * dist);
  const cz = Math.cos(orbitYaw) * Math.cos(pitch) * dist;

  // Gentle target pan (0 at loop seam!)
  const driftX = 0.38 * Math.sin(tNorm * Math.PI * 2.0);
  const driftZ = -0.25 * Math.sin(tNorm * Math.PI * 4.0);

  // Hand cursor drags cleanly during BOTH tilt moves (Acts 2 & 4)
  let cursorVisible = 0;
  let grabbing = false;
  let cursorX = 0.72;
  let cursorY = 0.68;

  if (t >= 5.2 && t <= 13.0) {
    const fadeIn = smoothstep(5.2, 6.0, t);
    const fadeOut = 1.0 - smoothstep(12.2, 13.0, t);
    cursorVisible = fadeIn * fadeOut;
    grabbing = t >= 6.1 && t <= 12.1;
    const p = smoothstep(6.1, 12.1, t);
    cursorX = 0.66 - 0.22 * p;
    cursorY = 0.72 - 0.40 * p;
  } else if (t >= 16.6 && t <= 23.8) {
    const fadeIn = smoothstep(16.6, 17.3, t);
    const fadeOut = 1.0 - smoothstep(23.0, 23.8, t);
    cursorVisible = fadeIn * fadeOut;
    grabbing = t >= 17.4 && t <= 22.8;
    const p = smoothstep(17.4, 22.8, t);
    cursorX = 0.42 + 0.16 * p;
    cursorY = 0.30 + 0.42 * p;
  }

  return {
    pos: [cx + driftX, cy, cz + driftZ],
    target: [driftX, 0.0, driftZ],
    fovDeg: 46,
    cursorVisible,
    cursorX,
    cursorY,
    grabbing,
  };
}

export const WaterCaustics3D: React.FC<WaterCaustics3DProps> = ({
  uiLabel = "Shallow Sea",
  uiSublabel = "Interactive 3D · Caustics",
  totalFrames,
  startFrame = 0,
  width: propW,
  height: propH,
  fps: propFps,
}) => {
  const localFrame = useCurrentFrame();
  const cfg = useVideoConfig();
  const width = propW ?? cfg.width;
  const height = propH ?? cfg.height;
  const fps = propFps ?? cfg.fps;
  const loopFrames = Math.max(30, totalFrames ?? cfg.durationInFrames);
  const frame = startFrame + localFrame;
  const loopSec = loopFrames / fps;
  const tSec = (frame % loopFrames) / fps;
  const tNorm = ((frame % loopFrames) + loopFrames) % loopFrames / loopFrames;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const glStateRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.OrthographicCamera;
    mat: THREE.ShaderMaterial;
    ready: boolean;
  } | null>(null);

  const cam = useMemo(() => sampleCameraAndCursor(tNorm), [tNorm]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handle = delayRender("WaterCaustics3D WebGL init", { timeoutInMilliseconds: 60000 });
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "default",
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    // Shader applies AgX-punchy + sRGB encode directly — base renderer stays NoToneMapping!
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT_GLSL,
      fragmentShader: FRAG_GLSL,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uRes: { value: new THREE.Vector2(width, height) },
        uTime: { value: 0 },
        uLoopSec: { value: loopSec },
        uCamPos: { value: new THREE.Vector3(0, 2.2, 3.8) },
        uCamMat: { value: new THREE.Matrix3() },
        uFovScale: { value: Math.tan(((46 * Math.PI) / 180) * 0.5) },
      },
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    scene.add(quad);
    glStateRef.current = { renderer, scene, camera, mat, ready: true };
    requestAnimationFrame(() => continueRender(handle)); // bug-hunter-ignore: Remotion delayRender GPU flush

    return () => {
      quad.geometry.dispose();
      mat.dispose();
      renderer.dispose();
      glStateRef.current = null;
    };
  }, [width, height, loopSec]);

  // Synchronous deterministic render on every frame change (zero requestAnimationFrame drift!)
  useEffect(() => {
    const st = glStateRef.current;
    if (!st || !st.ready) return;

    const pos = new THREE.Vector3(...cam.pos);
    const target = new THREE.Vector3(...cam.target);
    const fwd = target.clone().sub(pos).normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, fwd).normalize();

    const camMat = new THREE.Matrix3().set(
      right.x, up.x, -fwd.x,
      right.y, up.y, -fwd.y,
      right.z, up.z, -fwd.z,
    );

    st.mat.uniforms.uRes.value.set(width, height);
    st.mat.uniforms.uTime.value = tSec;
    st.mat.uniforms.uLoopSec.value = loopSec;
    st.mat.uniforms.uCamPos.value.copy(pos);
    st.mat.uniforms.uCamMat.value.copy(camMat);
    st.mat.uniforms.uFovScale.value = Math.tan(((cam.fovDeg * Math.PI) / 180) * 0.5);
    st.renderer.render(st.scene, st.camera);
  }, [cam, tSec, loopSec, width, height]);

  return (
    <AbsoluteFill style={{ backgroundColor: "#1E4A4A", overflow: "hidden" }}>
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        style={{ width: "100%", height: "100%", display: "block" }}
      />

      {/* Minimal frosted-glass top-left UI pill (Prompt #4) */}
      <div
        style={{
          position: "absolute",
          top: 32,
          left: 32,
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "10px 18px 10px 10px",
          borderRadius: 999,
          backgroundColor: "rgba(18, 38, 40, 0.52)",
          backdropFilter: "blur(14px)",
          WebkitBackdropFilter: "blur(14px)",
          border: "1px solid rgba(191, 232, 216, 0.28)",
          boxShadow: "0 10px 30px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.22)",
          fontFamily: "Inter, system-ui, sans-serif",
        }}
      >
        {/* Crisp stylized water-wave avatar disc */}
        <div
          style={{
            width: 38,
            height: 38,
            borderRadius: "50%",
            background: "linear-gradient(135deg, #BFE8D8 0%, #3F7F74 52%, #1E4A4A 100%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "inset 0 1px 2px rgba(255,255,255,0.6), 0 2px 8px rgba(0,0,0,0.25)",
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <path d="M3 10.5C5.5 7.5 8.5 7.5 11 10.5C13.5 13.5 16.5 13.5 21 10.5" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" />
            <path d="M3 15.5C5.5 12.5 8.5 12.5 11 15.5C13.5 18.5 16.5 18.5 21 15.5" stroke="#BFE8D8" strokeWidth="2.0" strokeLinecap="round" />
          </svg>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <div style={{ color: "#FFFFFF", fontSize: 16, fontWeight: 700, letterSpacing: -0.2, lineHeight: 1.15 }}>
            {uiLabel}
          </div>
          <div style={{ color: "rgba(191, 232, 216, 0.85)", fontSize: 12, fontWeight: 500, lineHeight: 1.15 }}>
            {uiSublabel}
          </div>
        </div>
      </div>

      {/* Smooth interactive hand drag cursor (visible during tilt/orbit drags) */}
      {cam.cursorVisible > 0.01 && (
        <div
          style={{
            position: "absolute",
            left: `${cam.cursorX * 100}%`,
            top: `${cam.cursorY * 100}%`,
            transform: `translate(-24%, -18%) scale(${cam.grabbing ? 0.90 : 1.0})`,
            opacity: cam.cursorVisible,
            pointerEvents: "none",
          }}
        >
          {cam.grabbing && (
            <div
              style={{
                position: "absolute",
                left: 6,
                top: 4,
                width: 44,
                height: 44,
                borderRadius: "50%",
                border: "2px solid rgba(191, 232, 216, 0.65)",
                boxShadow: "0 0 18px rgba(191, 232, 216, 0.45)",
                transform: "translate(-50%, -50%)",
              }}
            />
          )}
          <svg
            width="42"
            height="42"
            viewBox="0 0 24 24"
            fill="#FFFFFF"
            stroke="#1A2A28"
            strokeWidth="1.4"
            strokeLinejoin="round"
            style={{ filter: "drop-shadow(0 6px 12px rgba(0, 0, 0, 0.38))" }}
          >
            <path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10m0-1.5a1.5 1.5 0 0 1 3 0V10m0-.8a1.5 1.5 0 0 1 3 0v4.3c0 3.3-2.2 6-5.6 6h-1.1c-2.1 0-3.8-1-4.8-2.8l-1.9-3.6a1.4 1.4 0 0 1 2.2-1.7L9 13V11z" />
          </svg>
        </div>
      )}
    </AbsoluteFill>
  );
};
