import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

function parseNumericValue(raw: string): number {
  const m = raw.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  return m ? parseFloat(m[0]) : 50;
}

/**
 * Animated Bar Chart Race / Data Comparison Stage (inspired by MIT iart-ai/motion-skills & video-shotcraft):
 * - Deterministic value interpolation per bar/card (`tabular-nums`, crisp 2px borders, zero blur).
 */
export const ChartDataRaceStage: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));

  const growP = interpolate(frame, [4, Math.max(20, beatFrames - 8)], [0.08, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const enter = getCurveProgress(frame, fps, "SNAP_SETTLE", 14, 0);

  const stamp = beat.visualData?.stampText || "DATA RACE // VERIFIED";
  const headline = beat.typography?.headline || beat.visualData?.statValue || "SCALE COMPARISON";
  const rawItems = beat.visualData?.items?.length
    ? beat.visualData.items.slice(0, 5)
    : [
        { label: "PRIMARY", value: "92%", highlight: true },
        { label: "SECONDARY", value: "48%", highlight: false },
        { label: "BASELINE", value: "19%", highlight: false },
      ];

  const nums = rawItems.map((it) => Math.max(1, parseNumericValue(it.value)));
  const maxVal = Math.max(...nums, 1);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.bg,
        padding: isVertical ? "88px 48px 280px" : "48px 64px 124px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          backgroundColor: palette.sheet,
          border: `2px solid ${palette.ink}`,
          boxShadow: `6px 6px 0 ${palette.ink}`,
          padding: isVertical ? "14px 18px" : "12px 22px",
          maxWidth: isVertical ? "100%" : "68%",
          opacity: Math.min(1, enter),
        }}
      >
        <HinglishText text={stamp} sizePx={isVertical ? 16 : 13} variant="mono" weight={800} color={palette.danger} />
        <div style={{ marginTop: 4 }}>
          <HinglishText text={headline} sizePx={isVertical ? 42 : 34} variant="display" weight={900} color={palette.ink} />
        </div>
      </div>

      <div
        style={{
          flex: 1,
          marginTop: 22,
          backgroundColor: palette.sheet,
          border: `2px solid ${palette.ink}`,
          boxShadow: `8px 8px 0 ${palette.ink}`,
          padding: isVertical ? "22px 20px" : "26px 32px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-around",
          gap: 14,
        }}
      >
        {rawItems.map((item, idx) => {
          const targetNum = nums[idx];
          const barEnter = getCurveProgress(frame, fps, "POP_OVER", 14, idx * 3);
          const curPct = (targetNum / maxVal) * 100 * growP * Math.min(1.06, barEnter);
          const animatedNum = Math.round(targetNum * growP);
          const displaySuffix = item.value.replace(/^[^0-9.-]*/, "").replace(/-?\d+(?:\.\d+)?/, "");
          const displayPrefix = item.value.match(/^[^0-9.-]*/)?.[0] || "";
          return (
            <div key={idx} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <HinglishText text={item.label} sizePx={isVertical ? 22 : 18} variant="mono" weight={800} color={palette.ink} />
                <HinglishText
                  text={`${displayPrefix}${animatedNum}${displaySuffix}`}
                  sizePx={isVertical ? 28 : 24}
                  variant="display"
                  weight={900}
                  color={item.highlight ? palette.danger : palette.accent}
                />
              </div>
              <div
                style={{
                  width: "100%",
                  height: isVertical ? 30 : 28,
                  backgroundColor: palette.bg,
                  border: `2px solid ${palette.ink}`,
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${Math.max(4, Math.min(100, curPct)).toFixed(1)}%`,
                    height: "100%",
                    backgroundColor: item.highlight ? palette.danger : palette.accent,
                    borderRight: `2px solid ${palette.ink}`,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
