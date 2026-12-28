import { ThreeCanvas } from "@remotion/three";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { SplatBackdrop3D } from "../scenes/three/SplatBackdrop3D";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import { createBlenderEeveeComposerHandle } from "./blenderPostFx";
import { upgradeSceneToPrismaPbr } from "./prismaRealismLayer";
import {
  buildDeterministicDustSeeds,
  getOrBuildProceduralPmrem,
  getProceduralPbrMaps,
  resolveActiveRealismProfile,
  resolveLookProfile,
  type EnvironmentClassId,
  type LookProfileId,
  type ProceduralEnvMood,
  type ProceduralPbrMapSet,
  type RealismProfileId,
  type RenderingIntentId,
} from "./proceduralPbrKit";
import { verticalFovFromLensCombo, type CineLensComboId } from "./cineLensPresets";

export const DEFAULT_STUDIO_HDRI = "assets/textures/hdri/studio_small_09_1k.hdr";

export type WorldPresetId =
  | "gallery-daylight"
  | "stratosphere-noon"
  | "desert-monument"
  | "sunlit-concrete"
  | "sunset-ocean"
  | "noir-maquette";

export interface WorldPresetConfig {
  bgTop: string;
  bgBottom: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  sunColor: string;
  sunIntensity: number;
  sunPos: [number, number, number];
  rimColor: string;
  rimIntensity: number;
  rimPos: [number, number, number];
  floorColor: string;
  inkPrimary: string;
  inkSecondary: string;
  accent: string;
  isLight: boolean;
}

export const WORLD_3D_PRESETS: Record<WorldPresetId, WorldPresetConfig> = {
  "gallery-daylight": {
    bgTop: "#FBF9F5",
    bgBottom: "#EAE5DC",
    hemiSky: "#FFFFFF",
    hemiGround: "#D6CFC2",
    hemiIntensity: 1.05,
    sunColor: "#FFF6E8",
    sunIntensity: 2.1,
    sunPos: [9, 14, 10],
    rimColor: "#DBEAFE",
    rimIntensity: 0.75,
    rimPos: [-10, 6, -8],
    floorColor: "#ECE7DE",
    inkPrimary: "#14161C",
    inkSecondary: "#5A5E6B",
    accent: "#C8321A",
    isLight: true,
  },
  "stratosphere-noon": {
    bgTop: "#1E4E8C",
    bgBottom: "#DCEAF7",
    hemiSky: "#DBEAFE",
    hemiGround: "#94A3B8",
    hemiIntensity: 1.0,
    sunColor: "#FFFBEB",
    sunIntensity: 2.3,
    sunPos: [12, 18, 11],
    rimColor: "#93C5FD",
    rimIntensity: 0.85,
    rimPos: [-12, 8, -10],
    floorColor: "#E2E8F0",
    inkPrimary: "#0F172A",
    inkSecondary: "#334155",
    accent: "#2563EB",
    isLight: true,
  },
  "desert-monument": {
    bgTop: "#DFC9A6",
    bgBottom: "#F5EDE0",
    hemiSky: "#FFF3DB",
    hemiGround: "#B89972",
    hemiIntensity: 0.95,
    sunColor: "#FFDF9E",
    sunIntensity: 2.45,
    sunPos: [14, 11, 8],
    rimColor: "#FDE68A",
    rimIntensity: 0.65,
    rimPos: [-10, 5, -9],
    floorColor: "#DECBB1",
    inkPrimary: "#1C1917",
    inkSecondary: "#57534E",
    accent: "#C2410C",
    isLight: true,
  },
  "sunlit-concrete": {
    bgTop: "#F2EFE9",
    bgBottom: "#DDD7CC",
    hemiSky: "#FAFAF9",
    hemiGround: "#A8A29E",
    hemiIntensity: 0.9,
    sunColor: "#FFF2D6",
    sunIntensity: 2.35,
    sunPos: [11, 13, 7],
    rimColor: "#E2E8F0",
    rimIntensity: 0.65,
    rimPos: [-9, 7, -7],
    floorColor: "#E3DED4",
    inkPrimary: "#18181B",
    inkSecondary: "#52525B",
    accent: "#C8321A",
    isLight: true,
  },
  "sunset-ocean": {
    bgTop: "#12212E",
    bgBottom: "#091921",
    hemiSky: "#93C5FD",
    hemiGround: "#071224",
    hemiIntensity: 1.05,
    sunColor: "#FFF2D5",
    sunIntensity: 2.4,
    sunPos: [6, 10, 8],
    rimColor: "#38BDF8",
    rimIntensity: 1.1,
    rimPos: [-9, 7, -8],
    floorColor: "#071224",
    inkPrimary: "#FAF8F5",
    inkSecondary: "#CBD5E1",
    accent: "#F59E0B",
    isLight: false,
  },
  "noir-maquette": {
    bgTop: "#090E16",
    bgBottom: "#141A26",
    hemiSky: "#94A3B8",
    hemiGround: "#090B10",
    hemiIntensity: 0.72,
    sunColor: "#D1E5F3",
    sunIntensity: 2.2,
    sunPos: [6, 11, 6],
    rimColor: "#88DCFF",
    rimIntensity: 1.85,
    rimPos: [-7, 4, -7],
    floorColor: "#111622",
    inkPrimary: "#F8FAFC",
    inkSecondary: "#CBD5E1",
    accent: "#EF4444",
    isLight: false,
  },
};

