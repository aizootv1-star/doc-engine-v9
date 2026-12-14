import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Moody Venetian-Gobo Crude Pressure Desk (`V19/V13` craft):
 * - Archival oil/maritime photographic texture underneath + sweeping warm tungsten Venetian-blind gobo light!
 * - Rotating dial gauge swinging into red alert zone + pipeline stop.
 */
export const GoboDarkDesk: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const p = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);

  const needleAngle = interpolate(frame, [4, Math.min(36, beatFrames - 6)], [-65, 58], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.back(1.4)),
  });
  const pipelineDash = -(frame * 3);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.carbonBg,
        padding: isVertical ? "120px 64px 300px" : "60px 90px 120px",
        display: "flex",
        flexDirection: isVertical ? "column" : "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 36,
      }}
    >
      {/* Full-color illustrated Supertanker & Offshore Refinery at Dusk (V19 textured depth) */}
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <Img
          src={staticFile("assets/host/scene_crude_tanker_noir.jpg")}
          style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${(1.03 + frame * 0.0018).toFixed(4)}) translate3d(${(-frame * 0.35).toFixed(1)}px, 0, 0)` }}
        />
        <AbsoluteFill
          style={{
            background: "linear-gradient(90deg, rgba(17,18,21,0.52) 0%, rgba(17,18,21,0.28) 45%, rgba(17,18,21,0.82) 100%)",
          }}
        />
      </AbsoluteFill>

      {/* Subtle sweeping warm tungsten Venetian-blind gobo light beams */}
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          backgroundImage:
            "repeating-linear-gradient(-22deg, rgba(255,205,130,0.09) 0px, rgba(255,205,130,0.09) 36px, rgba(0,0,0,0.28) 36px, rgba(0,0,0,0.28) 78px)",
          transform: `translate3d(${Math.round(frame * 0.65)}px, 0, 0)`,
        }}
      />

      {/* Left: Animated Industrial Crude Pressure Gauge */}
      <div
        style={{
          position: "relative",
          flex: isVertical ? "0 0 auto" : "0 0 42%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          transform: `scale(${(0.9 + p * 0.1).toFixed(4)})`,
        }}
      >
        <svg viewBox="0 0 340 260" style={{ width: isVertical ? 360 : 440, height: "auto" }}>
          {/* Gauge arc */}
          <path d="M40 200 A130 130 0 0 1 300 200" fill="none" stroke="#334155" strokeWidth="28" strokeLinecap="round" />
          <path d="M210 78 A130 130 0 0 1 300 200" fill="none" stroke="#EF4444" strokeWidth="28" strokeLinecap="round" />
          {/* Animated Oil Barrel */}
          <rect x="132" y="198" width="76" height="58" rx="6" fill="#B45309" stroke="#FBF8F0" strokeWidth="3" />
          <line x1="132" y1="216" x2="208" y2="216" stroke="#14110E" strokeWidth="3" />
          <line x1="132" y1="238" x2="208" y2="238" stroke="#14110E" strokeWidth="3" />
          {/* Animated Needle */}
          <g transform={`translate(170 198) rotate(${needleAngle.toFixed(1)})`}>
            <polygon points="-7,0 0,-112 7,0" fill="#FDE047" stroke="#14110E" strokeWidth="2.5" />
            <circle cx="0" cy="0" r="14" fill="#FBF8F0" stroke="#14110E" strokeWidth="3" />
          </g>
        </svg>
      </div>

      {/* Right: Classified Callout + Flowing Pipeline Graphic */}
      <div
        style={{
          position: "relative",
          flex: isVertical ? "0 0 auto" : "1 1 54%",
          backgroundColor: "#1B1917",
          border: `3px solid ${palette.danger}`,
          boxShadow: `10px 10px 0 ${palette.danger}`,
          padding: isVertical ? 32 : 40,
          opacity: p,
        }}
      >
        <HinglishText text="CRUDE CHOKEPOINT // CRITICAL" sizePx={20} variant="mono" color={palette.danger} />
        <div style={{ marginTop: 10 }}>
          <HinglishText
            text={beat.typography?.headline || "40% CRUDE ROUTE"}
            sizePx={isVertical ? 78 : 64}
            variant="display"
            color="#FBF8F0"
          />
        </div>
        {beat.visualData?.caption && (
          <div style={{ marginTop: 14 }}>
            <HinglishText text={beat.visualData.caption} sizePx={isVertical ? 38 : 28} variant="body" color="#E2E8F0" />
          </div>
        )}
        {/* Animated Pipeline Flow Line */}
        <svg viewBox="0 0 600 44" style={{ width: "100%", height: 36, marginTop: 18 }}>
          <line x1="0" y1="22" x2="600" y2="22" stroke="#334155" strokeWidth="14" strokeLinecap="round" />
          <line
            x1="0"
            y1="22"
            x2="600"
            y2="22"
            stroke="#EF4444"
            strokeWidth="6"
            strokeDasharray="18 14"
            strokeDashoffset={pipelineDash}
          />
        </svg>
      </div>
    </AbsoluteFill>
  );
};
