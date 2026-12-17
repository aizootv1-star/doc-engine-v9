import React from "react";
import { AbsoluteFill, OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import { TalkingHostRig } from "../host/TalkingHostRig";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Fireship / Immy-style Split Talking-Head Module:
 * - 16:9: 55% left animated B-roll / evidence / code card + 45% right calm static-framed speaker.
 * - 9:16: Top animated visual slot + lower clean host bay, reserving >= 260px bottom caption safety.
 * - Notice zero erratic handheld shake on the talking head box!
 */
export const SplitTalkingHead: React.FC<SceneModuleProps> = ({ beat, palette, globalFrame, voRig }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const enter = getCurveProgress(frame, fps, "SNAP_SETTLE", 14, 0);

  const stamp = beat.visualData?.stampText || "HOST ANALYSIS // SPLIT";
  const headline = beat.typography?.headline || beat.visualData?.statValue || "KEY BREAKDOWN";
  const items = beat.visualData?.items || [];
  const videoBroll = beat.visualData?.videoBrollPath || beat.visualData?.sourceClipPath;

  const evidencePane = (
    <div
      style={{
        flex: isVertical ? "0 0 46%" : "0 0 56%",
        backgroundColor: palette.sheet,
        border: `2px solid ${palette.ink}`,
        boxShadow: `8px 8px 0 ${palette.ink}`,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: videoBroll ? 0 : isVertical ? "18px 20px" : "24px 28px",
        position: "relative",
        transform: `translate3d(${Math.round((1 - Math.min(1, enter)) * -24)}px, 0, 0)`,
        opacity: Math.min(1, enter * 1.2),
      }}
    >
      {videoBroll ? (
        <OffthreadVideo
          src={staticFile(videoBroll)}
          muted
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        <>
          <div>
            <HinglishText text={stamp} sizePx={isVertical ? 16 : 14} variant="mono" weight={800} color={palette.danger} />
            <div style={{ marginTop: 6 }}>
              <HinglishText text={headline} sizePx={isVertical ? 38 : 34} variant="display" weight={900} color={palette.ink} />
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 14 }}>
            {(items.length ? items.slice(0, 4) : [
              { label: "PRIMARY SIGNAL", value: beat.visualData?.statLabel || "VERIFIED", highlight: true },
              { label: "CAPTION", value: beat.visualData?.caption || "DIRECT IMPACT", highlight: false },
            ]).map((row, idx) => {
              const rowEnter = getCurveProgress(frame, fps, "SOFT_LAND", 12, 4 + idx * 4);
              return (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "10px 14px",
                    backgroundColor: row.highlight ? palette.danger : palette.bg,
                    border: `2px solid ${palette.ink}`,
                    opacity: rowEnter,
                    transform: `translate3d(0, ${Math.round((1 - rowEnter) * 12)}px, 0)`,
                  }}
                >
                  <HinglishText
                    text={row.label}
                    sizePx={isVertical ? 16 : 14}
                    variant="mono"
                    weight={800}
                    color={row.highlight ? "#FBF8F0" : palette.accent}
                  />
                  <HinglishText
                    text={row.value}
                    sizePx={isVertical ? 22 : 20}
                    variant="display"
                    weight={900}
                    color={row.highlight ? "#FBF8F0" : palette.ink}
                  />
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.bg,
        padding: isVertical ? "88px 48px 280px" : "46px 56px 118px",
        display: "flex",
        flexDirection: isVertical ? "column" : "row",
        gap: isVertical ? 20 : 28,
        overflow: "hidden",
      }}
    >
      {evidencePane}

      {/* Clean Calm Static Speaker Frame (ZERO camera jitter on face!) */}
      <div
        style={{
          flex: 1,
          backgroundColor: palette.carbonBg,
          border: `2px solid ${palette.ink}`,
          boxShadow: `8px 8px 0 ${palette.ink}`,
          position: "relative",
          overflow: "hidden",
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
        }}
      >
        <TalkingHostRig
          mode="DESK_HERO"
          pose={beat.hostPose || "neutral_explain"}
          globalFrame={globalFrame}
          voRig={voRig}
          accentColor={palette.danger}
          sceneAmbientHex={palette.accent}
          fillParent
        />
      </div>
    </AbsoluteFill>
  );
};
