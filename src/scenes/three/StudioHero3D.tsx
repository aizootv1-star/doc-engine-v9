import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../../core/HinglishTypography";
import { PhysicalWorld3D } from "../../core/PhysicalWorld3D";
import { getCurveProgress } from "../../core/motionCurves.v9";
import type { SceneModuleProps } from "../sceneTypes";

const StudioProductInner: React.FC<{
  shapePreset: string;
  accentHex: string;
  dangerHex: string;
  beatFrames: number;
  fps: number;
}> = ({ shapePreset, accentHex, dangerHex, beatFrames, fps }) => {
  const frame = useCurrentFrame();
  const enter = getCurveProgress(frame, fps, "POP_OVER", 18, 0);
  const t = Math.min(1, frame / Math.max(1, beatFrames));
  const spinY = interpolate(t, [0, 1], [-0.85, 1.35], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const hoverY = Math.sin((frame / Math.max(1, fps)) * 2.2) * 0.14;
  const ringRot = (frame / Math.max(1, fps)) * 0.7;

  return (
    <group position={[0, hoverY, 0]} scale={Math.max(0.2, Math.min(1.12, enter))}>
      {/* Studio Pedestal Ring */}
      <mesh position={[0, -1.15, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.35, 1.55, 48]} />
        <meshBasicMaterial color={accentHex} transparent opacity={0.6} />
      </mesh>
      <mesh position={[0, -1.22, 0]}>
        <cylinderGeometry args={[1.6, 1.85, 0.12, 48]} />
        <meshStandardMaterial color="#1E293B" roughness={0.35} metalness={0.8} />
      </mesh>

      {/* Main Sculptural Hero Object */}
      <group rotation={[0.26, spinY, 0.08]}>
        {shapePreset === "wafer" ? (
          <>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[1.25, 1.25, 0.1, 48]} />
              <meshStandardMaterial color="#38BDF8" roughness={0.14} metalness={0.92} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.06]}>
              <boxGeometry args={[1.3, 1.3, 0.03]} />
              <meshStandardMaterial color={accentHex} roughness={0.22} metalness={0.88} />
            </mesh>
          </>
        ) : shapePreset === "orb" ? (
          <>
            <mesh>
              <sphereGeometry args={[0.92, 36, 28]} />
              <meshStandardMaterial color="#F8FAFC" roughness={0.16} metalness={0.86} />
            </mesh>
            <mesh rotation={[0.5, ringRot, 0.2]}>
              <torusGeometry args={[1.38, 0.045, 14, 64]} />
              <meshStandardMaterial color={dangerHex} roughness={0.2} metalness={0.9} />
            </mesh>
          </>
        ) : shapePreset === "monolith" ? (
          <>
            <mesh>
              <boxGeometry args={[1.1, 2.0, 0.28]} />
              <meshStandardMaterial color="#0F172A" roughness={0.18} metalness={0.88} />
            </mesh>
            <mesh position={[0, 0.15, 0.155]}>
              <planeGeometry args={[0.88, 1.48]} />
              <meshBasicMaterial color={accentHex} />
            </mesh>
          </>
        ) : shapePreset === "chassis" ? (
          <>
            <mesh>
              <boxGeometry args={[2.1, 0.95, 1.2]} />
              <meshStandardMaterial color="#334155" roughness={0.25} metalness={0.86} />
            </mesh>
            <mesh position={[0, 0.52, 0]}>
              <boxGeometry args={[1.45, 0.12, 0.85]} />
              <meshStandardMaterial color={dangerHex} roughness={0.2} metalness={0.85} />
            </mesh>
          </>
        ) : (
          /* Default: Faceted Studio Prism */
          <>
            <mesh>
              <octahedronGeometry args={[1.05, 0]} />
              <meshStandardMaterial color="#E2E8F0" roughness={0.12} metalness={0.94} />
            </mesh>
            <mesh rotation={[0.7, ringRot, 0.35]}>
              <torusGeometry args={[1.5, 0.035, 12, 60]} />
              <meshStandardMaterial color={accentHex} roughness={0.2} metalness={0.85} />
            </mesh>
          </>
        )}
      </group>
    </group>
  );
};

export const StudioHero3D: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const shapePreset = beat.visualData?.heroShapePreset || "prism";
  const stamp = beat.visualData?.stampText || `STUDIO 3D // ${shapePreset.toUpperCase()}`;
  const headline = beat.typography?.headline || beat.visualData?.statValue || "PRECISION CORE";

  return (
    <AbsoluteFill style={{ backgroundColor: palette.carbonBg, overflow: "hidden" }}>
      <PhysicalWorld3D
        preset={beat.visualData?.worldPreset || "noir-maquette"}
        cameraPos={[0, 0.9, 5.4]}
        fov={34}
        lensCombo={beat.visualData?.lensCombo}
        showFloor={false}
      >
        <StudioProductInner
          shapePreset={shapePreset}
          accentHex={palette.accent}
          dangerHex={palette.danger}
          beatFrames={beatFrames}
          fps={fps}
        />
      </PhysicalWorld3D>

      <div
        style={{
          position: "absolute",
          top: isVertical ? 90 : 44,
          left: isVertical ? 48 : 56,
          maxWidth: isVertical ? width - 96 : Math.round(width * 0.46),
          backgroundColor: "rgba(15, 23, 42, 0.85)",
          borderLeft: `5px solid ${palette.accent}`,
          padding: isVertical ? "14px 20px" : "12px 20px",
          zIndex: 14,
        }}
      >
        <HinglishText text={stamp} sizePx={isVertical ? 16 : 13} variant="mono" weight={800} color="#93C5FD" />
        <div style={{ marginTop: 4 }}>
          <HinglishText text={headline} sizePx={isVertical ? 44 : 36} variant="display" weight={900} color="#F8FAFC" />
        </div>
      </div>
    </AbsoluteFill>
  );
};
