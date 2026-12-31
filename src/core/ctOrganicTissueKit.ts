import * as THREE from "three";
import { createOpticalGlassMaterial } from "./img2threejsMaterials";

/**
 * Pure-Code Organic CT-Scan Tissue & Studio PMREM Kit (`src/core/ctOrganicTissueKit.ts`).
 *
 * Extracted from the verified 2026-12-30 `ct_heart_threejs_5s_proof.mp4` benchmark
 * (150 native 1080x1920 @ 30fps frames in 19.87s / 132ms/f on Colab Tesla T4, 0% Blender).
 * Colors UV-less hospital CT-scan GLBs (`codepawl-ct` TotalSegmentator v2.0.1 CC BY 4.0)
 * in smooth 3D object space — ZERO UV seams, ZERO rough leather bump noise.
 */

export type OrganTissuePreset = "heart_myocardium" | "artery" | "vein" | "brain_cortex" | "kidney_liver";

export interface TissuePalette {
  deep: string;
  mid: string;
  fat: string;
  vein: string;
  fatAmount: number;
  veinStrength: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  sheen: number;
  sheenColor: string;
  envMapIntensity: number;
}

export const TISSUE_PRESETS: Record<OrganTissuePreset, TissuePalette> = {
  heart_myocardium: {
    deep: "#580C12",
    mid: "#B42024",
    fat: "#D8AE70",
    vein: "#2D0818",
    fatAmount: 0.36,
    veinStrength: 0.56,
    roughness: 0.25,
    clearcoat: 0.92,
    clearcoatRoughness: 0.14,
    sheen: 0.48,
    sheenColor: "#FF7868",
    envMapIntensity: 1.55,
  },
  artery: {
    deep: "#7B1418",
    mid: "#D1302A",
    fat: "#D8AE70",
    vein: "#450A12",
    fatAmount: 0.10,
    veinStrength: 0.38,
    roughness: 0.26,
    clearcoat: 0.86,
    clearcoatRoughness: 0.16,
    sheen: 0.35,
    sheenColor: "#FF8872",
    envMapIntensity: 1.45,
  },
  vein: {
    deep: "#163274",
    mid: "#3362B6",
    fat: "#D8AE70",
    vein: "#0C1838",
    fatAmount: 0.05,
    veinStrength: 0.38,
    roughness: 0.28,
    clearcoat: 0.80,
    clearcoatRoughness: 0.18,
    sheen: 0.28,
    sheenColor: "#60A5FA",
    envMapIntensity: 1.35,
  },
  brain_cortex: {
    deep: "#7A5358",
    mid: "#D2A2A4",
    fat: "#E5CFB8",
    vein: "#5E1E2B",
    fatAmount: 0.14,
    veinStrength: 0.46,
    roughness: 0.30,
    clearcoat: 0.78,
    clearcoatRoughness: 0.20,
    sheen: 0.32,
    sheenColor: "#F5C2C7",
    envMapIntensity: 1.40,
  },
  kidney_liver: {
    deep: "#4E1718",
    mid: "#8F2A26",
    fat: "#CFA86E",
    vein: "#290A10",
    fatAmount: 0.18,
    veinStrength: 0.42,
    roughness: 0.24,
    clearcoat: 0.90,
    clearcoatRoughness: 0.15,
    sheen: 0.38,
    sheenColor: "#E06D5E",
    envMapIntensity: 1.50,
  },
};

export const S0690_HEART_ALIGNMENT = {
  aortaOffsetRawMetersYUp: [0.010, -0.320, 0.012] as readonly [number, number, number],
  hideFragmentaryNodes: [
    "iliac",
    "femoral",
    "subclavian",
    "carotid",
    "inferior_vena",
    "brachiocephalic_vein",
    "pulmonary",
  ] as readonly string[],
};

function hash3(x: number, y: number, z: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);
  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;
  const nxy0 = nx00 + (nx10 - nx00) * uy;
  const nxy1 = nx01 + (nx11 - nx01) * uy;
  return nxy0 + (nxy1 - nxy0) * uz;
}

export function fbm3Deterministic(x: number, y: number, z: number): number {
  let v = 0;
  let a = 0.5;
  let f = 1.0;
  for (let i = 0; i < 4; i++) {
    v += a * noise3(x * f, y * f, z * f);
    f *= 2.02;
    a *= 0.5;
  }
  return v;
}

/**
 * Paint smooth organic mottling + delicate branching capillaries + soft epicardial fat
 * directly onto CT-scan vertex colors (zero UV seams, zero harsh leather cracks).
 */
