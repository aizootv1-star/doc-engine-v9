import React from "react";
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress, stepped12FpsWave } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

export const TornStripUnroll: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const enter = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);
  const stampP = getCurveProgress(frame, fps, "STAMP_DECEL", 12, 8);
  const wobble = stepped12FpsWave(frame, fps, 1.4);

  const headline = beat.typography?.headline || "ARCHIVE FILE";
  const caption = beat.visualData?.caption || "";
  const stamp = beat.visualData?.stampText || "VERIFIED EXHIBIT";

  return (
    <AbsoluteFill
      style={{
        padding: isVertical ? "140px 72px 320px" : "80px 110px 140px",
        display: "flex",
        flexDirection: isVertical ? "column" : "row",
        gap: 36,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {/* Archival photo card or graphic newspaper strip */}
      <div
        style={{
          flex: isVertical ? "0 0 auto" : "1 1 56%",
          width: isVertical ? "100%" : undefined,
          backgroundColor: palette.sheet,
          border: `2px solid ${palette.ink}`,
          boxShadow: `8px 8px 0 ${palette.ink}`,
          padding: isVertical ? 28 : 36,
          clipPath: `inset(0 ${Math.round((1 - enter) * 100)}% 0 0)`,
          transform: `rotate(${(-1.2 + wobble * 0.25).toFixed(2)}deg)`,
          position: "relative",
        }}
      >
        <div
          style={{
            height: 8,
            width: `${Math.round(enter * 100)}%`,
            backgroundColor: palette.danger,
            marginBottom: 18,
          }}
        />
        <HinglishText
          text={headline}
          sizePx={isVertical ? 84 : 64}
          variant="display"
          color={palette.ink}
        />
        {caption && (
          <div style={{ marginTop: 18 }}>
            <HinglishText text={caption} sizePx={isVertical ? 44 : 28} variant="body" weight={600} color={palette.ink} />
          </div>
        )}
        {beat.visualData?.bgImagePath && (
          <div style={{ marginTop: 22, overflow: "hidden", border: `1.5px solid ${palette.ink}`, maxHeight: isVertical ? 360 : 280 }}>
            <Img
              src={staticFile(beat.visualData.bgImagePath)}
              style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${(1.0 + frame * 0.0015).toFixed(4)})` }}
            />
          </div>
        )}
        {/* Ink stamp slam */}
        <div
          style={{
            position: "absolute",
            right: 26,
            bottom: 22,
            border: `4px solid ${palette.danger}`,
            padding: "6px 14px",
            transform: `rotate(-8deg) scale(${(1.6 - stampP * 0.6).toFixed(3)})`,
            opacity: stampP,
            backgroundColor: "rgba(251, 248, 240, 0.92)",
          }}
        >
          <HinglishText text={stamp} sizePx={22} variant="mono" weight={700} color={palette.danger} />
        </div>
      </div>

      {beat.visualData?.statValue && (
        <div
          style={{
            flex: isVertical ? "0 0 auto" : "0 0 34%",
            width: isVertical ? "100%" : undefined,
            backgroundColor: palette.accent,
            border: `2px solid ${palette.ink}`,
            boxShadow: `6px 6px 0 ${palette.ink}`,
            padding: 28,
            transform: `translate3d(0, ${Math.round((1 - enter) * 40)}px, 0)`,
          }}
        >
          <HinglishText text={beat.visualData.statValue} sizePx={isVertical ? 76 : 62} variant="display" color="#FBF8F0" />
          <HinglishText text={beat.visualData.statLabel || "VERIFIED FIGURE"} sizePx={22} variant="mono" color="#F3EDE0" />
        </div>
      )}
    </AbsoluteFill>
  );
};
