import * as THREE from "three";

/**
 * Super-35 Horizontal Filmback & Skin Separable SSS Utilities
 * Adapted from `azakhary/humanoit` (MIT License: src/studio/optics.js & sss shading curves).
 */
const RAD2DEG = 180 / Math.PI;

export interface HumanoitOpticsSpec {
  fov?: number;
  focal?: number;
  near?: number;
  far?: number;
  ortho?: boolean;
}

export const SUPER35_LENS = {
  filmbackMm: 24.89,
  defaultFocalMm: 50,
  verticalFovForFocalMm: (focalMm: number, aspect: number): number => {
    const hFovDeg = 2 * RAD2DEG * Math.atan(24.89 / (2 * Math.max(8, focalMm)));
    if (!(aspect > 0)) return hFovDeg;
    return 2 * RAD2DEG * Math.atan(Math.tan((hFovDeg / 2) * (Math.PI / 180)) / aspect);
  },
  focalFromHorizontalFov: (hFovDeg: number): number =>
    24.89 / (2 * Math.tan((hFovDeg / 2) * (Math.PI / 180))),
};

/**
 * Convert a portrait/vertical aspect camera lens cleanly so 9:16 Shots
 * keep full telephoto compression without clipping side props.
 */
export function fitSuper35GateFov(
  focalMm: number,
  width: number,
  height: number,
  minFovDeg = 28,
  maxFovDeg = 62,
): number {
  const aspect = Math.max(0.35, width / Math.max(1, height));
  // For vertical 9:16 frames, preserve horizontal Super-35 framing cleanly
  const raw = SUPER35_LENS.verticalFovForFocalMm(focalMm, Math.max(0.68, aspect));
  return Math.max(minFovDeg, Math.min(maxFovDeg, raw));
}

export interface HumanoitMaterialStats {
  meshesUpgraded: number;
  skinnedMeshes: number;
  boneCount: number;
  hasMorphTargets: boolean;
}

/**
 * Upgrade loaded `.glb` character rigs (`Humanoit Export -> Animation rig` or MIT rigs)
 * with Separable-style warm Subsurface Scattering (`sheen: #ff7b6b`, pore micro-roughness,
 * specular balance, shadow casting) while preserving metalness on metallic accessories.
 */
export function applyHumanoitCharacterMaterials(
  root: THREE.Object3D,
  options: { applySkinSss?: boolean; skinTintHex?: string } = {},
): HumanoitMaterialStats {
  const { applySkinSss = true, skinTintHex = "#E4AC94" } = options;
  let meshesUpgraded = 0;
  let skinnedMeshes = 0;
  let boneCount = 0;
  let hasMorphTargets = false;

  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      boneCount += 1;
      return;
    }
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    meshesUpgraded += 1;

    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      skinnedMeshes += 1;
      const sm = mesh as THREE.SkinnedMesh;
      sm.normalizeSkinWeights();
    }
    if (mesh.morphTargetInfluences && mesh.morphTargetInfluences.length > 0) {
      hasMorphTargets = true;
    }

    if (!applySkinSss || !mesh.material || Array.isArray(mesh.material)) return;
    const srcMat = mesh.material as THREE.MeshStandardMaterial;
    const matName = (srcMat.name || mesh.name || "").toLowerCase();
    const isEye = /eye|iris|sclera|cornea|tear/.test(matName);
    const isMetal = (srcMat.metalness ?? 0) >= 0.35 || /metal|steel|iron|buckle|zipper|ring/.test(matName);
    const isCloth = /cloth|shirt|pant|hoodie|sweater|skirt|fabric|shoe|boot|hair/.test(matName);

    if (isEye) {
      mesh.material = new THREE.MeshPhysicalMaterial({
        color: srcMat.color ? srcMat.color.clone() : new THREE.Color("#F8FAFC"),
        map: srcMat.map || null,
        normalMap: srcMat.normalMap || null,
        roughness: 0.08,
        metalness: 0.0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        ior: 1.4,
      });
    } else if (!isMetal && !isCloth) {
      mesh.material = new THREE.MeshPhysicalMaterial({
        color: srcMat.color ? srcMat.color.clone() : new THREE.Color(skinTintHex),
        map: srcMat.map || null,
        normalMap: srcMat.normalMap || null,
        roughnessMap: srcMat.roughnessMap || null,
        roughness: 0.46,
        metalness: 0.02,
        sheen: 0.38,
        sheenRoughness: 0.52,
        sheenColor: new THREE.Color("#FF7B6B"),
        specularIntensity: 0.68,
        clearcoat: 0.08,
        clearcoatRoughness: 0.45,
      });
    }
  });

  return { meshesUpgraded, skinnedMeshes, boneCount, hasMorphTargets };
}