export type LookStyle3dId =
  | "lit"
  | "clay"
  | "paper"
  | "blueprint"
  | "toon"
  | "voxel"
  | "thermal"
  | "synth"
  | "chrome"
  | "neon";

export function getThreeLookMaterialProps(
  lookStyle: LookStyle3dId | undefined,
  baseHex: string,
  accentHex: string,
): { color: string; roughness: number; metalness: number; wireframe?: boolean; emissive?: string; emissiveIntensity?: number } {
  switch (lookStyle) {
    case "clay":
      return { color: "#EAE2D3", roughness: 0.9, metalness: 0.0 };
    case "paper":
      return { color: "#F6F1E7", roughness: 0.95, metalness: 0.0 };
    case "blueprint":
      return { color: "#0B2A66", roughness: 0.55, metalness: 0.1, emissive: "#3D64B8", emissiveIntensity: 0.25 };
    case "thermal":
      return { color: "#FF3438", roughness: 0.35, metalness: 0.1, emissive: "#FFAD18", emissiveIntensity: 0.45 };
    case "synth":
      return { color: "#2A1458", roughness: 0.3, metalness: 0.45, emissive: "#36EFFF", emissiveIntensity: 0.38 };
    case "chrome":
      return { color: "#F2F0FF", roughness: 0.08, metalness: 0.98 };
    case "neon":
      return { color: "#0F172A", roughness: 0.22, metalness: 0.5, emissive: accentHex, emissiveIntensity: 0.65 };
    case "toon":
      return { color: accentHex, roughness: 0.68, metalness: 0.06 };
    default:
      return { color: baseHex, roughness: 0.18, metalness: 0.88 };
  }
}

