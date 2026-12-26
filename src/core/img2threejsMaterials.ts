/**
 * Reference-Derived PBR Material Presets & Law-4 Physical Clamping (`img2threejsMaterials.ts`).
 *
 * Sourced from `img2threejs/docs/materials/material-reference.json` (Apache-2.0, 27 measured families)
 * and extended for Universal 8-Law Realism:
 *  - Dielectric albedo strictly bounded `[0.04, 0.85]` (zero flat `#000`/`#FFF`).
 *  - Physical Fresnel `F0 = ((ior - 1) / (ior + 1))^2`.
 *  - Strict binary metalness (`0.0` or `1.0`) unless `allowOxidationBlend` is explicitly set.
 *  - Backend-aware `createOpticalGlassMaterial(opts, backend)`:
 *      * On `egl_gpu` / `webgpu`: real `transmission + ior + thickness + attenuationColor + attenuationDistance`.
 *      * On `swangle` CPU WebGL2: SwANGLE-safe Fresnel + Beer-Lambert + Cauchy shader (ZERO grey fog bug, L013/L035!).
 */

import * as THREE from "three";
import { createGlassRefractionMaterial } from "./byoxShaderKit";
import { applyPrismaBrdfPatch } from "./prismaRealismLayer";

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
  sheenColor?: string;
  thickness?: number;
  attenuationColor?: string;
  attenuationDistance?: number;
  envMapIntensity: number;
}

export const IMG2THREEJS_MATERIAL_PRIORS = {
  "metal.steel-polished": { id: "metal.steel-polished", metalness: 1.0, roughness: 0.12, envMapIntensity: 1.3 },
  "metal.steel-brushed": { id: "metal.steel-brushed", metalness: 1.0, roughness: 0.35, anisotropy: 0.85, envMapIntensity: 1.15 },
  "metal.aluminum": { id: "metal.aluminum", metalness: 1.0, roughness: 0.3, anisotropy: 0.25, envMapIntensity: 1.15 },
  "metal.copper": { id: "metal.copper", metalness: 1.0, roughness: 0.26, envMapIntensity: 1.2 },
  "metal.brass": { id: "metal.brass", metalness: 1.0, roughness: 0.29, envMapIntensity: 1.15 },
  "metal.gold": { id: "metal.gold", metalness: 1.0, roughness: 0.21, envMapIntensity: 1.25 },
  "carbon.weave": {
    id: "carbon.weave",
    metalness: 0.0,
    roughness: 0.32,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
    anisotropy: 0.72,
    ior: 1.54,
    envMapIntensity: 1.1,
  },
  "coating.painted-metal": {
    id: "coating.painted-metal",
    metalness: 0.0,
    roughness: 0.42,
    clearcoat: 0.82,
    clearcoatRoughness: 0.11,
    ior: 1.5,
    envMapIntensity: 1.05,
  },
  "plastic.glossy": {
    id: "plastic.glossy",
    metalness: 0.0,
    roughness: 0.28,
    clearcoat: 0.25,
    clearcoatRoughness: 0.16,
    ior: 1.5,
    envMapIntensity: 0.9,
  },
  "plastic.matte": { id: "plastic.matte", metalness: 0.0, roughness: 0.68, ior: 1.5, envMapIntensity: 0.7 },
  "rubber.matte": { id: "rubber.matte", metalness: 0.0, roughness: 0.88, ior: 1.48, envMapIntensity: 0.45 },
  "stone.natural": { id: "stone.natural", metalness: 0.0, roughness: 0.78, ior: 1.52, envMapIntensity: 0.55 },
  "asphalt.damp": {
    id: "asphalt.damp",
    metalness: 0.0,
    roughness: 0.56,
    clearcoat: 0.45,
    clearcoatRoughness: 0.18,
    sheen: 0.12,
    sheenRoughness: 0.72,
    ior: 1.5,
    envMapIntensity: 0.7,
  },
  "ceramic.glazed": {
    id: "ceramic.glazed",
    metalness: 0.0,
    roughness: 0.24,
    clearcoat: 0.78,
    clearcoatRoughness: 0.1,
    ior: 1.52,
    envMapIntensity: 1.0,
  },
  "wood.varnished": {
    id: "wood.varnished",
    metalness: 0.0,
    roughness: 0.42,
    clearcoat: 0.75,
    clearcoatRoughness: 0.15,
    ior: 1.5,
    envMapIntensity: 0.85,
  },
  "fabric.velvet": {
    id: "fabric.velvet",
    metalness: 0.0,
    roughness: 0.92,
    sheen: 0.88,
    sheenRoughness: 0.42,
    sheenColor: "#E2E8F0",
    ior: 1.45,
    envMapIntensity: 0.45,
  },
  "organic.sss-wax": {
    id: "organic.sss-wax",
    metalness: 0.0,
    roughness: 0.44,
    clearcoat: 0.22,
    clearcoatRoughness: 0.28,
    sheen: 0.28,
    sheenRoughness: 0.65,
    thickness: 0.65,
    attenuationColor: "#FFB37A",
    attenuationDistance: 0.9,
    ior: 1.44,
    envMapIntensity: 0.72,
  },
  "organic.sss-foliage": {
    id: "organic.sss-foliage",
    metalness: 0.0,
    roughness: 0.56,
    sheen: 0.35,
    sheenRoughness: 0.58,
    thickness: 0.22,
    attenuationColor: "#4ADE80",
    attenuationDistance: 0.45,
    ior: 1.42,
    envMapIntensity: 0.68,
  },
  "stone.sss-marble": {
    id: "stone.sss-marble",
    metalness: 0.0,
    roughness: 0.26,
    clearcoat: 0.48,
    clearcoatRoughness: 0.14,
    thickness: 0.8,
    attenuationColor: "#F5ECE0",
    attenuationDistance: 1.4,
    ior: 1.49,
    envMapIntensity: 0.85,
  },
} as const satisfies Record<string, Img2ThreeJsPbrPreset>;

