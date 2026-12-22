import React, { useEffect, useMemo, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { DEFAULT_STUDIO_HDRI, PhysicalWorld3D, RoundedBevelBox, type LookStyle3dId, type WorldPresetId } from "../../core/PhysicalWorld3D";
import { apartExplodeK, getCurveProgress } from "../../core/motionCurves.v9";
import { HinglishText } from "../../core/HinglishTypography";

export interface RealisticStage3DProps {
  title?: string;
  eyebrow?: string;
  lookStyle?: LookStyle3dId | "shadow" | "mix";
  worldPreset?: WorldPresetId;
  pbrSet?: "concrete_floor_worn_001" | "metal_plate" | "wood_cabinet_worn_long";
  hdriPath?: string;
  accentHex?: string;
  dangerHex?: string;
  enablePostFx?: boolean;
  enableDof?: boolean;
  cutawayClip?: boolean;
  exploded?: boolean;
}

const LOOK_OVERRIDES: Record<string, { bgTint: string; metalness: number; roughness: number; emissive: string; emissiveIntensity: number; wireframe?: boolean }> = {
  lit: { bgTint: "#1E293B", metalness: 0.86, roughness: 0.22, emissive: "#0F172A", emissiveIntensity: 0.04 },
  clay: { bgTint: "#EAE2D3", metalness: 0.0, roughness: 0.92, emissive: "#000000", emissiveIntensity: 0.0 },
  paper: { bgTint: "#F6F1E7", metalness: 0.0, roughness: 0.96, emissive: "#000000", emissiveIntensity: 0.0 },
  shadow: { bgTint: "#131622", metalness: 0.72, roughness: 0.28, emissive: "#1E1B4B", emissiveIntensity: 0.14 },
  blueprint: { bgTint: "#0B2A66", metalness: 0.15, roughness: 0.45, emissive: "#3D64B8", emissiveIntensity: 0.28 },
  toon: { bgTint: "#2563EB", metalness: 0.05, roughness: 0.65, emissive: "#000000", emissiveIntensity: 0.0 },
  voxel: { bgTint: "#334155", metalness: 0.35, roughness: 0.55, emissive: "#0F172A", emissiveIntensity: 0.08 },
  thermal: { bgTint: "#FF3438", metalness: 0.1, roughness: 0.36, emissive: "#FFAD18", emissiveIntensity: 0.42 },
  synth: { bgTint: "#2A1458", metalness: 0.48, roughness: 0.28, emissive: "#36EFFF", emissiveIntensity: 0.34 },
  chrome: { bgTint: "#F2F0FF", metalness: 0.98, roughness: 0.06, emissive: "#000000", emissiveIntensity: 0.0 },
  neon: { bgTint: "#0F172A", metalness: 0.55, roughness: 0.22, emissive: "#38BDF8", emissiveIntensity: 0.6 },
  mix: { bgTint: "#1E293B", metalness: 0.88, roughness: 0.2, emissive: "#1D4ED8", emissiveIntensity: 0.12 },
};

function usePbrTextureSet(setName: "concrete_floor_worn_001" | "metal_plate" | "wood_cabinet_worn_long") {
  const [maps, setMaps] = useState<{ diff: THREE.Texture | null; rough: THREE.Texture | null; nor: THREE.Texture | null }>({
    diff: null,
    rough: null,
    nor: null,
  });

  useEffect(() => {
    let cancelled = false;
    const loaded: THREE.Texture[] = [];
    const handle = delayRender(`RealisticStage PBR set: ${setName}`);
    const loader = new THREE.TextureLoader();

    const loadOne = (suffix: string, isColor: boolean) =>
      new Promise<THREE.Texture | null>((resolve) => {
        loader.load(
          staticFile(`assets/textures/${setName}/${setName}_${suffix}_1k.jpg`),
          (t) => {
            t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            t.wrapS = THREE.RepeatWrapping;
            t.wrapT = THREE.RepeatWrapping;
            t.repeat.set(3, 3);
            t.anisotropy = 4;
            loaded.push(t);
            resolve(t);
          },
          undefined,
          () => resolve(null),
        );
      });

    Promise.all([loadOne("diff", true), loadOne("rough", false), loadOne("nor_gl", false)]).then(([diff, rough, nor]) => {
      if (cancelled) {
        for (const t of loaded) t.dispose();
      } else {
        setMaps({ diff, rough, nor });
      }
      continueRender(handle);
    });

    return () => {
      cancelled = true;
      for (const t of loaded) t.dispose();
    };
  }, [setName]);

  return maps;
}

const RealisticHeroCore: React.FC<{
  lookStyle: string;
  pbrSet: "concrete_floor_worn_001" | "metal_plate" | "wood_cabinet_worn_long";
  accentHex: string;
  dangerHex: string;
  cutawayClip: boolean;
  exploded: boolean;
}> = ({ lookStyle, pbrSet, accentHex, dangerHex, cutawayClip, exploded }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = Math.min(1, frame / Math.max(1, durationInFrames));
  const tSec = frame / Math.max(1, fps);
  const enter = getCurveProgress(frame, fps, "POP_OVER", 20, 0);
  const pbr = usePbrTextureSet(pbrSet);
  const look = LOOK_OVERRIDES[lookStyle] || LOOK_OVERRIDES.lit;

  const clipPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(-1, 0, 0), 2.0), []);
  useEffect(() => {
    clipPlane.constant = cutawayClip
      ? interpolate(t, [0.15, 0.72], [1.45, -0.05], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
      : 10.0;
  }, [clipPlane, cutawayClip, t]);

  const explodeK = exploded ? apartExplodeK(tSec, 0.4, Math.max(1.8, durationInFrames / Math.max(1, fps) - 0.8), 0.05) : 0;
  const yaw = interpolate(t, [0, 1], [-0.48, 0.62], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const pitch = interpolate(t, [0, 1], [0.16, 0.06], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <group>
      {/* Violet-lifted shadow fill (`master-animated-shorts` lightkit principle) */}
      <hemisphereLight args={["#C4B5FD", "#1E1B4B", 0.34]} />

      {/* Grounded PBR concrete/metal/wood studio plinth floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[36, 36]} />
        <meshStandardMaterial
          map={pbr.diff || undefined}
          roughnessMap={pbr.rough || undefined}
          normalMap={pbr.nor || undefined}
          color={lookStyle === "clay" || lookStyle === "paper" ? "#E5DED2" : "#B8C0CC"}
          roughness={0.86}
          metalness={0.08}
        />
      </mesh>

      {/* Beveled architectural studio pedestal */}
      <RoundedBevelBox args={[3.2, 0.24, 3.2]} radius={0.035} position={[0, 0.1, 0]}>
        <meshStandardMaterial color="#181B24" roughness={0.34} metalness={0.75} />
      </RoundedBevelBox>
      <mesh position={[0, 0.23, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.18, 1.24, 64]} />
        <meshBasicMaterial color={accentHex} transparent opacity={0.78} />
      </mesh>

      {/* Hero Mechanical / Optical Assembly with real bevels, PBR, cutaway & explode */}
      <group position={[0, 1.38 + Math.sin(tSec * 1.9) * 0.04, 0]} rotation={[pitch, yaw, 0]} scale={Math.max(0.25, Math.min(1.12, enter))}>
        {/* Outer brushed housing (supports clipping plane cutaway) */}
        <RoundedBevelBox args={[1.56, 1.56, 0.62]} radius={0.09} smoothness={4}>
          <meshStandardMaterial
            color={look.bgTint}
            roughness={look.roughness}
            metalness={look.metalness}
            emissive={look.emissive}
            emissiveIntensity={look.emissiveIntensity}
            side={cutawayClip ? THREE.DoubleSide : THREE.FrontSide}
            clippingPlanes={cutawayClip ? [clipPlane] : []}
            clipShadows={cutawayClip}
          />
        </RoundedBevelBox>

        {/* Internal glowing core revealed by cutaway or exploded separation */}
        <mesh position={[0, 0, 0]}>
          <cylinderGeometry args={[0.38, 0.38, 0.56, 48]} />
          <meshStandardMaterial
            color={dangerHex}
            metalness={0.82}
            roughness={0.22}
            emissive={dangerHex}
            emissiveIntensity={0.42}
          />
        </mesh>

        {/* Transmissive optical glass aperture lens (zero flat alpha cards) */}
        <mesh position={[0, 0, 0.36 + 0.52 * explodeK]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.56, 0.56, 0.14, 64]} />
          <meshPhysicalMaterial
            color="#E0F2FE"
            roughness={0.03}
            metalness={0.02}
            transmission={0.94}
            ior={1.52}
            thickness={0.7}
            clearcoat={1.0}
          />
        </mesh>

        {/* Precision anodized rim ring */}
        <mesh position={[0, 0, 0.44 + 0.68 * explodeK]}>
          <torusGeometry args={[0.58, 0.045, 18, 64]} />
          <meshStandardMaterial color={accentHex} metalness={0.94} roughness={0.18} />
        </mesh>

        {/* Counterweight backplate */}
        <RoundedBevelBox
          args={[1.28, 1.28, 0.14]}
          radius={0.04}
          position={[0, 0, -0.4 - 0.46 * explodeK]}
        >
          <meshStandardMaterial color="#334155" metalness={0.9} roughness={0.28} />
        </RoundedBevelBox>
      </group>
    </group>
  );
};

