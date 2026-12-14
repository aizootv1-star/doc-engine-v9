import { Easing, interpolate, spring } from "remotion";
import type { MotionCurveId } from "../types/episode.v9";

export const SNAPPY_MAX_FRAMES = 42;

const BEZIER_MAP = {
  TACTILE_SNAP: Easing.bezier(0.16, 1, 0.3, 1),
  WHIP_PAN: Easing.bezier(0.77, 0, 0.175, 1),
  MAP_GLIDE: Easing.bezier(0.25, 0.1, 0.25, 1),
  EDITORIAL_EASE: Easing.bezier(0.4, 0, 0.2, 1),
  LINEAR_TICK: Easing.linear,
  BREATH_FLOAT: Easing.inOut(Easing.sin),
  STAMP_DECEL: Easing.out(Easing.cubic),
} as const;

const SNAPPY_CURVES = new Set<MotionCurveId>([
  "TACTILE_SNAP",
  "WHIP_PAN",
  "SPRING_SLAM",
  "STAMP_DECEL",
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
 * Stepped 12fps tactile paper/host jitter offset (strictly deterministic via frame math).
 */
export function stepped12FpsWave(frame: number, fps: number, amplitude = 1): number {
  const stepUnit = Math.max(1, Math.round(fps / 12));
  const stepped = Math.floor(frame / stepUnit);
  return Math.sin(stepped * 0.85) * amplitude;
}
