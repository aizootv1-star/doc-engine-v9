/**
 * Deterministic Zack D. 3D Cinema Math Helpers (`src/core/zackCinemaMath.ts`).
 *
 * Clean pure-math utilities ported into doc-engine-v9 (100% deterministic, zero live clock,
 * zero standalone Playwright bypass). Powers AnatomyXRay3D, SpaceCinema3D, and future
 * multi-scale 3D explainers (microscope -> deep space) driven by `config/ZACK_D_3D_DNA.json`.
 */

export type ZackScaleBand =
  | "quantum_micro"
  | "inside_body_anatomy"
  | "tabletop_macro_demo"
  | "human_action_room"
  | "street_city_engineering"
  | "earth_atmosphere_orbital"
  | "deep_space_cosmic";

export type ZackLightingPreset =
  | "overcast_cinema_zack"
  | "bright_physics_cyan"
  | "dark_noir_macro"
  | "deep_space_vacuum";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TwoBoneIkResult {
  shoulderAngleRad: number;
  elbowBendRad: number;
  clampedDistance: number;
}

/**
 * Analytic 2-bone limb IK solver (planar bend around target distance) — useful for
 * rigging arms, surgical tweezers, or robotic pointers toward exact 3D hit points.
 */
export function solveTwoBoneIk(
  origin: Vec3,
  target: Vec3,
  upperLen: number,
  lowerLen: number,
): TwoBoneIkResult {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const dz = target.z - origin.z;
  const rawDist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const minDist = Math.max(1e-4, Math.abs(upperLen - lowerLen) + 1e-4);
  const maxDist = Math.max(minDist, upperLen + lowerLen - 1e-4);
  const d = Math.min(maxDist, Math.max(minDist, rawDist));

  const cosShoulder = (upperLen * upperLen + d * d - lowerLen * lowerLen) / (2 * upperLen * d);
  const cosElbow = (upperLen * upperLen + lowerLen * lowerLen - d * d) / (2 * upperLen * lowerLen);
  const clampedShoulder = Math.min(1, Math.max(-1, cosShoulder));
  const clampedElbow = Math.min(1, Math.max(-1, cosElbow));

  return {
    shoulderAngleRad: Math.acos(clampedShoulder),
    elbowBendRad: Math.PI - Math.acos(clampedElbow),
    clampedDistance: d,
  };
}

/**
 * Red force-ripple shockwave ring state (REF_4 slow-mo impact physics).
 * Pure function of normalized frame time.
 */
export function impactRippleState(
  timeSec: number,
  periodSec = 0.95,
  minScale = 0.42,
  maxScale = 2.35,
): { scale: number; opacity: number; phase: number } {
  const safePeriod = Math.max(0.2, periodSec);
  const phase = ((timeSec % safePeriod) + safePeriod) % safePeriod / safePeriod;
  const eased = 1 - Math.pow(1 - phase, 2.2);
  return {
    scale: minScale + (maxScale - minScale) * eased,
    opacity: Math.max(0, (1 - phase) * 0.88),
    phase,
  };
}

/**
 * Freeze-frame simulation ramp (R3D_1 akinetopsia pouring-water demo):
 * smoothly slows simulation time to ~0.04x mid-shot while camera keeps orbiting.
 */
export function freezeRampProgress(
  normalizedT: number,
  holdStart = 0.3,
  holdEnd = 0.72,
  floorSpeed = 0.04,
): { simSpeed: number; isFrozen: boolean; effectiveT: number } {
  const t = Math.min(1, Math.max(0, normalizedT));
  if (t >= holdStart && t <= holdEnd) {
    return {
      simSpeed: floorSpeed,
      isFrozen: true,
      effectiveT: holdStart + (t - holdStart) * floorSpeed,
    };
  }
  if (t > holdEnd) {
    const frozenSpan = (holdEnd - holdStart) * floorSpeed;
    return {
      simSpeed: 1,
      isFrozen: false,
      effectiveT: holdStart + frozenSpan + (t - holdEnd),
    };
  }
  return { simSpeed: 1, isFrozen: false, effectiveT: t };
}

/**
 * Glowing ring wormhole portal expansion scale & pulse (R3D_2 single-take flythrough).
 */
export function wormholePortalScale(
  normalizedT: number,
  pulseSec: number,
): { ringScale: number; glowOpacity: number; zOffset: number } {
  const t = Math.min(1, Math.max(0, normalizedT));
  const ease = t * t * (3 - 2 * t);
  const pulse = 1 + 0.035 * Math.sin(pulseSec * 3.8);
  return {
    ringScale: (0.86 + ease * 1.45) * pulse,
    glowOpacity: Math.max(0.15, Math.min(0.95, 0.72 + 0.2 * Math.sin(pulseSec * 5.2) - ease * 0.28)),
    zOffset: -1.4 + ease * 3.1,
  };
}

const SCALE_PATTERNS: Array<{ band: ZackScaleBand; re: RegExp }> = [
  { band: "quantum_micro", re: /\b(atom|quantum|molecule|dna|cell|bacteria|virus|aphid|micro|neuron|synapse|transistor)\b/i },
  { band: "deep_space_cosmic", re: /\b(galaxy|black hole|wormhole|time machine|supernova|nebula|universe|light year|cosmos|asteroid)\b/i },
  { band: "earth_atmosphere_orbital", re: /\b(earth|globe|planet|ocean|satellite|orbit|iss|atmosphere|hurricane|mars|moon|gravity)\b/i },
  { band: "inside_body_anatomy", re: /\b(heart|valve|artery|vein|blood|rbc|lung|brain|cortex|retina|eyeball|optic|nerve|kidney|liver|gut|organ|anatomy)\b/i },
  { band: "street_city_engineering", re: /\b(street|road|car|traffic|city|building|bridge|tower|dam|tunnel|earthquake|explosion)\b/i },
  { band: "tabletop_macro_demo", re: /\b(cup|glass|water|pour|salt|broccoli|apple|garlic|blender|lemon|timer|clock|magnet|bullet|armor)\b/i },
];

export function pickScaleBandFromText(text: string): ZackScaleBand {
  for (const row of SCALE_PATTERNS) {
    if (row.re.test(text || "")) return row.band;
  }
  return "inside_body_anatomy";
}

export function lightingColorsForPreset(preset: ZackLightingPreset): {
  bg: string;
  key: string;
  rim: string;
  accent: string;
} {
  switch (preset) {
    case "bright_physics_cyan":
      return { bg: "#0B2235", key: "#FFFFFF", rim: "#06B6D4", accent: "#38BDF8" };
    case "dark_noir_macro":
      return { bg: "#090707", key: "#FDE68A", rim: "#F87171", accent: "#F59E0B" };
    case "deep_space_vacuum":
      return { bg: "#03060E", key: "#FFF7ED", rim: "#60A5FA", accent: "#A78BFA" };
    case "overcast_cinema_zack":
    default:
      return { bg: "#101824", key: "#F1F5F9", rim: "#38BDF8", accent: "#7DD3FC" };
  }
}

/**
 * Safe caption placement helper (avoids overlapping centered lower aorta / organ silhouettes).
 */
export function resolveCaptionClearance(
  meshBottomNormY: number,
  isVertical: boolean,
): { bottomPx: number; alignLeft: boolean } {
  const defaultBottom = isVertical ? 260 : 88;
  // If hero mesh extends below 72% down frame, lift or shift caption cleanly out of silhouette
  if (meshBottomNormY >= 0.72) {
    return { bottomPx: isVertical ? 172 : 58, alignLeft: isVertical };
  }
  return { bottomPx: defaultBottom, alignLeft: false };
}
