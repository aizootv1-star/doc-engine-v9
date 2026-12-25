import { Easing, interpolate, spring } from "remotion";
import type { MotionCurveId } from "../types/episode.v9";

export const SNAPPY_MAX_FRAMES = 42;

const guard =
  (fn: (t: number) => number) =>
  (t: number): number =>
    t <= 0 ? 0 : t >= 1 ? 1 : fn(t);

const snapOver = (A: number, ta: number, td: number): ((t: number) => number) => {
  const f = (t: number) => (1 + A * Math.exp(-t / td)) * (1 - Math.exp(-t / ta));
  const n = f(1);
  return guard((t) => f(t) / n);
};

const dampedSpringCurve = (c: number, om: number): ((t: number) => number) => {
  const f = (t: number) => 1 - Math.exp(-c * t) * (Math.cos(om * t) + (c / om) * Math.sin(om * t));
  const n = f(1);
  return guard((t) => f(t) / n);
};

const snapRamp = (w: number, tau: number): ((t: number) => number) => {
  const n = w * (1 - Math.exp(-1 / tau)) + (1 - w);
  return guard((t) => (w * (1 - Math.exp(-t / tau)) + (1 - w) * t) / n);
};

const expoOut = (k: number): ((t: number) => number) => {
  const denom = 1 - Math.exp(-k);
  return guard((t) => (1 - Math.exp(-k * t)) / denom);
};

const BEZIER_MAP: Record<Exclude<MotionCurveId, "SPRING_SLAM">, (t: number) => number> = {
  TACTILE_SNAP: Easing.bezier(0.16, 1, 0.3, 1),
  WHIP_PAN: Easing.bezier(0.77, 0, 0.175, 1),
  MAP_GLIDE: Easing.bezier(0.25, 0.1, 0.25, 1),
  EDITORIAL_EASE: Easing.bezier(0.4, 0, 0.2, 1),
  LINEAR_TICK: Easing.linear,
  BREATH_FLOAT: Easing.inOut(Easing.sin),
  STAMP_DECEL: Easing.out(Easing.cubic),
  MAP_FLY: Easing.bezier(0.2, 0, 0, 1),
  EASE_OUT_QUAD: Easing.bezier(0.5, 1, 0.89, 1),
  EASE_IN_OUT_QUAD: Easing.bezier(0.45, 0, 0.55, 1),
  EASE_IN_OUT_EXPO: Easing.bezier(0.87, 0, 0.13, 1),
  EASE_OUT_QUART: Easing.bezier(0.25, 1, 0.5, 1),
  EASE_OUT_CIRC: Easing.bezier(0.075, 0.82, 0.165, 1),
  // Measured eases fitted to 53 reference motion films (Apache-2.0 motionmaxxing)
  CRASH_IN: snapOver(2.0, 0.19, 0.218),
  POP_OVER: dampedSpringCurve(2.67, 4.36),
  SNAP_SETTLE: snapRamp(0.942, 0.118),
  SOFT_LAND: expoOut(3.41),
  ACCEL_EXIT: guard((t) => Math.pow(t, 2.6)),
  GLIDE: guard((t) => 1 - Math.pow(1 - t, 1.7)),
};

const SNAPPY_CURVES = new Set<MotionCurveId>([
  "TACTILE_SNAP",
  "WHIP_PAN",
  "SPRING_SLAM",
  "STAMP_DECEL",
  "EASE_OUT_CIRC",
  "EASE_IN_OUT_EXPO",
  "CRASH_IN",
  "POP_OVER",
  "SNAP_SETTLE",
  "SOFT_LAND",
  "ACCEL_EXIT",
  "GLIDE",
]);

/**
 * Compute deterministic 0 -> 1 animation progress for any V9 canonical motion curve.
 * Automatically clamps snappy entrance windows to <= 42 frames (`TACTILE_SNAP` rule).
 */
