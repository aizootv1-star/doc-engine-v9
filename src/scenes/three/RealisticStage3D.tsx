import React, { useEffect, useMemo, useState } from "react";
import {
  AbsoluteFill,
  Easing,
  continueRender,
  delayRender,
  interpolate,
  random,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import * as THREE from "three";
import {
  DEFAULT_STUDIO_HDRI,
  PhysicalWorld3D,
  RoundedBevelBox,
  type LookStyle3dId,
  type WorldPresetId,
} from "../../core/PhysicalWorld3D";
import { getProceduralPbrMaps, resolveActiveRealismProfile } from "../../core/proceduralPbrKit";
import { createOpticalGlassMaterial } from "../../core/img2threejsMaterials";
import {
  apartExplodeK,
  getCurveProgress,
  lockImpactShake,
} from "../../core/motionCurves.v9";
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
  realismProfile?: string;
  toneMapping?: "agx" | "agx_punchy" | "aces_filmic" | "neutral";
  enablePostFx?: boolean;
  enableDof?: boolean;
  cutawayClip?: boolean;
  exploded?: boolean;
}

const LOOK_OVERRIDES: Record<
  string,
  { bgTint: string; metalness: number; roughness: number; emissive: string; emissiveIntensity: number }
> = {
  lit: { bgTint: "#1E293B", metalness: 0.88, roughness: 0.2, emissive: "#0F172A", emissiveIntensity: 0.04 },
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
  const [maps, setMaps] = useState<{
    diff: THREE.Texture | null;
    rough: THREE.Texture | null;
    nor: THREE.Texture | null;
  }>({ diff: null, rough: null, nor: null });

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
            t.repeat.set(4, 4);
            t.anisotropy = 4;
            loaded.push(t);
            resolve(t);
          },
          undefined,
          () => resolve(null),
        );
      });

    Promise.all([loadOne("diff", true), loadOne("rough", false), loadOne("nor_gl", false)]).then(
      ([diff, rough, nor]) => {
        if (cancelled) {
          for (const t of loaded) t.dispose();
        } else {
          setMaps({ diff, rough, nor });
        }
        continueRender(handle);
      },
    );

    return () => {
      cancelled = true;
      for (const t of loaded) t.dispose();
    };
  }, [setName]);

  return maps;
}

