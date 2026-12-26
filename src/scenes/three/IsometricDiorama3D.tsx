import React, { useMemo } from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../../core/HinglishTypography";
import { PhysicalWorld3D, RoundedBevelBox, getProceduralCanvasTexture } from "../../core/PhysicalWorld3D";
import { analyticalSpring } from "../../core/motionCurves.v9";
import type { SceneModuleProps } from "../sceneTypes";

const IsometricRoomInner: React.FC<{ beatFrames: number; fps: number }> = ({ beatFrames, fps }) => {
  const frame = useCurrentFrame();
  const sec = frame / Math.max(1, fps);
  const t = Math.min(1, frame / Math.max(1, beatFrames));
  const wallTex = useMemo(() => getProceduralCanvasTexture("concrete", 31), []);

  // Vault door swings open physically (`analyticalSpring`)
  const doorOpen = analyticalSpring(Math.max(0, sec - 0.35), { stiffness: 130, damping: 16 });
  const doorYaw = -doorOpen * 1.15;

  // Sweeping red/cyan forensic trip-beam & crane camera orbit
  const camYaw = interpolate(t, [0, 1], [-0.58, -0.32], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const camPush = interpolate(t, [0, 1], [0, 0.85], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const beamPulse = 0.55 + Math.sin(frame * 0.25) * 0.35;
  const crateSlide = interpolate(t, [0.35, 0.78], [-1.3, 0.4], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  return (
    <group position={[0, -0.55, camPush]} rotation={[0.38, camYaw, 0]}>
      {/* Cutaway Concrete Floor Slab */}
      <mesh position={[0, -0.08, 0]}>
        <boxGeometry args={[4.8, 0.16, 4.2]} />
        <meshStandardMaterial color="#1F2937" map={wallTex || undefined} roughness={0.82} />
      </mesh>
      {/* Back Concrete Wall */}
      <mesh position={[0, 1.15, -2.02]}>
        <boxGeometry args={[4.8, 2.3, 0.16]} />
        <meshStandardMaterial color="#273244" map={wallTex || undefined} roughness={0.78} />
      </mesh>
      {/* Left Side Wall */}
      <mesh position={[-2.32, 1.15, 0]}>
        <boxGeometry args={[0.16, 2.3, 4.2]} />
        <meshStandardMaterial color="#1E2736" map={wallTex || undefined} roughness={0.82} />
      </mesh>

      {/* Vault / Security Door on Right Edge Hinged */}
      <group position={[1.9, 0.95, -0.7]} rotation={[0, doorYaw, 0]}>
        <mesh position={[-0.65, 0, 0]}>
          <boxGeometry args={[1.3, 1.85, 0.12]} />
          <meshStandardMaterial color="#475569" roughness={0.42} metalness={0.65} />
        </mesh>
        <mesh position={[-1.05, 0, 0.09]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.2, 0.2, 0.08, 16]} />
          <meshStandardMaterial color="#F59E0B" roughness={0.35} metalness={0.8} />
        </mesh>
      </group>

      {/* Forensic Desk / Evidence Monolith */}
      <RoundedBevelBox args={[1.6, 0.84, 0.9]} radius={0.04} position={[-0.75, 0.42, -0.85]}>
        <meshStandardMaterial color="#0F172A" roughness={0.65} />
      </RoundedBevelBox>
      {/* Luminous Cyan Screen on Desk */}
      <mesh position={[-0.75, 1.08, -1.05]}>
        <boxGeometry args={[0.92, 0.56, 0.06]} />
        <meshBasicMaterial color="#38BDF8" />
      </mesh>

      {/* Moving Cargo/Asset Crate passing through Trip-Beam */}
      <RoundedBevelBox args={[0.72, 0.72, 0.72]} radius={0.045} position={[crateSlide, 0.36, 0.55]}>
        <meshStandardMaterial color="#B45309" roughness={0.55} metalness={0.2} />
      </RoundedBevelBox>

      {/* Laser / Forensic Trip-Beam */}
      <mesh position={[0.1, 0.65, 0.55]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.025, 0.025, 3.8, 10]} />
        <meshBasicMaterial color="#EF4444" transparent opacity={beamPulse} />
      </mesh>
    </group>
  );
};

export const IsometricDiorama3D: React.FC<SceneModuleProps> = ({ beat }) => {
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const preset = beat.visualData?.worldPreset || "noir-maquette";
  const stamp = beat.visualData?.stampText || "ROOM B // RECONSTRUCTION";
  const headline = beat.typography?.headline || beat.visualData?.statValue || "LOCK ENGAGED";

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <PhysicalWorld3D
        preset={preset}
        cameraPos={[0, 1.65, 6.2]}
        fov={34}
        lensCombo={beat.visualData?.lensCombo}
        showFloor={false}
        splatPath={beat.visualData?.splatPath}
        realismProfile={beat.visualData?.realismProfile}
        toneMapping={beat.visualData?.toneMapping}
        enablePostFx={beat.visualData?.enablePostFx}
        enableN8ao={beat.visualData?.enableN8ao}
        enableDof={beat.visualData?.enableDof}
      >
        <IsometricRoomInner beatFrames={beatFrames} fps={fps} />
      </PhysicalWorld3D>

      {/* Quiet Editorial Marker (passes 2-Second No-Text Rule) */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? 96 : 42,
          left: isVertical ? 54 : 56,
          backgroundColor: "rgba(9, 14, 22, 0.85)",
          borderLeft: "4px solid #EF4444",
          padding: "12px 18px",
          zIndex: 15,
        }}
      >
        <HinglishText text={stamp} sizePx={isVertical ? 20 : 15} variant="mono" weight={800} color="#88DCFF" />
        <div style={{ marginTop: 4 }}>
          <HinglishText text={headline} sizePx={isVertical ? 48 : 36} variant="display" weight={900} color="#F8FAFC" />
        </div>
      </div>
    </AbsoluteFill>
  );
};
