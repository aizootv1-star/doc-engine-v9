import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { RoughHighlighter } from "../core/RoughHighlighter";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Thermal POS Audit Receipt + Animated Fleet Ship Grid (`127 -> 257` lines multiplying live!).
 */
export const ThermalReceiptPrinter: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const roll = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);

  const items = beat.visualData?.items?.length
    ? beat.visualData.items
    : [
        { label: "REPORTED SHARE", value: beat.visualData?.statValue || "DATA", highlight: true },
        { label: "PRIMARY RECORD", value: beat.claimRefs?.[0] || "C01", highlight: false },
      ];

  // Animated fleet multiplier showing 5 -> 12 ships scaling visually
  const shipProg = Math.min(1, frame / Math.max(20, beatFrames * 0.65));
  const visibleShips = Math.max(2, Math.round(2 + shipProg * 10));

  return (
    <AbsoluteFill
      style={{
        padding: isVertical ? "110px 64px 300px" : "60px 80px 120px",
        display: "flex",
        flexDirection: isVertical ? "column" : "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 32,
      }}
    >
      {/* Left: Animated Multiplying Container Ships Grid */}
      <div
        style={{
          flex: isVertical ? "0 0 auto" : "0 0 38%",
          backgroundColor: "#0D2C3D",
          border: `3px solid ${palette.ink}`,
          boxShadow: `8px 8px 0 ${palette.ink}`,
          padding: 26,
        }}
      >
        <HinglishText text="EAST HORMUZ VESSEL SURGE" sizePx={18} variant="mono" color="#38BDF8" />
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: 14,
            marginTop: 18,
          }}
        >
          {Array.from({ length: 12 }).map((_, idx) => {
            const active = idx < visibleShips;
            const bob = active ? Math.sin((frame + idx * 7) * 0.14) * 3 : 0;
            return (
              <svg
                key={idx}
                viewBox="0 0 64 36"
                style={{
                  width: "100%",
                  opacity: active ? 1 : 0.14,
                  transform: `translateY(${bob.toFixed(1)}px) scale(${active ? 1 : 0.8})`,
                }}
              >
                <polygon points="4,22 60,22 52,32 10,32" fill="#C8321A" stroke="#FBF8F0" strokeWidth="1.5" />
                <rect x="14" y="10" width="16" height="12" fill="#FDE047" stroke="#14110E" strokeWidth="1.2" />
                <rect x="32" y="13" width="16" height="9" fill="#38BDF8" stroke="#14110E" strokeWidth="1.2" />
              </svg>
            );
          })}
        </div>
        <div style={{ marginTop: 14 }}>
          <HinglishText text="127 -> 257 SERVICES" sizePx={24} variant="mono" weight={700} color="#FBF8F0" />
        </div>
      </div>

      {/* Right: Rolling Perforated Audit Receipt */}
      <div
        style={{
          flex: isVertical ? "0 0 auto" : "1 1 56%",
          backgroundColor: "#FBF8F0",
          border: `2.5px solid ${palette.ink}`,
          borderTop: `10px dashed ${palette.ink}`,
          boxShadow: `8px 8px 0 ${palette.ink}`,
          padding: isVertical ? 30 : 38,
          transform: `translate3d(0, ${Math.round((1 - roll) * 80)}px, 0)`,
          opacity: Math.min(1, roll * 1.4),
        }}
      >
        <div style={{ borderBottom: `2px dashed ${palette.ink}`, paddingBottom: 14, marginBottom: 18 }}>
          <HinglishText text="AUDIT RECEIPT // LEDGER LOG" sizePx={18} variant="mono" color={palette.accent} />
          <HinglishText
            text={beat.typography?.headline || "FINANCIAL TRAIL"}
            sizePx={isVertical ? 58 : 48}
            variant="display"
            color={palette.ink}
          />
          <RoughHighlighter width={280} height={16} kind="underline" color={palette.danger} startFrame={12} />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {items.map((row, idx) => {
            const rowP = getCurveProgress(frame, fps, "LINEAR_TICK", 10, idx * 8);
            return (
              <div
                key={idx}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  opacity: rowP,
                  padding: "10px 14px",
                  backgroundColor: row.highlight ? "rgba(200,50,26,0.12)" : "transparent",
                  borderLeft: row.highlight ? `6px solid ${palette.danger}` : "6px solid transparent",
                }}
              >
                <HinglishText text={row.label} sizePx={isVertical ? 32 : 23} variant="mono" color={palette.ink} />
                <HinglishText
                  text={row.value}
                  sizePx={isVertical ? 38 : 28}
                  variant="mono"
                  weight={700}
                  color={row.highlight ? palette.danger : palette.ink}
                />
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};
