import React, { useMemo } from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../../core/HinglishTypography";
import { PhysicalWorld3D, RoundedBevelBox, getProceduralCanvasTexture } from "../../core/PhysicalWorld3D";
import { analyticalSpring } from "../../core/motionCurves.v9";
import type { SceneModuleProps } from "../sceneTypes";

const CityScaleInner: React.FC<{ beatFrames: number; fps: number }> = ({ beatFrames, fps }) => {
  const frame = useCurrentFrame();
  const sec = frame / Math.max(1, fps);
  const t = Math.min(1, frame / Math.max(1, beatFrames));
  const concreteTex = useMemo(() => getProceduralCanvasTexture("concrete", 19), []);

  // Rising golden monolith column vs surrounding city skyline
  const riseA = analyticalSpring(Math.max(0, sec - 0.12), { stiffness: 110, damping: 16 });
  const riseB = analyticalSpring(Math.max(0, sec - 0.35), { stiffness: 100, damping: 15 });
  const craneYaw = interpolate(t, [0, 1], [-0.45, 0.25], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const craneElev = interpolate(t, [0, 1], [-0.4, -1.35], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  const cityBlocks: Array<[number, number, number]> = useMemo(
    () => [
      [-2.2, 0.55, -1.2],
      [-1.4, 0.85, -0.8],
      [-1.9, 0.45, 0.7],
      [1.8, 0.75, -1.1],
      [2.3, 0.5, 0.4],
      [1.5, 0.9, 0.9],
      [-0.8, 0.65, -1.6],
      [0.6, 0.7, -1.5],
    ],
    [],
  );

  const heroH = Math.max(0.05, riseB * 4.2);
  const sideH = Math.max(0.05, riseA * 1.45);

  return (
    <group position={[0, craneElev, 0]} rotation={[0.16, craneYaw, 0]}>
      {/* Urban city reference blocks */}
      {cityBlocks.map(([bx, bh, bz], idx) => (
        <mesh key={idx} position={[bx, bh * 0.5, bz]}>
          <boxGeometry args={[0.52, bh, 0.52]} />
          <meshStandardMaterial color="#94A3B8" map={concreteTex || undefined} roughness={0.78} />
        </mesh>
      ))}
      {/* Small $1M baseline stack */}
      <RoundedBevelBox args={[0.45, sideH, 0.45]} radius={0.03} position={[-0.75, sideH * 0.5, 0.2]}>
        <meshStandardMaterial color="#D97706" roughness={0.4} metalness={0.35} />
      </RoundedBevelBox>
      {/* Towering $1B golden skyscraper monolith */}
      <RoundedBevelBox args={[0.92, heroH, 0.92]} radius={0.04} position={[0.35, heroH * 0.5, 0.1]}>
        <meshStandardMaterial color="#F59E0B" emissive="#B45309" emissiveIntensity={0.22} roughness={0.32} metalness={0.55} />
      </RoundedBevelBox>
    </group>
  );
};

export const CityScaleCubes3D: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const preset = beat.visualData?.worldPreset || "sunlit-concrete";
  const statVal = beat.visualData?.statValue || "$1 BILLION";
  const statLab = beat.visualData?.statLabel || "CITY-SCALE COMPARISON";

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <PhysicalWorld3D
        preset={preset}
        cameraPos={[0, 2.8, 7.2]}
        fov={38}
        lensCombo={beat.visualData?.lensCombo}
        showFloor
        splatPath={beat.visualData?.splatPath}
        realismProfile={beat.visualData?.realismProfile}
        toneMapping={beat.visualData?.toneMapping}
        enablePostFx={beat.visualData?.enablePostFx}
        enableN8ao={beat.visualData?.enableN8ao}
        enableDof={beat.visualData?.enableDof}
      >
        <CityScaleInner beatFrames={beatFrames} fps={fps} />
      </PhysicalWorld3D>

      <div
        style={{
          position: "absolute",
          top: isVertical ? 92 : 42,
          left: isVertical ? 54 : 56,
          backgroundColor: "#FBF8F0",
          border: "2px solid #14110E",
          boxShadow: "6px 6px 0 #14110E",
          padding: isVertical ? "16px 22px" : "12px 18px",
          zIndex: 15,
        }}
      >
        <HinglishText text={statLab} sizePx={isVertical ? 20 : 15} variant="mono" weight={800} color="#C8321A" />
        <div style={{ marginTop: 4 }}>
          <HinglishText text={statVal} sizePx={isVertical ? 58 : 48} variant="display" weight={900} color={palette.ink || "#14110E"} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
