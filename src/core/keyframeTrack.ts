/**
 * After Effects–Style Multi-Keyframe Cubic-Bezier Graph Engine (`keyframeTrack.ts`).
 *
 * Solves the exact "stiff / hardcoded motion curves" problem with zero runtime deps:
 *  - Multi-keyframe tracks (`[{ frame, value, ease?, hold? }]`) for numbers, Vec2, Vec3, and hex colors.
 *  - Exact Newton-Raphson cubic-Bezier solver (identical math to CSS & After Effects speed graphs).
 *  - 100% deterministic & scrubbable by `frame` for Remotion Cloud shard renders.
 *  - Directly drives camera position/target/FOV/roll, DoF focus, opacity, scale, and prop rigs.
 */

export type BezierTuple = readonly [number, number, number, number];

export const AE_EASE_PRESETS = {
  linear: [0, 0, 1, 1],
  easyEase: [0.42, 0, 0.58, 1],
  easyEaseIn: [0.42, 0, 1, 1],
  easyEaseOut: [0, 0, 0.58, 1],
  expoOut: [0.16, 1, 0.3, 1],
  power2In: [0.55, 0.085, 0.68, 0.53],
  snapPunch: [0.05, 0.9, 0.1, 1.0],
  backOvershoot: [0.34, 1.56, 0.64, 1],
  cinematicDrift: [0.25, 0.1, 0.25, 1.0],
  heavySettle: [0.22, 1, 0.36, 1],
} as const satisfies Record<string, BezierTuple>;

export type AeEaseName = keyof typeof AE_EASE_PRESETS;
export type EaseSpec = BezierTuple | AeEaseName;

export interface Keyframe<T> {
  /** Frame index (0-based integer or fractional frame). */
  frame: number;
  /** Value at this keyframe. */
  value: T;
  /** Easing curve applied on the segment starting AT this keyframe toward the next keyframe. */
  ease?: EaseSpec;
  /** When true, holds this value constant until the next keyframe (step / cut keyframe). */
  hold?: boolean;
}

export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];

export interface CameraKeyframeSheet {
  fps: number;
  position: readonly Keyframe<Vec3>[];
  target: readonly Keyframe<Vec3>[];
  fov?: readonly Keyframe<number>[];
  rollDeg?: readonly Keyframe<number>[];
  dofFocus?: readonly Keyframe<number>[];
}

function resolveBezier(spec?: EaseSpec): BezierTuple {
  if (!spec) return AE_EASE_PRESETS.easyEase;
  if (typeof spec === "string") return AE_EASE_PRESETS[spec];
  return spec;
}

function sampleCubic(p1: number, p2: number, t: number): number {
  const u = 1 - t;
  return 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t;
}

function sampleCubicDeriv(p1: number, p2: number, t: number): number {
  const u = 1 - t;
  return 3 * u * u * p1 + 6 * u * t * (p2 - p1) + 3 * t * t * (1 - p2);
}

/** Exact Newton-Raphson + bisection fallback cubic-Bezier evaluator for x in [0, 1]. */
export function evalCubicBezier(x: number, bezier: BezierTuple): number {
  const [x1, y1, x2, y2] = bezier;
  const cx = Math.max(0, Math.min(1, x));
  if (cx === 0 || cx === 1) return cx;
  if (x1 === y1 && x2 === y2) return cx;

  let t = cx;
  for (let i = 0; i < 8; i++) {
    const err = sampleCubic(x1, x2, t) - cx;
    if (Math.abs(err) < 1e-6) return sampleCubic(y1, y2, t);
    const d = sampleCubicDeriv(x1, x2, t);
    if (Math.abs(d) < 1e-6) break;
    t -= err / d;
    if (t < 0 || t > 1) break;
  }

  // Guaranteed monotonic bisection fallback
  let lo = 0;
  let hi = 1;
  t = cx;
  for (let i = 0; i < 16; i++) {
    const val = sampleCubic(x1, x2, t);
    if (Math.abs(val - cx) < 1e-6) break;
    if (val < cx) lo = t;
    else hi = t;
    t = 0.5 * (lo + hi);
  }
  return sampleCubic(y1, y2, t);
}

