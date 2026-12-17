import { ThreeCanvas } from "@remotion/three";
import React, { useMemo } from "react";
import { useVideoConfig } from "remotion";
import { verticalFovFromLensCombo, type CineLensComboId } from "./cineLensPresets";
import * as THREE from "three";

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
  children: React.ReactNode;
}

/**
 * Lightweight SwANGLE-friendly Three.js physical stage (`$0` API credit cost):
 * Uses procedural hemisphere + sun + rim lights without slow runtime PMREM baking.
 */
export const PhysicalWorld3D: React.FC<PhysicalWorld3DProps> = ({
  preset = "gallery-daylight",
  cameraPos = [0, 3.2, 7.5],
  fov = 38,
  lensCombo,
  widthPx,
  heightPx,
  showFloor = true,
  children,
}) => {
  const { width, height } = useVideoConfig();
  const cfg = WORLD_3D_PRESETS[preset] || WORLD_3D_PRESETS["gallery-daylight"];
  const w = widthPx ?? width;
  const h = heightPx ?? height;
  const resolvedFov = lensCombo ? verticalFovFromLensCombo(lensCombo, fov) : fov;

  const floorTex = useMemo(() => getProceduralCanvasTexture("concrete", 42), []);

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
        camera={{ position: cameraPos, fov: resolvedFov }}
        gl={{ antialias: true, alpha: true, powerPreference: "default" }}
      >
        <hemisphereLight args={[cfg.hemiSky, cfg.hemiGround, cfg.hemiIntensity]} />
        <directionalLight position={cfg.sunPos} intensity={cfg.sunIntensity} color={cfg.sunColor} />
        <directionalLight position={cfg.rimPos} intensity={cfg.rimIntensity} color={cfg.rimColor} />
        {showFloor && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
            <planeGeometry args={[48, 48]} />
            <meshStandardMaterial
              color={cfg.floorColor}
              map={floorTex || undefined}
              roughness={0.86}
              metalness={0.04}
            />
          </mesh>
        )}
        {children}
      </ThreeCanvas>
    </div>
  );
};
