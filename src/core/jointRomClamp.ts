/**
 * Anatomical Range-of-Motion (ROM) clamps adapted from Apache-2.0 `dsh-montagex` motion compiler.
 * Prevents 2D/3D procedural rigs from bending shoulders, elbows, knees, or neck beyond realistic angles.
 */

export const JOINT_ROM_DEGREES: Record<string, readonly [number, number]> = {
  elbowFlex: [0, 150],
  kneeFlex: [0, 150],
  shoulderFlex: [-60, 180],
  shoulderAbduct: [0, 180],
  headTwist: [-80, 80],
  headTilt: [-35, 35],
};

export function clampJointDeg(joint: keyof typeof JOINT_ROM_DEGREES, deg: number): number {
  const bounds = JOINT_ROM_DEGREES[joint];
  if (!bounds) return deg;
  return Math.max(bounds[0], Math.min(bounds[1], deg));
}