function findSegment<T>(frame: number, track: readonly Keyframe<T>[]): {
  a: Keyframe<T>;
  b: Keyframe<T>;
  k: number;
  done: boolean;
} {
  if (track.length === 0) {
    throw new Error("Keyframe track must contain at least 1 keyframe.");
  }
  if (track.length === 1 || frame <= track[0].frame) {
    return { a: track[0], b: track[0], k: 0, done: true };
  }
  const last = track[track.length - 1];
  if (frame >= last.frame) {
    return { a: last, b: last, k: 1, done: true };
  }

  for (let i = 0; i < track.length - 1; i++) {
    const a = track[i];
    const b = track[i + 1];
    if (frame >= a.frame && frame <= b.frame) {
      if (a.hold || b.frame === a.frame) {
        return { a, b: a, k: 0, done: true };
      }
      const raw = (frame - a.frame) / (b.frame - a.frame);
      const k = evalCubicBezier(raw, resolveBezier(a.ease));
      return { a, b, k, done: false };
    }
  }
  return { a: last, b: last, k: 1, done: true };
}

/** Evaluate a scalar numeric keyframe track at `frame`. */
export function evalNumberTrack(frame: number, track: readonly Keyframe<number>[]): number {
  const seg = findSegment(frame, track);
  if (seg.done) return seg.a.value;
  return seg.a.value + (seg.b.value - seg.a.value) * seg.k;
}

/** Evaluate a 2D vector keyframe track at `frame`. */
export function evalVec2Track(frame: number, track: readonly Keyframe<Vec2>[]): [number, number] {
  const seg = findSegment(frame, track);
  if (seg.done) return [seg.a.value[0], seg.a.value[1]];
  return [
    seg.a.value[0] + (seg.b.value[0] - seg.a.value[0]) * seg.k,
    seg.a.value[1] + (seg.b.value[1] - seg.a.value[1]) * seg.k,
  ];
}

/** Evaluate a 3D vector keyframe track at `frame`. */
export function evalVec3Track(frame: number, track: readonly Keyframe<Vec3>[]): [number, number, number] {
  const seg = findSegment(frame, track);
  if (seg.done) return [seg.a.value[0], seg.a.value[1], seg.a.value[2]];
  return [
    seg.a.value[0] + (seg.b.value[0] - seg.a.value[0]) * seg.k,
    seg.a.value[1] + (seg.b.value[1] - seg.a.value[1]) * seg.k,
    seg.a.value[2] + (seg.b.value[2] - seg.a.value[2]) * seg.k,
  ];
}

function parseHexRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "").trim();
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHexRgb(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Evaluate a hex color (`#RRGGBB`) keyframe track at `frame`. */
export function evalColorTrack(frame: number, track: readonly Keyframe<string>[]): string {
  const seg = findSegment(frame, track);
  if (seg.done) return seg.a.value;
  const c0 = parseHexRgb(seg.a.value);
  const c1 = parseHexRgb(seg.b.value);
  return toHexRgb(
    c0[0] + (c1[0] - c0[0]) * seg.k,
    c0[1] + (c1[1] - c0[1]) * seg.k,
    c0[2] + (c1[2] - c0[2]) * seg.k,
  );
}

/** Evaluate a complete multi-property 3D camera sheet at `frame`. */
export function evalCameraSheet(frame: number, sheet: CameraKeyframeSheet): {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  rollDeg: number;
  dofFocus: number;
} {
  return {
    position: evalVec3Track(frame, sheet.position),
    target: evalVec3Track(frame, sheet.target),
    fov: sheet.fov ? evalNumberTrack(frame, sheet.fov) : 38,
    rollDeg: sheet.rollDeg ? evalNumberTrack(frame, sheet.rollDeg) : 0,
    dofFocus: sheet.dofFocus ? evalNumberTrack(frame, sheet.dofFocus) : 6.0,
  };
}