export function getCurveProgress(
  frame: number,
  fps: number,
  curve: MotionCurveId,
  durationFrames = 14,
  startFrame = 0,
): number {
  const safeDuration = SNAPPY_CURVES.has(curve)
    ? Math.max(4, Math.min(SNAPPY_MAX_FRAMES, durationFrames))
    : Math.max(4, durationFrames);

  if (curve === "SPRING_SLAM") {
    return spring({
      frame: Math.max(0, frame - startFrame),
      fps,
      durationInFrames: safeDuration,
      config: { stiffness: 320, damping: 16, mass: 0.9 },
    });
  }

  return interpolate(
    frame,
    [startFrame, startFrame + safeDuration],
    [0, 1],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: BEZIER_MAP[curve],
    },
  );
}

/**
 * Subtle continuous camera breathing scale (1.00 -> 1.07) so zero frames are dead static.
 */
export function continuousCameraDrift(
  localFrame: number,
  totalFrames: number,
  amplitude = 0.065,
): number {
  return interpolate(localFrame, [0, Math.max(1, totalFrames)], [1.0, 1.0 + amplitude], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.sin),
  });
}

/**
 * Guaranteed non-zero linear orbital map/card drift (`0.9%/sec` default) so long holds
 * and post-trace map endings never hit Video-13 (`0px` end-freeze) dead frames.
 */
export function linearOrbitalDrift(
  localFrame: number,
  fps: number,
  ratePerSec = 0.011,
): { scale: number; panXpx: number; panYpx: number } {
  const sec = Math.max(0, localFrame) / Math.max(1, fps);
  return {
    scale: 1 + sec * ratePerSec,
    panXpx: -sec * 8.5,
    panYpx: -sec * 4.2,
  };
}

/**
 * Video-1 (`V08`) Yo-Yo Focus Camera Math:
 * 0-22% Wide Dutch settle -> 22-48% Push Stat A -> 48-70% Pull-Back Morph -> 70-100% Push Stat B.
 */
export function yoYoFocusTransform(
  localFrame: number,
  totalFrames: number,
  targetAX = -140,
  targetAY = -40,
  targetBX = 140,
  targetBY = 45,
): { scale: number; tx: number; ty: number } {
  const t = Math.min(1, Math.max(0, localFrame / Math.max(1, totalFrames)));
  const easeIO = Easing.inOut(Easing.cubic);
  if (t < 0.22) {
    const p = easeIO(t / 0.22);
    return { scale: 1.0 + p * 0.02, tx: 0, ty: 0 };
  }
  if (t < 0.48) {
    const p = easeIO((t - 0.22) / 0.26);
    return { scale: 1.02 + p * 0.035, tx: targetAX * p, ty: targetAY * p };
  }
  if (t < 0.70) {
    const p = easeIO((t - 0.48) / 0.22);
    return { scale: 1.055 - p * 0.025, tx: targetAX * (1 - p), ty: targetAY * (1 - p) };
  }
  const p = easeIO((t - 0.70) / 0.30);
  return { scale: 1.03 + p * 0.03, tx: targetBX * p, ty: targetBY * p };
}

/**
 * Video-1 (`V08`) Dutch-angle terminal slam settling smoothly over 0.5s.
 */