const FloatingDustLayer: React.FC<{ tSec: number; accentHex: string }> = ({ tSec, accentHex }) => {
  const geo = useMemo(() => {
    const count = 96;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3 + 0] = (random(`dust-x-${i}`) - 0.5) * 9.0;
      positions[i * 3 + 1] = 0.25 + random(`dust-y-${i}`) * 4.5;
      positions[i * 3 + 2] = -3.8 + random(`dust-z-${i}`) * 7.6;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return g;
  }, []);

  useEffect(() => () => geo.dispose(), [geo]);

  return (
    <points geometry={geo} position={[Math.sin(tSec * 0.22) * 0.14, Math.cos(tSec * 0.18) * 0.1, 0]}>
      <pointsMaterial
        color={accentHex}
        size={0.045}
        transparent
        opacity={0.42}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
};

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
  const durSec = Math.max(2.0, durationInFrames / Math.max(1, fps));
  const tSec = frame / Math.max(1, fps);
  const p = Math.min(1, Math.max(0, frame / Math.max(1, durationInFrames - 1)));
  const pbr = usePbrTextureSet(pbrSet);
  const fallbackFloorMaps = useMemo(
    () =>
      getProceduralPbrMaps(
        pbrSet === "metal_plate" ? "brushed_metal" : pbrSet === "wood_cabinet_worn_long" ? "wood_grain" : "concrete",
        55,
        256,
        4,
      ),
    [pbrSet],
  );
  const look = LOOK_OVERRIDES[lookStyle] || LOOK_OVERRIDES.lit;
  const lensGlassMat = useMemo(
    () =>
      createOpticalGlassMaterial(
        {
          color: "#E0F2FE",
          attenuationColor: "#7DD3FC",
          attenuationDistance: 1.8,
          ior: 1.52,
          thickness: 0.45,
          opacity: 0.24,
          rimIntensity: 0.92,
        },
        resolveActiveRealismProfile().backend,
      ),
    [],
  );
  useEffect(() => () => lensGlassMat.dispose(), [lensGlassMat]);

  // Beat 1: Anticipation dip -> expo-out settle (0.0 -> 1.1s)
  const enterBase = getCurveProgress(frame, fps, "POP_OVER", 24, 0);
  const dip = interpolate(tSec, [0.0, 0.18, 0.45], [0.94, 0.89, 1.0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const idleBreathe = 1 + Math.sin(tSec * 2.1) * 0.015;
  const heroScale = Math.max(0.25, Math.min(1.16, (0.85 + enterBase * 0.15) * dip * idleBreathe));

  // Beat 2: Smooth clipping plane cutaway sweep (1.8 -> 4.3s), holds open while exploded, retracts cleanly on reassemble
  const clipPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(-1, 0, 0), 2.0), []);
  useEffect(() => {
    if (!cutawayClip) {
      clipPlane.constant = 10.0;
      return;
    }
    const openK = interpolate(tSec, [1.75, 4.15], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.16, 1, 0.3, 1),
    });
    const closeK = interpolate(tSec, [6.95, 7.65], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.in(Easing.cubic),
    });
    const cutAmt = Math.max(0, openK - closeK);
    clipPlane.constant = interpolate(cutAmt, [0, 1], [1.45, -0.02], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  }, [clipPlane, cutawayClip, tSec]);

  // Beat 3 -> 4: Exploded view separation (4.3 -> 7.7s lock impact!)
  const lockAt = Math.min(durSec - 1.4, 7.7);
  const explodeK = exploded ? apartExplodeK(tSec, 4.25, lockAt, 0.04) : 0;
  const shakeK = lockImpactShake(tSec, lockAt);
  const followWobble =
    Math.sin((tSec - 4.25) * 9.0) * Math.exp(-Math.max(0, tSec - 4.25) * 3.2) * (tSec >= 4.25 && tSec < lockAt ? 0.06 : 0);

  // Continuous non-linear hero rig sweep (zero static holds!)
  const yaw = interpolate(p, [0, 0.25, 0.55, 0.78, 1], [-0.52, -0.18, 0.68, 0.32, 0.08], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const pitch = interpolate(p, [0, 0.45, 0.78, 1], [0.16, 0.05, 0.14, 0.1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.quad),
  });
  // Simulated continuous dolly pull/punch via world group Z shift (keeps shadows & reflections grounded!)
  const dollyZ = interpolate(p, [0, 0.2, 0.45, 0.72, 0.77, 0.85, 1.0], [-0.95, -0.15, 0.35, 0.55, 1.15, 0.88, 0.58], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  // Dynamic core flare synced to cutaway & lock impact (additive glow on core only!)
  const corePulse =
    0.45 +
    interpolate(tSec, [1.8, 3.2, 6.2, lockAt - 0.15, lockAt + 0.05, lockAt + 0.9], [0, 0.55, 0.65, 0.45, 1.35, 0.55], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });

  return (
    <group position={[shakeK * 0.045, shakeK * 0.03, dollyZ]}>
      {/* Violet-lifted shadow fill (`master-animated-shorts` lightkit rule) */}
      <hemisphereLight args={["#C4B5FD", "#1E1B4B", 0.38]} />
      {/* Dynamic core pool light spilling onto worn concrete pedestal */}
      <pointLight position={[0, 1.25, 0.45]} color={dangerHex} intensity={corePulse * 2.2} distance={5.5} decay={2} />

      {/* Grounded PBR concrete/metal/wood studio plinth floor (with cached procedural fallback — zero flat plastic!) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[40, 40]} />
        <meshPhysicalMaterial
          map={pbr.diff || fallbackFloorMaps.albedoMap}
          roughnessMap={pbr.rough || fallbackFloorMaps.roughnessMap}
          normalMap={pbr.nor || fallbackFloorMaps.normalMap}
          bumpMap={fallbackFloorMaps.bumpMap}
          bumpScale={0.015}
          color={lookStyle === "clay" || lookStyle === "paper" ? "#D8D0C4" : "#B8C0CC"}
          roughness={0.86}
          metalness={0.0}
        />
      </mesh>

      {/* Beveled architectural studio pedestal */}
      <RoundedBevelBox args={[3.4, 0.26, 3.4]} radius={0.04} position={[0, 0.11, 0]}>
        <meshPhysicalMaterial color="#181B24" roughness={0.32} metalness={1.0} roughnessMap={fallbackFloorMaps.roughnessMap} />
      </RoundedBevelBox>
      <mesh position={[0, 0.245, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.22, 1.29, 72]} />
        <meshBasicMaterial color={accentHex} transparent opacity={0.82} />
      </mesh>

      {/* Floating ambient depth dust motes */}
      <FloatingDustLayer tSec={tSec} accentHex="#E0F2FE" />

      {/* Hero Mechanical / Optical Assembly with bevels, copper baffles, glass lens, cutaway & explode */}
      <group
        position={[0, 1.48 + Math.sin(tSec * 2.0) * 0.045, 0]}
        rotation={[pitch + followWobble * 0.4, yaw + followWobble, shakeK * 0.02]}
        scale={heroScale}
      >
        {/* Outer brushed housing (supports live clipping cutaway plane) */}
        <RoundedBevelBox args={[1.66, 1.66, 0.66]} radius={0.1} smoothness={4}>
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

        {/* Internal glowing turbine core */}
        <mesh position={[0, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.36, 0.36, 0.6, 48]} />
          <meshStandardMaterial
            color={dangerHex}
            metalness={1.0}
            roughness={0.2}
            emissive={dangerHex}
            emissiveIntensity={corePulse}
          />
        </mesh>

        {/* Counter-rotating inner copper baffle collar (adds real mechanical depth inside cutaway) */}
        <mesh position={[0, 0, 0.16 * explodeK]} rotation={[0, 0, tSec * 1.4]}>
          <torusGeometry args={[0.48, 0.055, 16, 48]} />
          <meshStandardMaterial color="#D97736" metalness={1.0} roughness={0.18} />
        </mesh>
        <mesh position={[0, 0, -0.18 * explodeK]} rotation={[0, 0, -tSec * 1.1]}>
          <torusGeometry args={[0.44, 0.04, 14, 48]} />
          <meshStandardMaterial color="#F59E0B" metalness={1.0} roughness={0.22} />
        </mesh>

        {/* Optical glass aperture lens (SwANGLE Beer-Lambert + Cauchy shader; GPU real transmission!) */}
        <mesh position={[0, 0, 0.4 + 0.62 * explodeK]} rotation={[Math.PI / 2, 0, 0]} material={lensGlassMat} castShadow>
          <cylinderGeometry args={[0.6, 0.6, 0.14, 64]} />
        </mesh>

        {/* Precision anodized outer rim ring */}
        <mesh position={[0, 0, 0.49 + 0.86 * explodeK]} rotation={[0, 0, tSec * 0.45]}>
          <torusGeometry args={[0.62, 0.048, 18, 64]} />
          <meshStandardMaterial color={accentHex} metalness={1.0} roughness={0.16} />
        </mesh>

        {/* Counterweight backplate */}
        <RoundedBevelBox args={[1.38, 1.38, 0.16]} radius={0.045} position={[0, 0, -0.44 - 0.56 * explodeK]}>
          <meshStandardMaterial color="#334155" metalness={1.0} roughness={0.26} />
        </RoundedBevelBox>
      </group>
    </group>
  );
};

