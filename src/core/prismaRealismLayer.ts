/**
 * Universal Prisma-Render Realism Layer (`src/core/prismaRealismLayer.ts`, L061).
 *
 * Ports the active optical, microfacet BRDF & studio-finishing math from Apache-2.0
 * `vendor/prisma_render/` (`Mdx2025/prisma-render`) into EVERY real-time / SwANGLE /
 * Colab-T4 Three.js scene and 2D/2.5D/HyperFrames surface in `doc-engine-v9` —
 * with ZERO extra render passes, ZERO external network assets, and ZERO shader bloat:
 *
 *  1. `applyPrismaBrdfPatch(material)`:
 *       - Injects Toksvig/Kaplanyan post-normal-map specular AA (`cgSpecularRoughnessAA`)
 *         to eliminate shimmering/aliasing on brushed metal bevels & fine normal maps.
 *       - Injects Turquin (2019) GGX multiple-scattering energy compensation
 *         (`cgTurquinGgxEnergy`) fitted to Prisma's `LayerEnergy` conductor curve,
 *         using exact Three.js r187 `material.specularColorBlended` so rough gold,
 *         brass, aluminum, and steel stay luminous instead of turning charcoal-dark.
 *       - Guarded by WeakSet + stable `customProgramCacheKey` (compiles ONCE per variant).
 *  2. `upgradeSceneToPrismaPbr(root, opts)`:
 *       - One-pass mount/load traversal (WeakSet-deduped, 0 per-frame overhead) applying
 *         Law-4 dielectric albedo clamping `[0.04, 0.85]`, binary metalness (`0`/`1`),
 *         `applyPrismaBrdfPatch`, and optional cached procedural micro-maps on bare meshes.
 *  3. `PRISMA_SURFACE_TOKENS`:
 *       - Crisp, zero-haze 2D/2.5D/HyperFrames card tokens (beveled hairline rim +
 *         3-layer directional studio drop shadow + zero blur behind Devanagari text).
 */

import * as THREE from "three";
import { GLSL_COLOR_OPTICS } from "./cleanGlslLib";
import { getProceduralPbrMaps, type ProceduralPbrKind } from "./proceduralPbrKit";

const _patchedMaterials = new WeakSet<THREE.Material>();
const _upgradedObjects = new WeakSet<THREE.Object3D>();

/**
 * Only the minimal GLSL functions needed inside Three.js r187 `meshphysical` fragment shader,
 * sliced cleanly from `cleanGlslLib.ts` (single source of truth, zero duplicate math).
 */
function buildPrismaBrdfChunk(): string {
  // Reuse `cgTurquinGgxEnergy` & `cgSpecularRoughnessAA` directly from GLSL_COLOR_OPTICS
  const start = GLSL_COLOR_OPTICS.indexOf("vec3 cgTurquinGgxEnergy");
  const turquinEnd = GLSL_COLOR_OPTICS.indexOf("float cgF0FromIor");
  const specStart = GLSL_COLOR_OPTICS.indexOf("float cgSpecularRoughnessAA");
  const specEnd = GLSL_COLOR_OPTICS.indexOf("vec3 cgVignetteCos4");
  if (start >= 0 && turquinEnd > start && specStart >= 0 && specEnd > specStart) {
    return `${GLSL_COLOR_OPTICS.slice(start, turquinEnd)}\n${GLSL_COLOR_OPTICS.slice(specStart, specEnd)}`;
  }
  return /* glsl */ `
vec3 cgTurquinGgxEnergy(vec3 f0, float singleScatterE) {
  float e = clamp(singleScatterE, 0.05, 1.0);
  return 1.0 + f0 * ((1.0 - e) / e);
}
float cgSpecularRoughnessAA(vec3 normalW, float baseRoughness) {
  vec3 dndu = dFdx(normalW);
  vec3 dndv = dFdy(normalW);
  float variance = 0.25 * (dot(dndu, dndu) + dot(dndv, dndv));
  float kernelRoughness2 = min(2.0 * variance, 0.18);
  return sqrt(clamp(baseRoughness * baseRoughness + kernelRoughness2, 0.0025, 1.0));
}
`;
}

const PRISMA_BRDF_GLSL = buildPrismaBrdfChunk();

export interface PrismaBrdfPatchOptions {
  enableSpecularAa?: boolean;
  enableTurquinGgx?: boolean;
  maxConductorBoost?: number;
}

