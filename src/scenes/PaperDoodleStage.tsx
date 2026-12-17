import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { ProgressiveSketchCircle } from "../core/MotionPrimitives13";
import { analyticalSpring } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Pure `$0`-credit 2D Vector/Paper-Cut & Stick-Figure Explainer Stage
 * (`@alanbecker` Stickman + `@TEDEd` Paper-Cut + `@kurzgesagt` Cosmos hybrid).
 */
export const PaperDoodleStage: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const sec = frame / Math.max(1, fps);
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));

  const hillLift = analyticalSpring(sec, { stiffness: 140, damping: 18 });
  const prismP = interpolate(frame, [6, Math.min(beatFrames, 36)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const charX = interpolate(frame, [0, beatFrames], [width * 0.24, width * 0.36], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.sin),
  });
  const armWave = Math.sin(frame * 0.25) * 14;
  const stride = Math.sin(frame * 0.32) * 18;
  const headline = beat.typography?.headline || beat.visualData?.statValue || "CORE MECHANISM";
  const sub = beat.visualData?.statLabel || beat.visualData?.caption || "VECTOR EXPLAINER";

  return (
    <AbsoluteFill
      style={{
        background: "linear-gradient(180deg, #E8F1F5 0%, #F2EDE2 58%, #DDD4C1 100%)",
        overflow: "hidden",
      }}
    >
      {/* Layered Paper-Cut Rolling Hills (`@TEDEd` parallax shadows) */}
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      >
        <path
          d={`M 0 ${height * 0.72} Q ${width * 0.3} ${height * (0.62 - hillLift * 0.04)} ${width * 0.65} ${height * 0.7} T ${width} ${height * 0.66} L ${width} ${height} L 0 ${height} Z`}
          fill="#C5D5C5"
          stroke="#14110E"
          strokeWidth="2.5"
        />
        <path
          d={`M 0 ${height * 0.8} Q ${width * 0.45} ${height * 0.73} ${width} ${height * 0.82} L ${width} ${height} L 0 ${height} Z`}
          fill="#8FA98F"
          stroke="#14110E"
          strokeWidth="2.5"
        />

        {/* Animated Stick/Vector Character (`@alanbecker` kinetic simplicity) */}
        <g transform={`translate(${charX.toFixed(1)}, ${(height * (isVertical ? 0.62 : 0.66)).toFixed(1)})`}>
          <circle cx="0" cy="-96" r="24" fill="#F97316" stroke="#14110E" strokeWidth="5" />
          <line x1="0" y1="-72" x2="0" y2="-10" stroke="#14110E" strokeWidth="6" strokeLinecap="round" />
          {/* Arms */}
          <line x1="0" y1="-56" x2="-32" y2={-30 - armWave * 0.5} stroke="#14110E" strokeWidth="5" strokeLinecap="round" />
          <line x1="0" y1="-56" x2="48" y2={-66 + armWave} stroke="#14110E" strokeWidth="5" strokeLinecap="round" />
          {/* Legs */}
          <line x1="0" y1="-10" x2={-22 + stride} y2="34" stroke="#14110E" strokeWidth="5.5" strokeLinecap="round" />
          <line x1="0" y1="-10" x2={22 - stride} y2="34" stroke="#14110E" strokeWidth="5.5" strokeLinecap="round" />
        </g>

        {/* Dispersion / Optical Prism Beam (`@kurzgesagt` bold vector color bands) */}
        <g transform={`translate(${(width * 0.66).toFixed(1)}, ${(height * (isVertical ? 0.46 : 0.48)).toFixed(1)})`}>
          <polygon points="0,-68 -64,48 64,48" fill="#FBF8F0" stroke="#14110E" strokeWidth="4" />
          {["#EF4444", "#F59E0B", "#10B981", "#3B82F6"].map((col, idx) => (
            <line
              key={col}
              x1="28"
              y1={-12 + idx * 10}
              x2={28 + Math.round(prismP * (width * 0.25))}
              y2={-26 + idx * 24}
              stroke={col}
              strokeWidth="9"
              strokeLinecap="round"
            />
          ))}
        </g>
      </svg>

      {/* Progressive Marker Circle Accent */}
      <div
        style={{
          position: "absolute",
          left: Math.round(width * 0.66 - 110),
          top: Math.round(height * (isVertical ? 0.46 : 0.48) - 65),
          pointerEvents: "none",
        }}
      >
        <ProgressiveSketchCircle width={220} height={140} color={palette.danger || "#C8321A"} />
      </div>

      {/* Editorial Title Card */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? 96 : 48,
          left: isVertical ? 54 : 60,
          maxWidth: isVertical ? width - 108 : 680,
          backgroundColor: "#FBF8F0",
          border: "2px solid #14110E",
          boxShadow: "6px 6px 0 #14110E",
          padding: isVertical ? "18px 24px" : "14px 22px",
          zIndex: 15,
        }}
      >
        <HinglishText text={sub} sizePx={isVertical ? 20 : 15} variant="mono" weight={800} color="#C8321A" />
        <div style={{ marginTop: 4 }}>
          <HinglishText text={headline} sizePx={isVertical ? 54 : 44} variant="display" weight={900} color="#14110E" />
        </div>
      </div>
    </AbsoluteFill>
  );
};