/**
 * Unified photoreal Three.js r187 stage (`realistic-3d-explainers` + `3d-animator` 12 looks +
 * `master-animated-shorts` violet fill + `motionmaxxing` bevels + real HDRI & PBR maps).
 */
export const RealisticStage3D: React.FC<RealisticStage3DProps> = ({
  title = "REALISTIC STAGE 3D",
  eyebrow = "THREE r187 // HDRI + PBR + AGX",
  lookStyle = "lit",
  worldPreset = "noir-maquette",
  pbrSet = "concrete_floor_worn_001",
  hdriPath = DEFAULT_STUDIO_HDRI,
  accentHex = "#38BDF8",
  dangerHex = "#C8321A",
  enablePostFx = true,
  enableDof = false,
  cutawayClip = false,
  exploded = false,
}) => {
  const { width, height } = useVideoConfig();
  const isVertical = height > width;

  return (
    <AbsoluteFill style={{ backgroundColor: "#090D16", overflow: "hidden" }}>
      <PhysicalWorld3D
        preset={worldPreset}
        cameraPos={isVertical ? [0.8, 2.3, 6.2] : [1.0, 2.1, 5.2]}
        fov={35}
        showFloor={false}
        hdriPath={hdriPath}
        enablePostFx={enablePostFx}
        enableN8ao
        enableDof={enableDof}
      >
        <RealisticHeroCore
          lookStyle={lookStyle}
          pbrSet={pbrSet}
          accentHex={accentHex}
          dangerHex={dangerHex}
          cutawayClip={cutawayClip}
          exploded={exploded}
        />
      </PhysicalWorld3D>

      <div
        style={{
          position: "absolute",
          top: isVertical ? 88 : 42,
          left: isVertical ? 48 : 56,
          maxWidth: isVertical ? width - 96 : Math.round(width * 0.45),
          backgroundColor: "rgba(15, 23, 42, 0.82)",
          borderLeft: `5px solid ${accentHex}`,
          padding: isVertical ? "14px 20px" : "12px 18px",
          pointerEvents: "none",
          zIndex: 14,
        }}
      >
        <HinglishText text={eyebrow} sizePx={isVertical ? 16 : 13} variant="mono" weight={800} color="#93C5FD" />
        <div style={{ marginTop: 4 }}>
          <HinglishText text={title} sizePx={isVertical ? 42 : 34} variant="display" weight={900} color="#F8FAFC" />
        </div>
      </div>
    </AbsoluteFill>
  );
};
