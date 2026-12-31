/**
 * `src/runtime/physics_camera_kit.js` — Deterministic Pre-Baked Physics & Fincher/Deakins Camera Kit (v10.3).
 *
 * - O(1) seek-safe `@dimforge/rapier3d-compat` pose baking (`Float32Array` buffer, random-access stills & 4-subframe MB!)
 * - Closed-form critically damped spring settle (zero `Math.random()`)
 * - Pre-baked 12-node deterministic Verlet cable/filament chains
 * - Fincher/Deakins focal ladder (`24/35/50/85/135mm`) + beat-synced whip/dolly impulses
 */
import * as THREE from "three";

export const FOCAL_LADDER = {
  wide_scale: { focalMm: 24, fStop: 5.6, sensorHeightMm: 24 },
  doc_tabletop: { focalMm: 35, fStop: 2.8, sensorHeightMm: 24 },
  fincher_neutral: { focalMm: 50, fStop: 2.0, sensorHeightMm: 24 },
  macro_drama: { focalMm: 85, fStop: 1.8, sensorHeightMm: 24 },
  tele_compress: { focalMm: 135, fStop: 1.6, sensorHeightMm: 24 },
};

export function verticalFovFromMm(focalMm = 50, sensorHeightMm = 24) {
  return THREE.MathUtils.radToDeg(2 * Math.atan(sensorHeightMm / (2 * Math.max(1, focalMm))));
}

/**
 * Analytical critically damped spring progress (0 -> 1 with physical mass settle, zero jitter).
 */
export function criticallyDampedSpring(tSec, omega = 10.0) {
  const t = Math.max(0, tSec);
  return 1.0 - Math.exp(-omega * t) * (1.0 + omega * t);
}

/**
 * Pre-bake `@dimforge/rapier3d-compat` bodies into a random-access Float32Array `[frame * numBodies * 7]`.
 * Accepts `rapierMod` directly so Colab Playwright/ESM loads cleanly without bundling requirements.
 */
export function bakeRapierSimulation(rapierMod, setupFn, totalFrames, fps = 30, subSteps = 2) {
  const world = new rapierMod.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1.0 / (fps * subSteps);
  const bodies = setupFn(world, rapierMod) || [];
  const n = bodies.length;
  const buffer = new Float32Array((totalFrames + 1) * n * 7);

  const writePose = (f) => {
    const base = f * n * 7;
    for (let i = 0; i < n; i += 1) {
      const tr = bodies[i].translation();
      const rot = bodies[i].rotation();
      const o = base + i * 7;
      buffer[o] = tr.x;
      buffer[o + 1] = tr.y;
      buffer[o + 2] = tr.z;
      buffer[o + 3] = rot.x;
      buffer[o + 4] = rot.y;
      buffer[o + 5] = rot.z;
      buffer[o + 6] = rot.w;
    }
  };

  writePose(0);
  for (let f = 1; f <= totalFrames; f += 1) {
    for (let s = 0; s < subSteps; s += 1) world.step();
    writePose(f);
  }
  if (typeof world.free === "function") world.free();

  const qA = new THREE.Quaternion();
  const qB = new THREE.Quaternion();
  return {
    numBodies: n,
    totalFrames,
    fps,
    samplePose(bodyIdx, tSec, outPos, outQuat) {
      const fFloat = Math.max(0, Math.min(totalFrames, tSec * fps));
      const f0 = Math.floor(fFloat);
      const f1 = Math.min(totalFrames, f0 + 1);
      const alpha = fFloat - f0;
      const o0 = (f0 * n + bodyIdx) * 7;
      const o1 = (f1 * n + bodyIdx) * 7;
      outPos.set(
        buffer[o0] + (buffer[o1] - buffer[o0]) * alpha,
        buffer[o0 + 1] + (buffer[o1 + 1] - buffer[o0 + 1]) * alpha,
        buffer[o0 + 2] + (buffer[o1 + 2] - buffer[o0 + 2]) * alpha,
      );
      qA.set(buffer[o0 + 3], buffer[o0 + 4], buffer[o0 + 5], buffer[o0 + 6]);
      qB.set(buffer[o1 + 3], buffer[o1 + 4], buffer[o1 + 5], buffer[o1 + 6]);
      outQuat.copy(qA).slerp(qB, alpha);
    },
  };
}

