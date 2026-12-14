import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

export const ThermalReceiptPrinter: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const roll = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);

  const items = beat.visualData?.items?.length
    ? beat.visualData.items
    : [
        { label: "REPORTED SHARE", value: beat.visualData?.statValue || "DATA", highlight: true },
        { label: "PRIMARY RECORD", value: beat.claimRefs?.[0] || "C01", highlight: false },
      ];

  return (
    <AbsoluteFill
      style={{
        padding: isVertical ? "120px 72px 300px" : "70px 120px 130px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          width: isVertical ? "100%" : Math.min(820, width * 0.56),
          backgroundColor: "#FBF8F0",
          border: `2px solid ${palette.ink}`,
          borderTop: `10px dashed ${palette.ink}`,
          boxShadow: `8px 8px 0 ${palette.ink}`,
          padding: isVertical ? 36 : 42,
          transform: `translate3d(0, ${Math.round((1 - roll) * 80)}px, 0)`,
          opacity: Math.min(1, roll * 1.4),
        }}
      >
        <div style={{ borderBottom: `2px dashed ${palette.ink}`, paddingBottom: 16, marginBottom: 20 }}>
          <HinglishText text="AUDIT RECEIPT // LEDGER LOG" sizePx={20} variant="mono" color={palette.accent} />
          <HinglishText
            text={beat.typography?.headline || "FINANCIAL TRAIL"}
            sizePx={isVertical ? 64 : 48}
            variant="display"
            color={palette.ink}
          />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {items.map((row, idx) => {
            const rowP = getCurveProgress(frame, fps, "LINEAR_TICK", 10, idx * 6);
            return (
              <div
                key={idx}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  opacity: rowP,
                  padding: "10px 14px",
                  backgroundColor: row.highlight ? "rgba(200,50,26,0.10)" : "transparent",
                  borderLeft: row.highlight ? `5px solid ${palette.danger}` : "5px solid transparent",
                }}
              >
                <HinglishText text={row.label} sizePx={isVertical ? 34 : 24} variant="mono" color={palette.ink} />
                <HinglishText
                  text={row.value}
                  sizePx={isVertical ? 40 : 28}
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