/**
 * Unified photoreal Three.js r187 stage (`realistic-3d-explainers` + `3d-animator` 12 looks +
 * `master-animated-shorts` violet fill + `motionmaxxing` bevels + real HDRI & PBR maps).
 * Default-ON 8-Law Realism profile (`swangle_cpu_cinema` on Cloud CPU, `colab_t4_imax` on Colab T4 EGL).
 */
export const RealisticStage3D: React.FC<RealisticStage3DProps> = ({
  title = "V10 REAL 3D PROOF",
  eyebrow = "THREE r187 · HDRI · PBR · AGX",
  lookStyle = "lit",
  worldPreset = "noir-maquette",
  pbrSet = "concrete_floor_worn_001",
  hdriPath = DEFAULT_STUDIO_HDRI,
  accentHex = "#38BDF8",
  dangerHex = "#C8321A",
  realismProfile,
  toneMapping,
  enablePostFx,
  enableDof,
  cutawayClip = true,
  exploded = true,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  const p = Math.min(1, Math.max(0, frame / Math.max(1, durationInFrames - 1)));
  const tSec = frame / Math.max(1, fps);

  const badgeEnter = getCurveProgress(frame, fps, "SNAP_SETTLE", 22, 4);
  const progressPct = (p * 100).toFixed(1);
  const phaseLabel =
    tSec < 1.8
      ? "01 · ESTABLISH"
      : tSec < 4.3
        ? "02 · CUTAWAY PEEL"
        : tSec < 7.0
          ? "03 · EXPLODED VIEW"
          : tSec < 8.4
            ? "04 · LOCK IMPACT"
            : "05 · FINAL HOLD";

  return (
    <AbsoluteFill style={{ backgroundColor: "#090D16", overflow: "hidden" }}>
      <PhysicalWorld3D
        preset={worldPreset}
        cameraPos={isVertical ? [0.95, 2.55, 7.1] : [1.1, 2.2, 5.4]}
        fov={isVertical ? 40 : 35}
        showFloor={false}
        hdriPath={hdriPath}
        realismProfile={realismProfile}
        toneMapping={toneMapping}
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

      {/* Safe-zone editorial header (outside top 250px & bottom 400px on 9:16 Reels/Shorts) */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? 264 : 44,
          left: isVertical ? 56 : 56,
          maxWidth: isVertical ? width - 112 : Math.round(width * 0.45),
          backgroundColor: "rgba(9, 13, 22, 0.72)",
          borderLeft: `5px solid ${accentHex}`,
          padding: isVertical ? "16px 22px" : "12px 18px",
          pointerEvents: "none",
          opacity: Math.max(0, Math.min(1, badgeEnter)),
          transform: `translate3d(${Math.round((1 - Math.min(1, badgeEnter)) * -20)}px, 0, 0)`,
          zIndex: 14,
        }}
      >
        <HinglishText text={eyebrow} sizePx={isVertical ? 18 : 13} variant="mono" weight={800} color="#93C5FD" />
        <div style={{ marginTop: 6 }}>
          <HinglishText text={title} sizePx={isVertical ? 48 : 34} variant="display" weight={900} color="#F8FAFC" />
        </div>
      </div>

      {/* Bottom safe-zone phase telemetry bar (above bottom 400px UI overlay) */}
      <div
        style={{
          position: "absolute",
          bottom: isVertical ? 430 : 40,
          left: isVertical ? 56 : 56,
          right: isVertical ? 56 : 56,
          display: "flex",
          flexDirection: "column",
          gap: 10,
          pointerEvents: "none",
          opacity: Math.max(0, Math.min(1, badgeEnter)),
          zIndex: 14,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <HinglishText text={phaseLabel} sizePx={isVertical ? 22 : 16} variant="mono" weight={800} color="#F8FAFC" />
          <HinglishText
            text={`${tSec.toFixed(1)}s / ${(durationInFrames / fps).toFixed(0)}s`}
            sizePx={isVertical ? 20 : 15}
            variant="mono"
            weight={700}
            color="#93C5FD"
          />
        </div>
        <div style={{ width: "100%", height: 5, backgroundColor: "rgba(248, 250, 252, 0.18)", overflow: "hidden" }}>
          <div style={{ width: `${progressPct}%`, height: "100%", backgroundColor: accentHex }} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