/**
 * Deterministic 12-node Verlet chain (hanging cables, nerves, ribbons) baked into Float32Array.
 */
export function bakeVerletChain(startPos, endPos, totalFrames, fps = 30, nodes = 12, windAmp = 0.04) {
  const segLen = new THREE.Vector3(...startPos).distanceTo(new THREE.Vector3(...endPos)) / Math.max(1, nodes - 1);
  const cur = [];
  const prev = [];
  for (let i = 0; i < nodes; i += 1) {
    const u = i / Math.max(1, nodes - 1);
    const p = [
      startPos[0] + (endPos[0] - startPos[0]) * u,
      startPos[1] + (endPos[1] - startPos[1]) * u,
      startPos[2] + (endPos[2] - startPos[2]) * u,
    ];
    cur.push([...p]);
    prev.push([...p]);
  }
  const framesBuf = new Float32Array((totalFrames + 1) * nodes * 3);
  const dt = 1.0 / fps;
  for (let f = 0; f <= totalFrames; f += 1) {
    const t = f * dt;
    const base = f * nodes * 3;
    for (let i = 0; i < nodes; i += 1) {
      framesBuf[base + i * 3] = cur[i][0];
      framesBuf[base + i * 3 + 1] = cur[i][1];
      framesBuf[base + i * 3 + 2] = cur[i][2];
    }
    if (f === totalFrames) break;
    for (let i = 1; i < nodes - 1; i += 1) {
      const vx = (cur[i][0] - prev[i][0]) * 0.96;
      const vy = (cur[i][1] - prev[i][1]) * 0.96;
      const vz = (cur[i][2] - prev[i][2]) * 0.96;
      prev[i] = [...cur[i]];
      cur[i][0] += vx + Math.sin(t * 2.1 + i * 0.5) * windAmp * dt;
      cur[i][1] += vy - 0.8 * dt * dt;
      cur[i][2] += vz + Math.cos(t * 1.7 + i * 0.4) * windAmp * dt;
    }
    for (let it = 0; it < 6; it += 1) {
      cur[0] = [...startPos];
      cur[nodes - 1] = [...endPos];
      for (let i = 0; i < nodes - 1; i += 1) {
        const dx = cur[i + 1][0] - cur[i][0];
        const dy = cur[i + 1][1] - cur[i][1];
        const dz = cur[i + 1][2] - cur[i][2];
        const d = Math.hypot(dx, dy, dz) || 1e-5;
        const diff = (d - segLen) / d;
        const w0 = i === 0 ? 0 : 0.5;
        const w1 = i + 1 === nodes - 1 ? 0 : 0.5;
        cur[i][0] += dx * diff * w0;
        cur[i][1] += dy * diff * w0;
        cur[i][2] += dz * diff * w0;
        cur[i + 1][0] -= dx * diff * w1;
        cur[i + 1][1] -= dy * diff * w1;
        cur[i + 1][2] -= dz * diff * w1;
      }
    }
  }
  return {
    nodes,
    totalFrames,
    sampleNode(fIdx, nodeIdx) {
      const f = Math.max(0, Math.min(totalFrames, Math.round(fIdx)));
      const o = (f * nodes + nodeIdx) * 3;
      return [framesBuf[o], framesBuf[o + 1], framesBuf[o + 2]];
    },
  };
}

/**
 * Beat-synced camera impulse (uses `CPJKU/beat_this` timestamps for snappy whip/zoom bursts).
 */
export function beatImpulseEnvelope(tSec, beatTimesSec = [], decayRate = 11.0) {
  let peak = 0.0;
  for (const bt of beatTimesSec) {
    if (tSec >= bt) {
      const dt = tSec - bt;
      if (dt < 0.8) peak = Math.max(peak, Math.exp(-dt * decayRate));
    }
  }
  return peak;
}
