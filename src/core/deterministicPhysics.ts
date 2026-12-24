/**
 * Deterministic Physics & Voxel Math Kit (`build-your-own-x`: Physics Engine & Voxel Engine).
 *
 * 100% pure closed-form / seeded math driven by explicit time `t` (seconds):
 *  - Zero wall-clock state, zero `Math.random()`, fully scrubbable for Remotion cloud shards.
 *  - Includes volume-preserving squash-and-stretch matching Director 4-Pass rules (`sx * sy ≈ 1`).
 */

export interface DropBounceResult {
  y: number;
  vy: number;
  squashX: number;
  squashY: number;
  impactStrength: number; // 0..1 right at ground contact
}

export interface DropBounceOptions {
  startHeight: number;
  groundY?: number;
  gravity?: number;
  restitution?: number;
  impactWindowSec?: number;
}

/** Exact closed-form bouncing body with impact squash-and-stretch. */
export function solveDropBounce(tSec: number, opts: DropBounceOptions): DropBounceResult {
  const g = opts.gravity ?? 9.81;
  const e = Math.max(0.0, Math.min(0.95, opts.restitution ?? 0.56));
  const groundY = opts.groundY ?? 0;
  const h0 = Math.max(0.001, opts.startHeight);
  const t = Math.max(0, tSec);

  const t0 = Math.sqrt((2 * h0) / g);
  if (t < t0) {
    const y = groundY + h0 - 0.5 * g * t * t;
    const vy = -g * t;
    const stretch = Math.min(1.18, 1.0 + Math.abs(vy) * 0.015);
    return { y, vy, squashX: 1 / Math.sqrt(stretch), squashY: stretch, impactStrength: 0 };
  }

  let elapsed = t - t0;
  let vBounce = e * g * t0;
  let bounceIdx = 0;
  while (bounceIdx < 12 && vBounce > 0.05) {
    const dur = (2 * vBounce) / g;
    if (elapsed <= dur) {
      const y = groundY + vBounce * elapsed - 0.5 * g * elapsed * elapsed;
      const vy = vBounce - g * elapsed;
      const win = opts.impactWindowSec ?? 0.14;
      const impact = elapsed < win ? Math.exp(-elapsed * 22) * Math.min(1, vBounce / (g * t0)) : 0;
      const sy = impact > 0 ? Math.max(0.76, 1.0 - 0.24 * impact) : Math.min(1.12, 1.0 + Math.abs(vy) * 0.012);
      const sx = 1 / Math.sqrt(sy);
      return { y: Math.max(groundY, y), vy, squashX: sx, squashY: sy, impactStrength: impact };
    }
    elapsed -= dur;
    vBounce *= e;
    bounceIdx += 1;
  }
  return { y: groundY, vy: 0, squashX: 1, squashY: 1, impactStrength: 0 };
}

/** Damped harmonic pendulum angle (radians) for hanging props, buoys, or ship anchors. */
export function solvePendulum(
  tSec: number,
  initialAngleRad: number,
  lengthMeters: number,
  damping = 0.25,
): number {
  const omega = Math.sqrt(9.81 / Math.max(0.1, lengthMeters));
  const t = Math.max(0, tSec);
  return initialAngleRad * Math.exp(-damping * t) * Math.cos(omega * t);
}

export type Vec3Tuple = [number, number, number];

/** Catenary / tension cable point generator (subsea cables, fiber spans, cranes). */
export function solveTensionCablePoints(
  a: Vec3Tuple,
  b: Vec3Tuple,
  sag: number,
  tSec = 0,
  swayAmp = 0.06,
  samples = 32,
): Vec3Tuple[] {
  const pts: Vec3Tuple[] = [];
  const count = Math.max(2, samples);
  for (let i = 0; i <= count; i++) {
    const u = i / count;
    const arch = 4 * u * (1 - u); // 0 at ends, 1 at midpoint
    const sway = Math.sin(tSec * 1.4 + u * Math.PI * 2.0) * swayAmp * arch;
    pts.push([
      a[0] + (b[0] - a[0]) * u,
      a[1] + (b[1] - a[1]) * u - sag * arch,
      a[2] + (b[2] - a[2]) * u + sway,
    ]);
  }
  return pts;
}

export interface AABB3 {
  min: Vec3Tuple;
  max: Vec3Tuple;
}

/** Broad-phase 3D AABB collision test. */
export function aabbOverlap(a: AABB3, b: AABB3): boolean {
  return (
    a.min[0] <= b.max[0] && a.max[0] >= b.min[0] &&
    a.min[1] <= b.max[1] && a.max[1] >= b.min[1] &&
    a.min[2] <= b.max[2] && a.max[2] >= b.min[2]
  );
}

/** Deterministic PRNG (Mulberry32) — never call `Math.random()` inside Remotion. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface VoxelInstance {
  x: number;
  y: number;
  z: number;
  height: number;
  layer: number; // 0 = base, 1 = mid, 2 = crest
}

/** Isometric cutaway voxel grid generator for terrain, cities, and data towers. */
export function buildVoxelGridLayout(
  gridX: number,
  gridZ: number,
  spacing: number,
  heightFn: (ix: number, iz: number) => number,
): VoxelInstance[] {
  const out: VoxelInstance[] = [];
  const halfX = (gridX - 1) * 0.5;
  const halfZ = (gridZ - 1) * 0.5;
  for (let ix = 0; ix < gridX; ix++) {
    for (let iz = 0; iz < gridZ; iz++) {
      const h = Math.max(0.05, heightFn(ix, iz));
      const layer = h > 1.6 ? 2 : h > 0.7 ? 1 : 0;
      out.push({
        x: (ix - halfX) * spacing,
        y: h * 0.5,
        z: (iz - halfZ) * spacing,
        height: h,
        layer,
      });
    }
  }
  return out;
}