export const StylizedNatureBackdrop: React.FC<{ golden?: boolean }> = ({ golden = false }) => {
  const leafCol = golden ? "#D97706" : "#2D6A4F";
  const trunkCol = "#5C4033";
  return (
    <group position={[0, -1.25, -4.5]}>
      {[-3.4, 3.6].map((x, idx) => (
        <group key={idx} position={[x, 0, idx === 0 ? -0.5 : -1.2]}>
          <mesh position={[0, 1.0, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.24, 2.0, 12]} />
            <meshStandardMaterial color={trunkCol} roughness={0.92} />
          </mesh>
          <mesh position={[0, 2.2, 0]} castShadow>
            <icosahedronGeometry args={[0.92, 1]} />
            <meshStandardMaterial color={leafCol} roughness={0.85} />
          </mesh>
          <mesh position={[0.45, 1.85, 0.2]} castShadow>
            <icosahedronGeometry args={[0.58, 1]} />
            <meshStandardMaterial color={golden ? "#F59E0B" : "#40916C"} roughness={0.85} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

function hash2D(x: number, y: number, seed: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

const _texCache = new Map<string, THREE.CanvasTexture>();

/**
 * SwANGLE-safe procedural 256x256 canvas texture (`paper`, `concrete`, `brushed`, `ocean_grid`).
 * Cached at module scope so Cloud WebGL shards zero-allocate across frames.
 */
export function getProceduralCanvasTexture(
  kind: "paper" | "concrete" | "brushed" | "ocean_grid" = "paper",
  seed = 101,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const key = `${kind}:${seed}`;
  const hit = _texCache.get(key);
  if (hit) return hit;

  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  if (kind === "ocean_grid") {
    ctx.fillStyle = "#0F3448";
    ctx.fillRect(0, 0, size, size);
    // Bathymetry strata & landmass contours
    ctx.fillStyle = "#C9A86A";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(148, 0);
    ctx.quadraticCurveTo(132, 92, 86, 118);
    ctx.quadraticCurveTo(42, 134, 0, 102);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#B69358";
    ctx.beginPath();
    ctx.moveTo(142, 256);
    ctx.lineTo(256, 256);
    ctx.lineTo(256, 118);
    ctx.quadraticCurveTo(170, 135, 132, 168);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "rgba(113, 233, 237, 0.18)";
    ctx.lineWidth = 1;
    for (let g = 0; g <= size; g += 32) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, g);
      ctx.lineTo(size, g);
      ctx.stroke();
    }
  } else {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const n = hash2D(x * 0.25, y * 0.25, seed);
        const streak = kind === "brushed" ? hash2D(x * 0.04, y * 0.9, seed + 5) : n;
        const base = kind === "concrete" ? 172 : kind === "brushed" ? 192 : 218;
        const v = Math.max(0, Math.min(255, Math.round(base + (streak - 0.5) * 34)));
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(kind === "ocean_grid" ? 1 : 3, kind === "ocean_grid" ? 1 : 3);
  _texCache.set(key, tex);
  return tex;
}

export interface PhysicalWorld3DProps {
  preset?: WorldPresetId;
  cameraPos?: [number, number, number];
  fov?: number;
  lensCombo?: CineLensComboId | string;
  widthPx?: number;
  heightPx?: number;
  showFloor?: boolean;
  cyclorama?: boolean;
  hdriPath?: string;
  splatPath?: string;
  realismProfile?: RealismProfileId | string;
  lookProfile?: LookProfileId | string;
  environmentClass?: EnvironmentClassId | string;
  renderingIntent?: RenderingIntentId | string;
  lookOverrideReason?: string;
  toneMapping?: "agx" | "agx_punchy" | "aces_filmic" | "neutral";
  enablePostFx?: boolean;
  enableN8ao?: boolean;
  enableDof?: boolean;
  enableDustParticles?: boolean;
  enableFog?: boolean;
  syncCamera?: boolean;
  children: React.ReactNode;
}

/**
 * Beveled RoundedBoxGeometry mesh helper so procedural 3D props catch real specular edge highlights
 * instead of razor-sharp CGI 90-degree corners.
 */
export const RoundedBevelBox: React.FC<{
  args: [number, number, number];
  radius?: number;
  smoothness?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  castShadow?: boolean;
  receiveShadow?: boolean;
  children: React.ReactNode;
}> = ({ args, radius, smoothness = 3, position, rotation, castShadow = true, receiveShadow = true, children }) => {
  const [w, h, d] = args;
  const safeRadius = radius ?? Math.min(w, h, d) * 0.08;
  const geo = useMemo(
    () => new RoundedBoxGeometry(w, h, d, smoothness, Math.max(0.005, safeRadius)),
    [w, h, d, smoothness, safeRadius],
  );
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo} position={position} rotation={rotation} castShadow={castShadow} receiveShadow={receiveShadow}>
      {children}
    </mesh>
  );
};

/**
 * Glowing EM / Signal / Trajectory Wave Ribbon (`realistic-3d-explainers` lesson):
 * Enforces `depthWrite: true` so `DepthOfFieldEffect` never blurs or erases glowing waves
 * as far-plane background pixels.
 */
export const WaveRibbon3D: React.FC<{
  from: [number, number, number];
  to: [number, number, number];
  amplitude?: number;
  frequency?: number;
  phase?: number;
  radius?: number;
  color?: string;
  opacity?: number;
}> = ({ from, to, amplitude = 0.22, frequency = 3.0, phase = 0, radius = 0.024, color = "#38BDF8", opacity = 0.92 }) => {
  const geo = useMemo(() => {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const pts: THREE.Vector3[] = [];
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const p = new THREE.Vector3().lerpVectors(start, end, u);
      const env = Math.sin(u * Math.PI);
      p.y += Math.sin(u * Math.PI * 2 * frequency - phase) * amplitude * env;
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    return new THREE.TubeGeometry(curve, 48, radius, 8, false);
  }, [from[0], from[1], from[2], to[0], to[1], to[2], amplitude, frequency, phase, radius]);

  useEffect(() => () => geo.dispose(), [geo]);

  return (
    <mesh geometry={geo}>
      <meshBasicMaterial color={color} transparent={opacity < 1} opacity={opacity} depthWrite />
    </mesh>
  );
};

/**
 * Imperative Blender 4.x EEVEE-Next post-processing bridge (`n8ao` AO + Bloom + optional DoF + AgX).
 * Registers a priority-1 subscriber on R3F's internal loop (passed via `onCreated`) so each frame
 * executes `composer.render()` EXACTLY ONCE — zero double-render and zero animation math inside
 * the render callback (all transforms stay strictly driven by Remotion `useCurrentFrame()`).
 */
interface R3fSubscribeLike {
  subscribe?: unknown;
}

const BlenderPostFxBridge: React.FC<{
  gl: THREE.WebGLRenderer | null;
  scene: THREE.Scene | null;
  camera: THREE.Camera | null;
  rawState?: unknown;
  internal?: R3fSubscribeLike;
  width: number;
  height: number;
  realismProfile?: RealismProfileId | string;
  lookProfile?: LookProfileId | string;
  toneMapping?: "agx" | "agx_punchy" | "aces_filmic" | "neutral";
  enableN8ao?: boolean;
  enableDof?: boolean;
  frameSeed: number;
}> = ({
  gl,
  scene,
  camera,
  rawState,
  internal,
  width,
  height,
  realismProfile,
  lookProfile,
  toneMapping,
  enableN8ao,
  enableDof,
  frameSeed,
}) => {
  const handle = useMemo(() => {
    if (!gl || !scene || !camera) return null;
    return createBlenderEeveeComposerHandle(gl, scene, camera, {
      width: Math.max(1, width),
      height: Math.max(1, height),
      realismProfile,
      lookProfile,
      toneMapping,
      enableN8ao,
      enableDof,
      frameSeed,
    });
  }, [gl, scene, camera, width, height, realismProfile, lookProfile, toneMapping, enableN8ao, enableDof]);

  useEffect(() => {
    handle?.setFrameSeed(frameSeed);
  }, [handle, frameSeed]);

  useEffect(() => {
    return () => {
      handle?.dispose();
      if (gl) gl.toneMapping = THREE.AgXToneMapping;
    };
  }, [handle, gl]);

  useEffect(() => {
    if (!handle) return;
    if (typeof internal?.subscribe === "function") {
      // Match exact R3F v9 contract: subscribe(refObj, priority=1, storeLike)
      // Priority 1 tells R3F to skip its default gl.render() -> exactly 1 composer.render() per frame
      const refObj = { current: () => handle.composer.render() };
      const storeLike = Object.assign(() => rawState, { getState: () => rawState });
      const subFn = internal.subscribe as (
        ref: { current: () => void },
        priority: number,
        store: typeof storeLike,
      ) => () => void;
      return subFn(refObj, 1, storeLike);
    }
    handle.composer.render();
    return undefined;
  }, [handle, internal, rawState]);

  return null;
};

let _rectAreaInitDone = false;

const _hdriCache = new Map<string, THREE.Texture>();

/** Deterministic curl-drift instanced atmospheric micro-dust particles (Law 3 + Law 5). */
const AtmosphericDustField: React.FC<{ count: number; color?: string }> = ({ count, color = "#DCEBFF" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const tSec = frame / Math.max(1, fps);
  const meshRef = useRef<THREE.InstancedMesh | null>(null);
  const seeds = useMemo(() => buildDeterministicDustSeeds(count, [10, 5.5, 8], 409), [count]);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    const inst = meshRef.current;
    if (!inst) return;
    for (let i = 0; i < seeds.length; i += 1) {
      const s = seeds[i];
      const dx = Math.sin(tSec * s.speed + s.phase) * 0.24;
      const dy = ((tSec * s.speed * 0.14 + s.phase) % 1.0) * 0.35 - 0.175;
      const dz = Math.cos(tSec * s.speed * 0.8 + s.phase * 1.7) * 0.18;
      dummy.position.set(s.pos[0] + dx, s.pos[1] + dy, s.pos[2] + dz);
      dummy.scale.setScalar(s.scale);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  }, [seeds, tSec, dummy]);

  if (count <= 0) return null;
  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]} frustumCulled={false}>
      <icosahedronGeometry args={[1, 0]} />
      <meshBasicMaterial color={color} transparent opacity={0.28} depthWrite={false} />
    </instancedMesh>
  );
};

