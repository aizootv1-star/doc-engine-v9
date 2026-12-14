import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

function buildGearPath(cx: number, cy: number, rOuter: number, rInner: number, teeth: number): string {
  const pts: string[] = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.28;
    const a2 = a0 + step * 0.5;
    const a3 = a0 + step * 0.78;
    pts.push(
      `${i === 0 ? "M" : "L"}${(cx + Math.cos(a0) * rOuter).toFixed(1)},${(cy + Math.sin(a0) * rOuter).toFixed(1)}`,
      `L${(cx + Math.cos(a1) * rOuter).toFixed(1)},${(cy + Math.sin(a1) * rOuter).toFixed(1)}`,
      `L${(cx + Math.cos(a2) * rInner).toFixed(1)},${(cy + Math.sin(a2) * rInner).toFixed(1)}`,
      `L${(cx + Math.cos(a3) * rInner).toFixed(1)},${(cy + Math.sin(a3) * rInner).toFixed(1)}`,
    );
  }
  return pts.join(" ") + " Z";
}

/**
 * Mechanical X-Ray Supply Chain Lock (`PolarityFlipXRay`):
 * - Rotating interlocking supply chain gears suddenly JAM & FREEZE when red padlock chain snaps shut!
 */
export const PolarityFlipXRay: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const wipe = getCurveProgress(frame, fps, "WHIP_PAN", Math.min(14, beat.enterFrames), 0);

  // Gears spin cleanly for first 45%, then freeze abruptly as heavy red lock clamps down
  const jamFrame = Math.round(beatFrames * 0.44);
  const spinDeg = Math.min(frame, jamFrame) * 3.2;
  const lockDrop = getCurveProgress(frame, fps, "SPRING_SLAM", 14, jamFrame - 4);
  const isJammed = frame >= jamFrame;

  const g1 = buildGearPath(0, 0, 74, 58, 12);
  const g2 = buildGearPath(0, 0, 56, 44, 10);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.carbonBg,
        clipPath: `inset(0 0 ${Math.round((1 - wipe) * 100)}% 0)`,
        padding: isVertical ? "110px 64px 300px" : "56px 90px 120px",
        display: "flex",
        flexDirection: isVertical ? "column" : "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 32,
      }}
    >
      {/* Animated Mechanical Gears + Dropping Padlock Lock */}
      <div
        style={{
          flex: isVertical ? "0 0 auto" : "0 0 44%",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          position: "relative",
        }}
      >
        <svg viewBox="0 0 380 300" style={{ width: isVertical ? 380 : 480, height: "auto" }}>
          <g transform={`translate(135 160) rotate(${spinDeg.toFixed(1)})`}>
            <path d={g1} fill={isJammed ? "#7F1D1D" : "#1E293B"} stroke="#38BDF8" strokeWidth="3.5" />
            <circle cx="0" cy="0" r="22" fill="#111215" stroke="#38BDF8" strokeWidth="3" />
          </g>
          <g transform={`translate(250 110) rotate(${(-spinDeg * 1.2).toFixed(1)})`}>
            <path d={g2} fill={isJammed ? "#7F1D1D" : "#1E293B"} stroke="#EF4444" strokeWidth="3.5" />
            <circle cx="0" cy="0" r="16" fill="#111215" stroke="#EF4444" strokeWidth="3" />
          </g>
          {/* Heavy Padlock clamping both gears */}
          <g transform={`translate(190 ${Math.round(-120 + lockDrop * 245)})`}>
            <path d="M-26 0 V-26 A26 26 0 0 1 26 -26 V0" fill="none" stroke="#F8FAFC" strokeWidth="10" strokeLinecap="round" />
            <rect x="-42" y="0" width="84" height="68" rx="10" fill="#EF4444" stroke="#14110E" strokeWidth="4" />
            <circle cx="0" cy="28" r="9" fill="#14110E" />
          </g>
        </svg>
      </div>

      {/* Right: X-Ray Status Box */}
      <div
        style={{
          flex: isVertical ? "0 0 auto" : "1 1 52%",
          border: `3px solid ${palette.danger}`,
          padding: isVertical ? 32 : 40,
          backgroundColor: "#181A20",
          boxShadow: `10px 10px 0 ${palette.danger}`,
        }}
      >
        <HinglishText text={isJammed ? "SYSTEM STATUS: LOCKED" : "X-RAY SUPPLY CHAIN"} sizePx={20} variant="mono" color={palette.danger} />
        <div style={{ marginTop: 12 }}>
          <HinglishText
            text={beat.typography?.headline || "SYSTEM FROZEN"}
            sizePx={isVertical ? 80 : 62}
            variant="display"
            color="#FBF8F0"
          />
        </div>
        {beat.visualData?.caption && (
          <div style={{ marginTop: 16 }}>
            <HinglishText text={beat.visualData.caption} sizePx={isVertical ? 40 : 28} variant="body" weight={600} color="#E7E1D3" />
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