export function paintOrganicTissueColors(geo: THREE.BufferGeometry, preset: OrganTissuePreset): void {
  const pal = TISSUE_PRESETS[preset];
  geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const cDeep = new THREE.Color(pal.deep);
  const cMid = new THREE.Color(pal.mid);
  const cFat = new THREE.Color(pal.fat);
  const cVein = new THREE.Color(pal.vein);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const nx = nrm.getX(i);
    const ny = nrm.getY(i);
    const nz = nrm.getZ(i);

    const m = fbm3Deterministic(px * 46.0 + 3.1, py * 46.0 + 1.7, pz * 46.0 + 5.3);
    tmp.copy(cDeep).lerp(cMid, THREE.MathUtils.clamp((m - 0.25) / 0.52, 0, 1));

    const w = fbm3Deterministic(px * 38.0 + 9.2, py * 38.0 + 4.4, pz * 38.0 + 2.1);
    const ridge = Math.abs(fbm3Deterministic(px * 62.0 + w * 1.4, py * 62.0 + w * 1.1, pz * 62.0 + w * 1.3) - 0.5);
    tmp.lerp(cVein, THREE.MathUtils.clamp(1.0 - ridge / 0.022, 0, 1) * pal.veinStrength);

    if (pal.fatAmount > 0.01) {
      const fn = fbm3Deterministic(px * 52.0 - 4.0, py * 52.0 + 7.0, pz * 52.0 - 2.0);
      tmp.lerp(cFat, THREE.MathUtils.clamp((fn - 0.61) / 0.16, 0, 1) * pal.fatAmount);
    }

    const lb = 0.88 + 0.16 * THREE.MathUtils.clamp(ny * 0.5 + nz * 0.35 + nx * 0.15, -0.5, 1.0);
    colors[i * 3] = Math.min(1, tmp.r * lb);
    colors[i * 3 + 1] = Math.min(1, tmp.g * lb);
    colors[i * 3 + 2] = Math.min(1, tmp.b * lb);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

export function createWetTissueMaterial(preset: OrganTissuePreset): THREE.MeshPhysicalMaterial {
  const pal = TISSUE_PRESETS[preset];
  return new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: pal.roughness,
    metalness: 0.0,
    clearcoat: pal.clearcoat,
    clearcoatRoughness: pal.clearcoatRoughness,
    sheen: pal.sheen,
    sheenColor: new THREE.Color(pal.sheenColor),
    sheenRoughness: 0.52,
    envMapIntensity: pal.envMapIntensity,
  });
}

/**
 * Golden Core v10 organic wet tissue material with view-dependent red subsurface backlight (SSS).
 */
export function createOrganicTissueShaderMaterial(preset: OrganTissuePreset): THREE.MeshPhysicalMaterial {
  const mat = createWetTissueMaterial(preset);
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        vec3 sssBackDir = normalize(directionalLights[0].direction + normal * 0.38);
        float sssGlow = pow(clamp(dot(geometryViewDir, -sssBackDir), 0.0, 1.0), 3.0);
        reflectedLight.directDiffuse += directionalLights[0].color * vec3(0.88, 0.09, 0.05) * sssGlow * 0.55;
      #endif`,
    );
  };
  mat.customProgramCacheKey = () => `v10_sss_${preset}`;
  return mat;
}

/**
 * Backend-aware translucent glass ribcage material (routes through createOpticalGlassMaterial so BH-002 stays clean).
 */
export function createRibcageGlassCageMaterial(
  backend: "swangle" | "egl_gpu" | "webgpu" | "none" = "egl_gpu",
): THREE.Material {
  return createOpticalGlassMaterial(
    {
      color: "#E2F2FF",
      ior: 1.46,
      thickness: 0.35,
      roughness: 0.08,
      attenuationColor: "#8CC8F0",
      attenuationDistance: 1.8,
      opacity: 0.18,
      rimIntensity: 0.92,
    },
    backend,
  );
}

/**
 * Guard against opaque close-up raw CT pink-potato organ heroes (ribcage glass cage exempted).
 */
export function assertSafeCtMesh(
  meshName: string,
  material: { transparent?: boolean; transmission?: number },
  camDist: number,
  boundingRadius: number,
): void {
  const lower = String(meshName || "").toLowerCase();
  const isRawCt = lower.includes("s0690_") || lower.includes("codepawl");
  if (!isRawCt) return;
  const isGlassCage =
    lower.includes("ribcage") && (material.transparent === true || (material.transmission ?? 0) > 0.5);
  if (!isGlassCage && camDist < boundingRadius * 2.5) {
    throw new Error(
      `FATAL_CT_BLOB_HERO: Opaque raw CT mesh '${meshName}' closer than 2.5r (${camDist.toFixed(2)} < ${(boundingRadius * 2.5).toFixed(2)}).`,
    );
  }
}

/**
 * Smooth Evans-Fung biconcave Red Blood Cell LatheGeometry.
 */
export function makeEvansFungRbcGeo(outerR = 0.115, segments = 32): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= segments; i++) {
    const th = (i / segments) * Math.PI;
    const rr = Math.sin(th);
    const rr2 = rr * rr;
    const hs = 0.56 * (0.207 + 2.003 * rr2 - 1.123 * rr2 * rr2);
    pts.push(new THREE.Vector2(Math.max(0.002, rr * outerR), Math.cos(th) * hs * outerR));
  }
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build dark medical studio PMREM softbox card reflections — zero external HDR download.
 */
export function attachMedicalStudioPmrem(gl: THREE.WebGLRenderer, scene: THREE.Scene): () => void {
  const pmrem = new THREE.PMREMGenerator(gl);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color("#0C1E2E");

  const addCard = (pos: [number, number, number], size: [number, number], color: string, intensity: number) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(size[0], size[1]),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }),
    );
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  addCard([6.5, 2.5, 6.2], [2.2, 9.0], "#FFF5EB", 4.8);
  addCard([-7.2, 3.0, -4.5], [3.2, 8.2], "#8ED4FF", 4.5);
  addCard([0.5, -1.5, -7.8], [6.0, 4.5], "#FF6B58", 3.0);
  addCard([-5.5, -2.5, 6.0], [5.5, 5.5], "#FFD6CE", 1.55);
  addCard([0.0, 8.5, 1.5], [5.0, 3.8], "#F0F7FF", 2.8);

  const rt = pmrem.fromScene(envScene, 0.03);
  scene.environment = rt.texture;
  return () => {
    scene.environment = null;
    rt.dispose();
    pmrem.dispose();
    envScene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        (o as THREE.Mesh).geometry.dispose();
        ((o as THREE.Mesh).material as THREE.Material).dispose();
      }
    });
  };
}