function presetToEnvMood(preset: WorldPresetId): ProceduralEnvMood {
  if (preset === "noir-maquette") return "studio_dark";
  if (preset === "sunset-ocean" || preset === "desert-monument") return "sky_golden";
  if (preset === "stratosphere-noon") return "overcast_cool";
  return "studio_daylight";
}

/**
 * Curved 3D Infinity Studio Cyclorama Backdrop (`floor -> cove curve -> vertical back wall`)
 * with concrete roughness map and shadow catching so subjects never float in empty void.
 */
const StudioCyclorama: React.FC<{ floorColor: string; floorMaps: ProceduralPbrMapSet }> = ({
  floorColor,
  floorMaps,
}) => {
  const cycGeo = useMemo(() => {
    const shape = new THREE.Shape();
    // Side profile (x -> z depth, y -> height) extruded along studio width
    shape.moveTo(-14, 0);
    shape.lineTo(2.5, 0);
    shape.quadraticCurveTo(6.5, 0, 6.5, 4.0);
    shape.lineTo(6.5, 14.0);
    shape.lineTo(6.8, 14.0);
    shape.lineTo(6.8, 4.0);
    shape.quadraticCurveTo(6.8, -0.3, 2.5, -0.3);
    shape.lineTo(-14, -0.3);
    shape.closePath();

    const g = new THREE.ExtrudeGeometry(shape, { depth: 32, bevelEnabled: false, curveSegments: 28 });
    g.rotateY(Math.PI / 2);
    g.translate(-16, -0.02, 0);
    g.computeVertexNormals();
    return g;
  }, []);

  useEffect(() => () => cycGeo.dispose(), [cycGeo]);

  return (
    <mesh geometry={cycGeo} receiveShadow>
      <meshPhysicalMaterial
        color={floorColor}
        map={floorMaps.albedoMap}
        roughnessMap={floorMaps.roughnessMap}
        normalMap={floorMaps.normalMap}
        bumpMap={floorMaps.bumpMap}
        bumpScale={0.012}
        roughness={0.84}
        metalness={0.0}
      />
    </mesh>
  );
};