export function dutchSlamRollDeg(
  localFrame: number,
  settleFrames = 15,
  initialDeg = 16,
): number {
  return interpolate(localFrame, [0, Math.max(4, settleFrames)], [initialDeg, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
}

/**
 * Video-3 (`V04`) & Video-8 (`V23`) decaying `2px` red/cyan RGB chromatic split on impact slams.
 */
export function chromaticAberrationSplit(
  localFrame: number,
  hitStartFrame = 0,
  maxOffsetPx = 2.6,
): number {
  const age = localFrame - hitStartFrame;
  if (age < 0 || age > 10) return 0;
  return interpolate(age, [0, 10], [maxOffsetPx, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.quad),
  });
}

/**
 * Arc-length parameterized polyline tip sampler for GeoLayers routes/rivers (`Video 13`).
 */
export function samplePolylineAtT<T extends { name: string; x: number; y: number }>(
  points: T[],
  tRaw: number,
): { x: number; y: number; activePoints: Array<{ name: string; x: number; y: number }>; segIndex: number } {
  if (points.length === 0) {
    return { x: 500, y: 281, activePoints: [], segIndex: 0 };
  }
  if (points.length === 1) {
    return { x: points[0].x, y: points[0].y, activePoints: [points[0]], segIndex: 0 };
  }
  const t = Math.min(1, Math.max(0, tRaw));
  const segLengths: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const dx = points[i + 1].x - points[i].x;
    const dy = points[i + 1].y - points[i].y;
    const len = Math.max(0.001, Math.hypot(dx, dy));
    segLengths.push(len);
    totalLen += len;
  }

  let targetDist = t * totalLen;
  let segIdx = 0;
  while (segIdx < segLengths.length - 1 && targetDist > segLengths[segIdx]) {
    targetDist -= segLengths[segIdx];
    segIdx++;
  }
  const segT = Math.min(1, Math.max(0, targetDist / segLengths[segIdx]));
  const p0 = points[segIdx];
  const p1 = points[segIdx + 1];
  const x = p0.x + (p1.x - p0.x) * segT;
  const y = p0.y + (p1.y - p0.y) * segT;
  const activePoints = points
    .slice(0, segIdx + 1)
    .map((p) => ({ name: p.name, x: p.x, y: p.y }))
    .concat([{ name: "TIP", x, y }]);
  return { x, y, activePoints, segIndex: segIdx };
}

/**
 * Stepped 12fps tactile paper/host jitter offset (strictly deterministic via frame math).
 */
export function stepped12FpsWave(frame: number, fps: number, amplitude = 1): number {
  const stepUnit = Math.max(1, Math.round(fps / 12));
  const stepped = Math.floor(frame / stepUnit);
  return Math.sin(stepped * 0.85) * amplitude;
}

/**
 * Harmonic optical rack-focus (`photography.md`): `focus = 1 / lerp(1 / nearFocus, 1 / farFocus, rack)`
 * Gives natural physical diopter pull rather than flat linear interpolation.
 */
export function harmonicRackFocus(
  frame: number,
  startFrame = 0,
  durationFrames = 18,
  nearFocus = 0.35,
  farFocus = 1.0,
): number {
  const rack = interpolate(
    frame,
    [startFrame, startFrame + Math.max(2, durationFrames)],
    [0, 1],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.25, 0.1, 0.25, 1),
    },
  );
  const invNear = 1 / Math.max(0.05, nearFocus);
  const invFar = 1 / Math.max(0.05, farFocus);
  return 1 / (invNear + (invFar - invNear) * rack);
}

/**
 * Velocity-addition clamp (`motion.md`): prevents simultaneous eased camera + eased rig offsets
 * from stacking into a single-frame snap jump.
 */
export function clampCombinedRigOffset(
  baseOffset: number,
  secondaryOffset: number,
  maxCombinedAbs: number,
): number {
  const sum = baseOffset + secondaryOffset;
  return Math.max(-maxCombinedAbs, Math.min(maxCombinedAbs, sum));
}

/**
 * Analytical damped harmonic oscillator spring (`explainer-video/core/runtime/motion.js`).
 * Obeys physical mass-spring-damper equations cleanly across 24/30/60fps.
 */
export function analyticalSpring(
  dtSec: number,
  opts: { stiffness?: number; damping?: number; mass?: number; velocity?: number } = {},
): number {
  if (dtSec <= 0) return 0;
  const { stiffness = 190, damping = 20, mass = 1, velocity = 0 } = opts;
  const w0 = Math.sqrt(stiffness / Math.max(0.05, mass));
  const zeta = damping / (2 * Math.sqrt(stiffness * Math.max(0.05, mass)));
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    const env = Math.exp(-zeta * w0 * dtSec);
    const b = (zeta * w0 - velocity) / wd;
    return 1 - env * (Math.cos(wd * dtSec) + b * Math.sin(wd * dtSec));
  }
  const env = Math.exp(-w0 * dtSec);
  return 1 - env * (1 + (w0 - velocity) * dtSec);
}

