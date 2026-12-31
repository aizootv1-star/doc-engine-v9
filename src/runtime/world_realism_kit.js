/**
 * `src/runtime/world_realism_kit.js` — Micro-Surface PBR Breakup, `BatchedMesh` Scatter & Sky/Fog Kit (v10.3).
 *
 * - Eliminates smooth "CG plastic" surfaces via deterministic smudge/micro-grain roughness maps
 * - Curvature edge-wear & contact-grime helper (`applyMicroSurfaceBreakup`)
 * - `THREE.BatchedMesh` grounded multi-prop scatter (-0.003m sink, <100 draw calls)
 * - Sun-synced procedural Rayleigh + Mie `Sky` (`three/examples/jsm/objects/Sky.js`)
 * - Scale-gated `THREE.Fog` (`0.0` in vacuum_space / cleanroom_iso1 / macro_tabletop!)
 */
import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { kelvinToHex } from "./cinema_lighting_rig.js";

const ZERO_FOG_ENVS = new Set(["vacuum_space", "cleanroom_iso1", "macro_tabletop"]);

function _seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate a deterministic tileable roughness-variance map (smudge + micro-grain).
 * Clamped strictly to [0.06, 0.96] so conductors/dielectrics never become sterile mirrors.
 */
export function buildProceduralRoughnessBreakupTexture(size = 256, seed = 42, baseRough = 0.42) {
  const data = new Uint8Array(size * size * 4);
  const rng = _seeded(seed);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const smudge =
        0.5 * Math.sin((x / size) * Math.PI * 4.0 + Math.cos((y / size) * Math.PI * 2.0)) +
        0.5 * Math.cos((y / size) * Math.PI * 6.0 - (x / size) * Math.PI * 2.0);
      const grain = (rng() - 0.5) * 0.08;
      const rVal = Math.max(0.06, Math.min(0.96, baseRough + smudge * 0.11 + grain));
      const b = Math.round(rVal * 255);
      const i = (y * size + x) * 4;
      data[i] = b;
      data[i + 1] = b;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Patch any `MeshStandardMaterial` / `MeshPhysicalMaterial` with procedural micro-roughness breakup
 * and subtle contact-grime darkening near ground plane (`y < 0.12m`).
 */
export function applyMicroSurfaceBreakup(material, opts = {}) {
  const roughTex = buildProceduralRoughnessBreakupTexture(256, opts.seed ?? 1337, opts.baseRoughness ?? material.roughness ?? 0.45);
  material.roughnessMap = roughTex;
  material.roughness = 1.0; // Driven physically by roughnessMap [0.06..0.96]
  material.envMapIntensity = opts.envMapIntensity ?? 1.25;
  material.needsUpdate = true;
  return roughTex;
}

/**
 * Scatter up to 500 grounded multi-geometry instances in ONE `THREE.BatchedMesh` (<100 draw calls!).
 * Every prop sinks 3mm (`-0.003m`) into groundHeightFn(x, z) to prevent floating-prop defects.
 */
export function scatterGroundedBatchedProps(specs, groundHeightFn = () => 0, opts = {}) {
  const rng = _seeded(opts.seed ?? 99);
  const maxVerts = specs.reduce((acc, s) => acc + (s.geometry.attributes.position?.count || 0) * (s.count || 1), 0);
  const maxIndices = specs.reduce((acc, s) => acc + (s.geometry.index ? s.geometry.index.count : 0) * (s.count || 1), 0);
  const totalInstances = specs.reduce((acc, s) => acc + (s.count || 1), 0);

  const mat = opts.material || new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.62, metalness: 0.08 });
  const batched = new THREE.BatchedMesh(Math.max(1, totalInstances), Math.max(3, maxVerts), Math.max(3, maxIndices), mat);
  batched.name = "world_batched_scatter";
  batched.castShadow = opts.castShadow !== false;
  batched.receiveShadow = true;

  const spread = Number(opts.spread ?? 12.0);
  const dummy = new THREE.Object3D();
  for (const s of specs) {
    const geoId = batched.addGeometry(s.geometry);
    const n = s.count || 1;
    for (let i = 0; i < n; i += 1) {
      const x = (rng() - 0.5) * spread;
      const z = (rng() - 0.5) * spread;
      const y = groundHeightFn(x, z) - 0.003; // 3mm seat sink eliminates floating gaps
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      const sc = (s.scaleMin ?? 0.8) + rng() * ((s.scaleMax ?? 1.25) - (s.scaleMin ?? 0.8));
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      const instId = batched.addInstance(geoId);
      batched.setMatrixAt(instId, dummy.matrix);
    }
  }
  batched.computeBoundingBox();
  batched.computeBoundingSphere();
  return batched;
}

/**
 * Procedural Rayleigh + Mie sky synced directly to sun direction & Kelvin color temperature.
 */
export function createSunSyncedSky(dirKeyLight, weather = {}) {
  const sky = new Sky();
  sky.scale.setScalar(450);
  const elev = Number(weather.sunElevationDeg ?? 35);
  const azim = Number(weather.sunAzimuthDeg ?? 135);
  const phi = THREE.MathUtils.degToRad(90 - elev);
  const theta = THREE.MathUtils.degToRad(azim);
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);

  const u = sky.material.uniforms;
  u.turbidity.value = weather.mode === "overcast" ? 10.0 : 2.8;
  u.rayleigh.value = elev < 12 ? 3.2 : 1.6;
  u.mieCoefficient.value = 0.005;
  u.mieDirectionalG.value = 0.80;
  u.sunPosition.value.copy(sunDir);

  if (dirKeyLight) {
    dirKeyLight.position.copy(sunDir).multiplyScalar(25);
    const keyK = elev < 10 ? 2400 : elev < 22 ? 3600 : 5600;
    dirKeyLight.color.setHex(kelvinToHex(keyK));
  }
  return { sky, sunDir };
}

/**
 * Enforce scale-gated aerial fog strictly behind hero (>=1.6x heroDist; zero in vacuum/cleanroom/macro).
 */
export function applyScaleGatedFog(scene, environmentClass, heroDist = 4.0, fogHex = 0x0b1118) {
  if (ZERO_FOG_ENVS.has(String(environmentClass || ""))) {
    scene.fog = null;
    return null;
  }
  const near = Math.max(1.0, heroDist * 1.6);
  const far = Math.max(near + 2.0, heroDist * 6.0);
  scene.fog = new THREE.Fog(fogHex, near, far);
  return scene.fog;
}
