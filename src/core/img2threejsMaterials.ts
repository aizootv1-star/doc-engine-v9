/**
 * Reference-Derived PBR Material Presets sourced directly from
 * `img2threejs/docs/materials/material-reference.json` (Apache-2.0, 27 measured families).
 *
 * SwANGLE Safety Rule:
 * - Never apply `transmission: 1.0` on headless Chromium `--gl=swangle` (it turns into opaque grey fog!).
 * - Use `createGlassRefractionMaterial()` from `./byoxShaderKit` for optical silica glass in SwANGLE.
 * - For phones, hulls, metals, rubbers, rust, stone, and plastics, these presets give physically
 *   bounded metalness / roughness / clearcoat values matching `img2threejs` renderPriors.
 */

import * as THREE from "three";

export interface Img2ThreeJsPbrPreset {
  id: string;
  metalness: number;
  roughness: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  ior?: number;
  anisotropy?: number;
  sheen?: number;
  sheenRoughness?: number;
  envMapIntensity: number;
}

export const IMG2THREEJS_MATERIAL_PRIORS = {
  "metal.steel-polished": { id: "metal.steel-polished", metalness: 1.0, roughness: 0.12, envMapIntensity: 1.3 },
  "metal.steel-brushed": { id: "metal.steel-brushed", metalness: 1.0, roughness: 0.35, anisotropy: 0.85, envMapIntensity: 1.15 },
  "metal.aluminum": { id: "metal.aluminum", metalness: 1.0, roughness: 0.30, anisotropy: 0.2, envMapIntensity: 1.15 },
  "metal.copper": { id: "metal.copper", metalness: 1.0, roughness: 0.28, envMapIntensity: 1.2 },
  "metal.brass": { id: "metal.brass", metalness: 1.0, roughness: 0.30, envMapIntensity: 1.15 },
  "metal.gold": { id: "metal.gold", metalness: 1.0, roughness: 0.22, envMapIntensity: 1.25 },
  "coating.painted-metal": {
    id: "coating.painted-metal",
    metalness: 0.05,
    roughness: 0.45,
    clearcoat: 0.75,
    clearcoatRoughness: 0.12,
    ior: 1.5,
    envMapIntensity: 1.0,
  },
  "plastic.glossy": {
    id: "plastic.glossy",
    metalness: 0.0,
    roughness: 0.28,
    clearcoat: 0.2,
    clearcoatRoughness: 0.18,
    ior: 1.5,
    envMapIntensity: 0.9,
  },
  "plastic.matte": { id: "plastic.matte", metalness: 0.0, roughness: 0.68, ior: 1.5, envMapIntensity: 0.7 },
  "rubber.matte": { id: "rubber.matte", metalness: 0.0, roughness: 0.88, ior: 1.48, envMapIntensity: 0.45 },
  "stone.natural": { id: "stone.natural", metalness: 0.0, roughness: 0.78, envMapIntensity: 0.5 },
  "ceramic.glazed": {
    id: "ceramic.glazed",
    metalness: 0.0,
    roughness: 0.26,
    clearcoat: 0.7,
    clearcoatRoughness: 0.12,
    ior: 1.5,
    envMapIntensity: 1.0,
  },
  "wood.varnished": {
    id: "wood.varnished",
    metalness: 0.0,
    roughness: 0.42,
    clearcoat: 0.75,
    clearcoatRoughness: 0.16,
    ior: 1.5,
    envMapIntensity: 0.85,
  },
} as const satisfies Record<string, Img2ThreeJsPbrPreset>;

export type Img2ThreeJsMaterialId = keyof typeof IMG2THREEJS_MATERIAL_PRIORS;

/** Build a Three.js MeshPhysicalMaterial seeded with measured `img2threejs` PBR bounds. */
export function makeMeasuredMaterial(
  id: Img2ThreeJsMaterialId,
  color: THREE.ColorRepresentation,
  overrides: Partial<THREE.MeshPhysicalMaterialParameters> = {},
): THREE.MeshPhysicalMaterial {
  const p: Img2ThreeJsPbrPreset = IMG2THREEJS_MATERIAL_PRIORS[id];
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    metalness: p.metalness,
    roughness: p.roughness,
    ior: p.ior ?? 1.5,
    clearcoat: p.clearcoat ?? 0,
    clearcoatRoughness: Math.max(0.0525, p.clearcoatRoughness ?? 0.35),
    anisotropy: p.anisotropy ?? 0,
    sheen: p.sheen ?? 0,
    sheenRoughness: p.sheenRoughness ?? 0.5,
    envMapIntensity: p.envMapIntensity,
    ...overrides,
  });
  mat.userData.img2threejsMaterialId = p.id;
  return mat;
}