/**
 * Optical beat-cut zoom punch + continuous push-in + subtle handheld drift
 * (`explainer-video/core/runtime/cinema-fx.js` adapted deterministically for Remotion).
 */
export function beatCameraPunch(
  localFrame: number,
  fps: number,
  totalFrames: number,
  opts: { punchZoom?: number; pushZoom?: number; driftPx?: number } = {},
): { zoom: number; driftX: number; driftY: number; rollDeg: number } {
  const { punchZoom = 0.032, pushZoom = 0.035, driftPx = 4.2 } = opts;
  const t = Math.max(0, localFrame) / Math.max(1, fps);
  const segP = Math.min(1, Math.max(0, localFrame / Math.max(1, totalFrames)));
  // Micro punch settles cleanly within first 0.28s of a beat cut
  const punchWindow = 0.28;
  const punch = t < punchWindow ? Math.pow(1 - t / punchWindow, 2) * punchZoom : 0;
  const push = Math.sin(segP * (Math.PI * 0.5)) * pushZoom;
  return {
    zoom: 1 + push + punch,
    driftX: Math.sin(t * 1.45 + 0.7) * driftPx,
    driftY: Math.cos(t * 1.2 + 1.1) * (driftPx * 0.65),
    rollDeg: Math.sin(t * 0.9) * 0.25,
  };
}

/**
 * Deterministic multi-harmonic wander (`[-1, 1]`, `director/stage.js` pattern) using pure frame math.
 */
export function smoothWander(frame: number, fps: number, seed = 0): number {
  const t = Math.max(0, frame) / Math.max(1, fps);
  return (
    Math.sin(t * 1.07 + seed * 5.1) +
    Math.sin(t * 1.83 + seed * 2.3) * 0.6 +
    Math.sin(t * 0.61 + seed * 9.7) * 0.8
  ) / 2.4;
}

/**
 * Anticipation wind-up + burst launch (`director/motion.js` `pull` + `launch` easing, clamped <= 42f).
 * Pulls back smoothly (`-pullRatio`) during `windShare` of the window before launching to `1`.
 */
export function anticipationProgress(
  frame: number,
  fps: number,
  durationFrames = 18,
  startFrame = 0,
  pullRatio = 0.12,
  windShare = 0.36,
): number {
  const safeDur = Math.max(6, Math.min(SNAPPY_MAX_FRAMES, durationFrames));
  const p = Math.min(1, Math.max(0, (frame - startFrame) / safeDur));
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  const w = Math.min(0.45, Math.max(0.18, windShare));
  const softEase = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);
  if (p < w) {
    return -pullRatio * softEase(p / w);
  }
  const u = (p - w) / Math.max(1e-4, 1 - w);
  // Burst-and-coast curve (`a=0.26, n=2.1`) from director/lib/motion.js
  const a = 0.26;
  const n = 2.1;
  const v = n / (1 - a + (n * a) / 3);
  const launch =
    u < a
      ? (v * u * u * u) / (3 * a * a)
      : Math.min(1, (v * a) / 3 + (1 - (v * a) / 3) * (1 - Math.pow(1 - (u - a) / (1 - a), n)));
  return -pullRatio + (1 + pullRatio) * launch;
  void fps;
}

/**
 * Damped pendulum secondary follow-through (`director/motion.js` convolution impulse response).
 * Returns `0` when parent is at rest; trails behind during motion, swings past on stop, and settles.
 */