/**
 * Safely patches any `MeshStandardMaterial` or `MeshPhysicalMaterial` with Prisma's
 * Turquin (2019) GGX multiscattering energy compensation + Toksvig normal-map specular AA.
 * Idempotent & Three.js r187 verified (`lights_physical_fragment` + `lights_fragment_end`).
 */
export function applyPrismaBrdfPatch(
  material: THREE.Material | null | undefined,
  opts: PrismaBrdfPatchOptions = {},
): THREE.Material | null | undefined {
  if (!material || _patchedMaterials.has(material)) return material;
  const isStd =
    (material as THREE.MeshStandardMaterial).isMeshStandardMaterial === true ||
    (material as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial === true;
  if (!isStd || (material as THREE.MeshStandardMaterial).wireframe) return material;

  const phys = material as THREE.MeshPhysicalMaterial;
  // Leave real refractive transmission shaders unmodified on GPU path (already energy-conserving)
  if (typeof phys.transmission === "number" && phys.transmission > 0.1) return material;

  const enableAa = opts.enableSpecularAa ?? true;
  const enableTurquin = opts.enableTurquinGgx ?? true;
  const maxBoost = Math.max(1.0, Math.min(1.65, opts.maxConductorBoost ?? 1.55));
  if (!enableAa && !enableTurquin) return material;

  const prevCompile = material.onBeforeCompile;
  const prevCacheKey = material.customProgramCacheKey?.bind(material);
  const tagKey = `prisma-brdf-v1:${enableAa ? 1 : 0}:${enableTurquin ? 1 : 0}:${maxBoost.toFixed(2)}`;

  material.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey() : "";
    return base ? `${base}|${tagKey}` : tagKey;
  };

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    if (!shader.fragmentShader.includes("#include <lights_physical_fragment>")) return;

    if (!shader.fragmentShader.includes("cgTurquinGgxEnergy")) {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <common>",
        `#include <common>\n${PRISMA_BRDF_GLSL}\n`,
      );
    }

    if (enableAa && !shader.fragmentShader.includes("_prismaSpecAaApplied")) {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <lights_physical_fragment>",
        `#include <lights_physical_fragment>
        // L061 Prisma Specular AA: filter normal-map / bump-map high-frequency variance
        #if defined(USE_NORMALMAP) || defined(USE_BUMPMAP)
          const bool _prismaSpecAaApplied = true;
          material.roughness = cgSpecularRoughnessAA(normal, material.roughness);
        #else
          const bool _prismaSpecAaApplied = true;
        #endif
        `,
      );
    }

    if (
      enableTurquin &&
      shader.fragmentShader.includes("#include <lights_fragment_end>") &&
      !shader.fragmentShader.includes("_prismaTurquinApplied")
    ) {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
        // L061 Prisma Turquin (2019) GGX multiscattering energy compensation for conductors
        #ifdef RE_IndirectSpecular
        {
          const bool _prismaTurquinApplied = true;
          float _prNdotV = clamp(dot(geometryNormal, geometryViewDir), 0.02, 1.0);
          float _prR = clamp(material.roughness, 0.04, 1.0);
          float _prE = clamp(1.0 - _prR * _prR * (0.48 - 0.24 * _prNdotV), 0.28, 1.0);
          vec3 _prBoost = cgTurquinGgxEnergy(material.specularColorBlended, _prE);
          vec3 _prMult = mix(vec3(1.0), min(_prBoost, vec3(${maxBoost.toFixed(2)})), metalnessFactor);
          reflectedLight.directSpecular *= _prMult;
          reflectedLight.indirectSpecular *= _prMult;
        }
        #endif
        `,
      );
    }
  };

  material.userData = { ...(material.userData || {}), prismaBrdfPatched: true };
  material.needsUpdate = true;
  _patchedMaterials.add(material);
  return material;
}

export interface UpgradeSceneOptions extends PrismaBrdfPatchOptions {
  clampLaw4Albedo?: boolean;
  enforceBinaryMetalness?: boolean;
  autoAttachMicroMaps?: boolean;
  defaultMicroMapKind?: ProceduralPbrKind;
}

function upgradeOneMaterial(mat: THREE.Material, opts: UpgradeSceneOptions): void {
  if (_patchedMaterials.has(mat)) return;
  const std = mat as THREE.MeshStandardMaterial;
  const isStd = std.isMeshStandardMaterial === true || (mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial === true;
  if (!isStd || std.wireframe) return;

  const isConductor = std.metalness >= 0.5;
  if (opts.enforceBinaryMetalness !== false && std.metalness > 0.02 && std.metalness < 0.98) {
    // Snap near-boundary values to pure dielectric/conductor (keeps metallic paint/lacquer intact if explicitly clearcoated)
    const phys = mat as THREE.MeshPhysicalMaterial;
    const hasClearcoat = typeof phys.clearcoat === "number" && phys.clearcoat > 0.35;
    if (!hasClearcoat) {
      std.metalness = isConductor ? 1.0 : 0.0;
    }
  }

  if (opts.clampLaw4Albedo !== false && !isConductor && std.color && !std.map) {
    std.color.r = Math.max(0.04, Math.min(0.85, std.color.r));
    std.color.g = Math.max(0.04, Math.min(0.85, std.color.g));
    std.color.b = Math.max(0.04, Math.min(0.85, std.color.b));
  }

  // Optional zero-dependency micro-roughness/normal breakup on completely untextured opaque solid hero surfaces
  // (strictly skips textured maps, transparent glass, vertexColors, and strong emissives so HUD/neon/photos stay pristine!)
  if (
    opts.autoAttachMicroMaps &&
    !std.map &&
    !std.roughnessMap &&
    !std.normalMap &&
    !std.bumpMap &&
    !std.transparent &&
    !std.vertexColors &&
    (std.emissiveIntensity ?? 0) <= 0.25
  ) {
    const kind: ProceduralPbrKind = isConductor
      ? "brushed_metal"
      : (opts.defaultMicroMapKind ?? "concrete");
    const maps = getProceduralPbrMaps(kind, isConductor ? 31 : 73, 128, 2);
    std.roughnessMap = maps.roughnessMap;
    std.normalMap = maps.normalMap;
    std.normalScale = new THREE.Vector2(isConductor ? 0.14 : 0.18, isConductor ? 0.14 : 0.18);
  }

  // Slightly enrich studio IBL reflections on conductors without blowing out diffuse dielectrics
  if (isConductor && (std.envMapIntensity ?? 1.0) < 1.1) {
    std.envMapIntensity = 1.2;
  }

  applyPrismaBrdfPatch(mat, opts);
}

/**
 * Traverses any Three.js `Scene` or loaded `GLTF` `Group` ONCE (WeakSet-deduped)
 * and upgrades every compatible `MeshStandardMaterial` / `MeshPhysicalMaterial`
 * to Prisma-grade energy-conserving GGX + Specular AA + Law-4 bounds.
 */
export function upgradeSceneToPrismaPbr(root: THREE.Object3D | null | undefined, opts: UpgradeSceneOptions = {}): number {
  if (!root || _upgradedObjects.has(root)) return 0;
  let count = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    if (Array.isArray(mesh.material)) {
      for (const m of mesh.material) {
        if (!_patchedMaterials.has(m)) {
          upgradeOneMaterial(m, opts);
          count += 1;
        }
      }
    } else if (!_patchedMaterials.has(mesh.material)) {
      upgradeOneMaterial(mesh.material, opts);
      count += 1;
    }
  });
  // Only mark leaf GLTF Groups permanently upgraded; Scene root can gain child meshes on route change
  if (!(root as THREE.Scene).isScene) {
    _upgradedObjects.add(root);
  }
  return count;
}

/**
 * Crisp, zero-haze Prisma Surface Tokens for 2D / 2.5D / HyperFrames cohesion:
 * Beveled specular top-left hairline rim + 3-layer directional studio contact shadow.
 * Zero full-screen fog, zero backdrop blur over Devanagari subtitles!
 */
export const PRISMA_SURFACE_TOKENS = {
  toneCurve: "agx_punchy",
  glareStrength: 0.06,
  shadowContact: "0 1px 2px rgba(0,0,0,0.28), 0 8px 20px rgba(0,0,0,0.26), 0 22px 48px rgba(0,0,0,0.30)",
  rimBorderDark: "1px solid rgba(255,255,255,0.14)",
  rimHighlightInset: "inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -1px 0 rgba(0,0,0,0.24)",
  rimBorderLight: "1px solid rgba(20,17,14,0.14)",
  rimHighlightLight: "inset 0 1px 0 rgba(255,255,255,0.72), inset 0 -1px 0 rgba(20,17,14,0.08)",
  bevelRadiusPx: 14,
} as const;
