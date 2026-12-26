/**
 * Deterministic Cinema Camera Physics (`cameraPhysics.ts`).
 *
 * Implements Law 6 & Law 8 for zero-jitter headless rendering:
 *  - Smooth Catmull-Rom spline camera trajectories
 *  - Spring-damper physical inertia (zero robotic linear keyframes)
 *  - Subtle 6-DOF Perlin-like handheld body sway (seeded, strictly deterministic from `t = frame / fps`)
 *  - Optical lens focus breathing (`fov` shift) + 180-degree shutter sub-frame timestamp calculator
 */

import * as THREE from "three";

function hash1(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/** Smooth 1D deterministic gradient-like noise in [-1, 1] for handheld sway. */
export function smoothNoise1D(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  const a = hash1(i) * 2 - 1;
  const b = hash1(i + 1) * 2 - 1;
  return a + (b - a) * u;
}

/** Critically damped / under-damped spring progress for natural physical mass settle. */
export function springDamped(tNorm: number, omega = 9.5, zeta = 0.82): number {
  const t = Math.max(0, tNorm);
  if (zeta >= 1) {
    const k = Math.exp(-omega * t);
    return 1 - k * (1 + omega * t);
  }
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  const env = Math.exp(-zeta * omega * t);
  return 1 - env * (Math.cos(wd * t) + ((zeta * omega) / wd) * Math.sin(wd * t));
}

export interface CinemaTrajectorySample {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
  rollRad: number;
  fovDeltaDeg: number;
}

/**
 * Sample a smooth Catmull-Rom cinema trajectory with subtle 6-DOF Perlin body sway and focus breathing.
 */
export function sampleCinemaSpline(
  camWaypoints: Array<[number, number, number]>,
  targetWaypoints: Array<[number, number, number]>,
  tNorm: number,
  tSec: number,
  opts: {
    swayAmplitude?: number;
    rollAmplitudeRad?: number;
    breathingFovDeg?: number;
    seedOffset?: number;
  } = {},
): CinemaTrajectorySample {
  const clamped = Math.max(0, Math.min(1, tNorm));
  // Smooth ease-in-out curve so velocity never starts/stops robotically
  const eased = clamped * clamped * clamped * (clamped * (clamped * 6 - 15) + 10);

  const camCurve = new THREE.CatmullRomCurve3(
    camWaypoints.map((p) => new THREE.Vector3(...p)),
    false,
    "centripetal",
    0.5,
  );
  const tgtCurve = new THREE.CatmullRomCurve3(
    targetWaypoints.map((p) => new THREE.Vector3(...p)),
    false,
    "centripetal",
    0.5,
  );

  const pos = camCurve.getPoint(eased);
  const look = tgtCurve.getPoint(eased);

  const sway = opts.swayAmplitude ?? 0.028;
  const s = opts.seedOffset ?? 0;
  pos.x += smoothNoise1D(tSec * 0.65 + s + 1.1) * sway;
  pos.y += smoothNoise1D(tSec * 0.52 + s + 4.7) * sway * 0.72;
  pos.z += smoothNoise1D(tSec * 0.43 + s + 9.3) * sway * 0.45;

  const rollRad = smoothNoise1D(tSec * 0.37 + s + 17.2) * (opts.rollAmplitudeRad ?? 0.0045);
  const fovDeltaDeg = Math.sin(tSec * 0.45 + s) * (opts.breathingFovDeg ?? 0.22);

  return { position: pos, lookAt: look, rollRad, fovDeltaDeg };
}

/**
 * Computes deterministic 180-degree shutter sub-frame sample times for temporal motion blur.
 * Example: `fps=30, shutterAngleDeg=180, subSteps=4` -> 4 centered instants across 1/60s exposure window.
 */
export function getShutterSubFrameTimes(
  frameIndex: number,
  fps: number,
  subSteps = 1,
  shutterAngleDeg = 180,
): number[] {
  const safeFps = Math.max(1, fps);
  const tCenter = frameIndex / safeFps;
  const steps = Math.max(1, Math.round(subSteps));
  if (steps === 1) return [tCenter];
  const exposureSec = (shutterAngleDeg / 360) / safeFps;
  const half = exposureSec * 0.5;
  const out: number[] = [];
  for (let i = 0; i < steps; i += 1) {
    const u = (i + 0.5) / steps - 0.5;
    out.push(Math.max(0, tCenter + u * 2 * half));
  }
  return out;
}