export function followPendulumLag(
  sampleParent: (f: number) => number,
  frame: number,
  fps: number,
  opts: { swingHz?: number; damp?: number; gain?: number; lagSec?: number } = {},
): number {
  const { swingHz = 1.6, damp = 0.22, gain = 1.0, lagSec = 0 } = opts;
  const safeFps = Math.max(1, fps);
  const w = 2 * Math.PI * swingHz;
  const clampedDamp = Math.min(0.95, Math.max(0.05, damp));
  const wd = w * Math.sqrt(1 - clampedDamp * clampedDamp);
  const horizonSec = Math.min(3.0, 4.2 / (clampedDamp * w));
  const samples = 48;

  let weightSum = 0;
  let weightedSum = 0;
  for (let i = 0; i < samples; i++) {
    const x = ((i + 0.5) / samples) * horizonSec;
    const kernel = Math.exp(-clampedDamp * w * x) * Math.sin(wd * x);
    const pastFrame = frame - (lagSec + x) * safeFps;
    weightedSum += sampleParent(pastFrame) * kernel;
    weightSum += kernel;
  }
  const nowVal = sampleParent(frame);
  const avgPast = weightSum !== 0 ? weightedSum / weightSum : nowVal;
  return (avgPast - nowVal) * gain;
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const seg01 = (t: number, a: number, b: number): number => clamp01((t - a) / Math.max(1e-5, b - a));
const cubicInOut = (k: number): number => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const backOut = (k: number, s = 1.4): number => 1 + (s + 1) * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2);

/**
 * 3D Animator Weight Curves (`3d-animator/kit/moves.js`):
 * Pure functions of time `tSec` so every frame renders deterministically in any shard order.
 */
export function stretchWeightK(
  tSec: number,
  startSec = 0.4,
  opts: { rise?: number; back?: number; dip?: number; lead?: number } = {},
): number {
  const { rise = 0.35, back = 0.125, dip = 0.07, lead = 0.09 } = opts;
  const d = tSec - startSec;
  if (d < -lead) return 0;
  if (d < 0) return -dip * Math.sin((Math.PI * (d + lead)) / lead);
  if (d < rise) return 1 - Math.pow(1 - d / rise, 3);
  const e = d - rise;
  return 1 - back + back * Math.exp(-e * 7) * Math.cos(e * 15);
}

export function squishWeightK(
  tSec: number,
  startSec = 0.4,
  opts: { press?: number; hold?: number } = {},
): number {
  const { press = 0.18, hold = 0.2 } = opts;
  const d = tSec - startSec;
  if (d <= 0) return 0;
  if (d < press) return cubicInOut(d / press);
  if (d < press + hold) return 1 + 0.03 * Math.sin(((d - press) / hold) * Math.PI);
  const e = d - press - hold;
  return Math.exp(-e * 11) * Math.cos(e * 17);
}

export function gravityJumpCurve(
  tSec: number,
  startSec = 0.4,
  opts: { heightM?: number; crouchSec?: number } = {},
): { y: number; crouch: number; air: number; hit: number; rock: number; landSec: number } {
  const g = 9.8;
  const h = opts.heightM ?? 0.28;
  const crouch = opts.crouchSec ?? 0.1;
  const v = Math.sqrt(2 * g * h);
  const dur = (2 * v) / g;
  const d = tSec - startSec;
  const landSec = startSec + dur;
  const l = tSec - landSec;
  return {
    y: d > 0 && d < dur ? v * d - 0.5 * g * d * d : 0,
    crouch: Math.sin(Math.PI * seg01(tSec, startSec - crouch, startSec)),
    air: Math.sin(Math.PI * seg01(tSec, startSec, landSec)),
    hit: l > 0 ? Math.exp(-l * 34) : 0,
    rock: l > 0 ? Math.exp(-l * 5) * Math.sin(l * 23) : 0,
    landSec,
  };
}

export function apartExplodeK(
  tSec: number,
  startSec = 0.35,
  lockSec = 2.4,
  lagSec = 0,
  opts: { outSec?: number; snapSec?: number } = {},
): number {
  const outSec = opts.outSec ?? 0.4;
  const snapSec = opts.snapSec ?? 0.2;
  const d = tSec - startSec - lagSec;
  if (d <= 0) return 0;
  const up = d < outSec ? backOut(d / outSec) : 1 + 0.012 * Math.sin((d - outSec) * 5.5);
  const b = seg01(tSec, lockSec - snapSec + lagSec * 0.4, lockSec);
  return up * (1 - b * b * b);
}

export function lockImpactShake(tSec: number, lockSec = 2.4): number {
  const d = tSec - lockSec;
  return d > 0 ? Math.exp(-d * 30) * Math.cos(d * 60) : 0;
}