/** WeakSet-deduped bridge applying Prisma Turquin GGX + Specular AA + Law-4 clamping + safe micro-maps on mount & async mesh checkpoints. */
const PrismaAutoPbrBridge: React.FC<{ scene: THREE.Scene; frame: number }> = ({ scene, frame }) => {
  const checkpoint = frame <= 2 || frame === 10 || frame === 30 || frame % 60 === 0 ? frame : -1;
  useEffect(() => {
    upgradeSceneToPrismaPbr(scene, {
      clampLaw4Albedo: true,
      enforceBinaryMetalness: true,
      enableSpecularAa: true,
      enableTurquinGgx: true,
      autoAttachMicroMaps: true,
      defaultMicroMapKind: "concrete",
    });
  }, [scene, checkpoint]);
  return null;
};

/**
 * Blender 4.x EEVEE-Next Three.js physical stage (`$0` API credit cost):
 * Enforces THREE.AgXToneMapping, SRGBColorSpace, PCFShadowMap, 3-point physical lighting,
 * optional CC0 studio `.hdr` environment reflections via HDRLoader + PMREMGenerator,
 * and an optional 3D Infinity Studio Cyclorama Backdrop.
 */
export const PhysicalWorld3D: React.FC<PhysicalWorld3DProps> = ({
  preset = "gallery-daylight",
  cameraPos = [0, 3.2, 7.5],
  fov = 38,
  lensCombo,
  widthPx,
  heightPx,
  showFloor = true,
  cyclorama = false,
  hdriPath,
  splatPath,
  realismProfile,
  lookProfile,
  environmentClass,
  renderingIntent,
  toneMapping = "agx_punchy",
  enablePostFx,
  enableN8ao,
  enableDof,
  enableDustParticles,
  enableFog,
  syncCamera = false,
  children,
}) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const prof = resolveActiveRealismProfile(realismProfile);
  const lookProf = lookProfile ? resolveLookProfile(lookProfile) : null;
  const effIntent = renderingIntent ?? lookProf?.renderingIntent ?? "photoreal_pbr";
  const effEnvClass = environmentClass ?? lookProf?.environmentClass ?? "macro_tabletop";
  const usePostFx = (enablePostFx ?? prof.enablePostFx) && effIntent !== "flat_graphic_2d" && effIntent !== "archival_footage";
  const useN8ao = enableN8ao ?? prof.enableN8ao;
  const useDof = enableDof ?? prof.enableDof;
  const allowDust = enableDustParticles ?? (lookProf ? lookProf.dustMode !== "none" : effEnvClass === "exterior_vista" || effEnvClass === "underwater_subsea" || effEnvClass === "furnace_combat");
  const allowFog = enableFog ?? (lookProf ? lookProf.fogMode !== "none" && lookProf.fogDensity > 0 : prof.fogDensity > 0 && effEnvClass !== "vacuum_space" && effEnvClass !== "cleanroom_iso1" && effEnvClass !== "macro_tabletop");
  const heroDist = Math.max(2.5, Math.hypot(cameraPos[0], cameraPos[1], cameraPos[2]));
  const cfg = WORLD_3D_PRESETS[preset] || WORLD_3D_PRESETS["gallery-daylight"];
  const effHemi = lookProf ? lookProf.hemiIntensity : cfg.hemiIntensity;
  const effToneMapping = toneMapping ?? lookProf?.toneMapping ?? "agx_punchy";
  const w = widthPx ?? width;
  const h = heightPx ?? height;
  const resolvedFov = lensCombo ? verticalFovFromLensCombo(lensCombo, fov) : fov;
  const shadowSize = prof.shadowMapSize >= 4096 ? 4096 : 2048;
  const handleRef = useRef<number | null>(null);
  const [stageCtx, setStageCtx] = useState<{
    gl: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.Camera;
    rawState?: unknown;
    internal?: R3fSubscribeLike;
  } | null>(null);

  useEffect(() => {
    if (!hdriPath || _hdriCache.has(hdriPath)) return;
    const handle = delayRender(`HDRI preload: ${hdriPath}`, { timeoutInMilliseconds: 120000 });
    handleRef.current = handle;
    return () => {
      if (handleRef.current !== null) {
        continueRender(handleRef.current);
        handleRef.current = null;
      }
    };
  }, [hdriPath]);

  const handleCreated = useCallback(
    (state: { gl: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.Camera; internal?: R3fSubscribeLike }) => {
      if (!_rectAreaInitDone) {
        try {
          RectAreaLightUniformsLib.init();
          _rectAreaInitDone = true;
        } catch {
          // ignore on unsupported mock contexts
        }
      }
      setStageCtx({ gl: state.gl, scene: state.scene, camera: state.camera, rawState: state, internal: state.internal });
      // Law 1: Base renderer uses NoToneMapping when EffectComposer owns output; AgX/ACES/Neutral otherwise
      state.gl.toneMapping = usePostFx
        ? THREE.NoToneMapping
        : toneMapping === "aces_filmic"
          ? THREE.ACESFilmicToneMapping
          : toneMapping === "neutral"
            ? THREE.NeutralToneMapping
            : THREE.AgXToneMapping;
      state.gl.toneMappingExposure = 1.05;
      state.gl.outputColorSpace = THREE.SRGBColorSpace;
      state.gl.shadowMap.enabled = true;
      // Three.js r187 native soft PCF kernel (zero deprecated shadow-map warnings!)
      state.gl.shadowMap.type = THREE.PCFShadowMap;
      state.gl.localClippingEnabled = true;

      if (lookProf) {
        state.scene.environmentIntensity = cfg.isLight ? lookProf.bgEnvScale : lookProf.bgEnvScale;
      }
      // Always guarantee Law 2 IBL via cached procedural studio/sky PMREM when no external HDRI is given!
      if (!hdriPath) {
        const procEnv = getOrBuildProceduralPmrem(state.gl, presetToEnvMood(preset));
        if (procEnv) state.scene.environment = procEnv;
        return;
      }
      const cached = _hdriCache.get(hdriPath);
      if (cached) {
        state.scene.environment = cached;
        return;
      }
      const loader = new HDRLoader();
      loader.load(
        staticFile(hdriPath),
        (hdrTex) => {
          try {
            const pmrem = new THREE.PMREMGenerator(state.gl);
            pmrem.compileEquirectangularShader();
            const envRT = pmrem.fromEquirectangular(hdrTex);
            _hdriCache.set(hdriPath, envRT.texture);
            state.scene.environment = envRT.texture;
            hdrTex.dispose();
            pmrem.dispose();
          } catch {
            const procEnv = getOrBuildProceduralPmrem(state.gl, presetToEnvMood(preset));
            if (procEnv) state.scene.environment = procEnv;
          } finally {
            if (handleRef.current !== null) {
              continueRender(handleRef.current);
              handleRef.current = null;
            }
          }
        },
        undefined,
        () => {
          const procEnv = getOrBuildProceduralPmrem(state.gl, presetToEnvMood(preset));
          if (procEnv) state.scene.environment = procEnv;
          if (handleRef.current !== null) {
            continueRender(handleRef.current);
            handleRef.current = null;
          }
        },
      );
    },
    [hdriPath, preset, toneMapping, usePostFx],
  );

  const floorMaps = useMemo(() => getProceduralPbrMaps("concrete", 42, 256, 4), []);

  if (syncCamera && stageCtx?.camera) {
    const cam = stageCtx.camera;
    cam.position.set(cameraPos[0], cameraPos[1], cameraPos[2]);
    if (cam instanceof THREE.PerspectiveCamera && Math.abs(cam.fov - resolvedFov) > 0.01) {
      cam.fov = resolvedFov;
      cam.updateProjectionMatrix();
    }
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
  }

  return (
    <div
      style={{
        width: w,
        height: h,
        background: `linear-gradient(180deg, ${cfg.bgTop} 0%, ${cfg.bgBottom} 100%)`,
        overflow: "hidden",
      }}
    >
      <ThreeCanvas
        width={w}
        height={h}
        shadows
        camera={{ position: cameraPos, fov: resolvedFov }}
        gl={{ antialias: true, alpha: true, powerPreference: "default" }}
        onCreated={handleCreated}
      >
        {allowFog ? (
          lookProf?.fogMode === "linear_behind_hero" ? (
            <fog attach="fog" args={[cfg.bgBottom, heroDist * Math.max(1.2, lookProf.fogNearHeroMult || 1.6), heroDist * Math.max(4.0, lookProf.fogFarHeroMult || 6.0)]} />
          ) : (
            <fogExp2 attach="fog" args={[cfg.bgBottom, lookProf?.fogDensity ?? prof.fogDensity]} />
          )
        ) : null}
        <hemisphereLight args={[cfg.hemiSky, cfg.hemiGround, effHemi]} />
        <directionalLight
          position={cfg.sunPos}
          intensity={cfg.sunIntensity}
          color={cfg.sunColor}
          castShadow
          shadow-mapSize-width={shadowSize}
          shadow-mapSize-height={shadowSize}
          shadow-camera-left={-10}
          shadow-camera-right={10}
          shadow-camera-top={10}
          shadow-camera-bottom={-10}
          shadow-camera-near={0.5}
          shadow-camera-far={40}
          shadow-bias={-0.0005}
          shadow-normalBias={0.025}
        />
        {/* Studio RectAreaLight softbox LTC specular + warm fill + crisp cool rim light */}
        <rectAreaLight position={[-cfg.sunPos[0] * 0.65, 4.6, 5.8]} width={6.5} height={3.5} intensity={1.9} color="#FFE7C8" />
        <directionalLight position={cfg.rimPos} intensity={cfg.rimIntensity} color={cfg.rimColor} />
        {cyclorama ? (
          <StudioCyclorama floorColor={cfg.floorColor} floorMaps={floorMaps} />
        ) : showFloor ? (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
            <planeGeometry args={[48, 48]} />
            <meshPhysicalMaterial
              color={cfg.floorColor}
              map={floorMaps.albedoMap}
              roughnessMap={floorMaps.roughnessMap}
              normalMap={floorMaps.normalMap}
              bumpMap={floorMaps.bumpMap}
              bumpScale={0.015}
              roughness={0.86}
              metalness={0.0}
            />
          </mesh>
        ) : null}
        {allowDust && prof.maxParticles > 0 ? (
          <AtmosphericDustField count={prof.maxParticles} color={cfg.rimColor} />
        ) : null}
        {splatPath && stageCtx ? <SplatBackdrop3D scene={stageCtx.scene} splatPath={splatPath} /> : null}
        {children}
        {stageCtx ? <PrismaAutoPbrBridge scene={stageCtx.scene} frame={frame} /> : null}
        {usePostFx && stageCtx ? (
          <BlenderPostFxBridge
            gl={stageCtx.gl}
            scene={stageCtx.scene}
            camera={stageCtx.camera}
            rawState={stageCtx.rawState}
            internal={stageCtx.internal}
            width={w}
            height={h}
            realismProfile={realismProfile}
            lookProfile={lookProfile}
            toneMapping={effToneMapping}
            enableN8ao={useN8ao}
            enableDof={useDof}
            frameSeed={frame}
          />
        ) : null}
      </ThreeCanvas>
    </div>
  );
};