export type Img2ThreeJsMaterialId = keyof typeof IMG2THREEJS_MATERIAL_PRIORS;

/** Physical dielectric Fresnel reflectance at normal incidence from IOR. */
export function f0FromIor(ior: number): number {
  const k = (ior - 1) / Math.max(0.001, ior + 1);
  return k * k;
}

/**
 * Clamp PBR color and metalness to Law 4 real-world bounds:
 *  - Dielectric albedo strictly in `[0.04, 0.85]`
 *  - Strict binary metalness (`0` or `1`) unless `allowOxidationBlend` is true.
 */
export function clampPhysicalPbr(
  color: THREE.ColorRepresentation,
  metalness: number,
  allowOxidationBlend = false,
): { color: THREE.Color; metalness: number } {
  const binMetal = allowOxidationBlend ? Math.max(0, Math.min(1, metalness)) : metalness >= 0.5 ? 1.0 : 0.0;
  const c = new THREE.Color(color);
  if (binMetal < 0.5) {
    // Clamp linear RGB channels for dielectrics inside [0.04, 0.85]
    c.r = Math.max(0.04, Math.min(0.85, c.r));
    c.g = Math.max(0.04, Math.min(0.85, c.g));
    c.b = Math.max(0.04, Math.min(0.85, c.b));
  }
  return { color: c, metalness: binMetal };
}

/** Build a Three.js MeshPhysicalMaterial seeded with measured `img2threejs` + Law-4 PBR bounds. */
export function makeMeasuredMaterial(
  id: Img2ThreeJsMaterialId,
  color: THREE.ColorRepresentation,
  overrides: Partial<THREE.MeshPhysicalMaterialParameters> = {},
): THREE.MeshPhysicalMaterial {
  const p: Img2ThreeJsPbrPreset = IMG2THREEJS_MATERIAL_PRIORS[id];
  const rawMetal = overrides.metalness ?? p.metalness;
  const clamped = clampPhysicalPbr(overrides.color ?? color, rawMetal, false);
  const { color: _c, metalness: _m, ...rest } = overrides;

  const mat = new THREE.MeshPhysicalMaterial({
    color: clamped.color,
    metalness: clamped.metalness,
    roughness: Math.max(0.04, Math.min(0.98, p.roughness)),
    ior: p.ior ?? 1.5,
    clearcoat: p.clearcoat ?? 0,
    clearcoatRoughness: Math.max(0.0525, p.clearcoatRoughness ?? 0.35),
    anisotropy: p.anisotropy ?? 0,
    sheen: p.sheen ?? 0,
    sheenRoughness: p.sheenRoughness ?? 0.5,
    sheenColor: p.sheenColor ? new THREE.Color(p.sheenColor) : undefined,
    thickness: p.thickness ?? 0,
    attenuationColor: p.attenuationColor ? new THREE.Color(p.attenuationColor) : undefined,
    attenuationDistance: p.attenuationDistance ?? Infinity,
    envMapIntensity: p.envMapIntensity,
    ...rest,
  });
  mat.userData.img2threejsMaterialId = p.id;
  applyPrismaBrdfPatch(mat);
  return mat;
}

export interface OpticalGlassOptions {
  color?: THREE.ColorRepresentation;
  ior?: number;
  thickness?: number;
  roughness?: number;
  attenuationColor?: THREE.ColorRepresentation;
  attenuationDistance?: number;
  opacity?: number;
  rimIntensity?: number;
}

/**
 * Backend-aware optical glass / water / diamond factory (`L013` + `L035` + Law 4):
 * - On `egl_gpu` / `webgpu`: real `MeshPhysicalMaterial` with `transmission + ior + thickness + Beer-Lambert`.
 * - On `swangle` CPU WebGL2: Fresnel + chromatic Snell rim shader (`createGlassRefractionMaterial`), zero grey fog!
 */
export function createOpticalGlassMaterial(
  opts: OpticalGlassOptions = {},
  backend: "swangle" | "egl_gpu" | "webgpu" | "none" = "swangle",
): THREE.Material {
  if (backend === "egl_gpu" || backend === "webgpu") {
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(opts.color ?? "#DCEFFF"),
      roughness: opts.roughness ?? 0.03,
      metalness: 0.0,
      transmission: 0.94,
      ior: opts.ior ?? 1.52,
      thickness: opts.thickness ?? 0.75,
      attenuationColor: new THREE.Color(opts.attenuationColor ?? "#89D6F5"),
      attenuationDistance: opts.attenuationDistance ?? 2.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.0525,
      envMapIntensity: 1.35,
    });
  }
  const cHex = `#${new THREE.Color(opts.color ?? "#8FE2FF").getHexString()}`;
  const attnHex = `#${new THREE.Color(opts.attenuationColor ?? opts.color ?? "#89D6F5").getHexString()}`;
  return createGlassRefractionMaterial({
    tint: cHex,
    opacity: opts.opacity ?? 0.2,
    rimIntensity: opts.rimIntensity ?? 0.88,
    ior: opts.ior ?? 1.52,
    thickness: opts.thickness ?? 0.75,
    attenuationColor: attnHex,
    attenuationDistance: opts.attenuationDistance ?? 2.2,
  });
}
