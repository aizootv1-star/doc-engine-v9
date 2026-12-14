import React from "react";
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { RoughHighlighter } from "../core/RoughHighlighter";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

export const DetectiveDeskHost: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const enter = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);
  const bgScale = 1.02 + (frame / beatFrames) * 0.05;
  const bgPath = beat.visualData?.bgCorkboardPath || beat.visualData?.bgImagePath;

  return (
    <AbsoluteFill>
      {/* Corkboard / investigation room backdrop with slow continuous push */}
      {bgPath && (
        <AbsoluteFill style={{ overflow: "hidden" }}>
          <Img
            src={staticFile(bgPath)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `scale(${bgScale.toFixed(4)})`,
            }}
          />
          <AbsoluteFill
            style={{
              background:
                "linear-gradient(180deg, rgba(17,18,21,0.38) 0%, rgba(17,18,21,0.08) 45%, rgba(17,18,21,0.52) 100%)",
            }}
          />
        </AbsoluteFill>
      )}

      {/* Pinned evidence sheet & stat plate behind desk + permanent TalkingHostRig */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? 110 : 54,
          left: isVertical ? 72 : 78,
          right: isVertical ? 72 : 78,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          opacity: enter,
          transform: `translate3d(0, ${Math.round((1 - enter) * -20)}px, 0)`,
        }}
      >
        <div
          style={{
            backgroundColor: palette.sheet,
            border: `2px solid ${palette.ink}`,
            boxShadow: `6px 6px 0 ${palette.ink}`,
            padding: isVertical ? "20px 26px" : "14px 22px",
            maxWidth: isVertical ? "100%" : "42%",
          }}
        >
          <HinglishText
            text={beat.typography?.headline || "CASE BRIEFING"}
            sizePx={isVertical ? 64 : 44}
            variant="display"
            color={palette.ink}
          />
          <RoughHighlighter width={isVertical ? 320 : 240} height={18} kind="underline" color={palette.danger} />
        </div>

        {!isVertical && beat.visualData?.statValue && (
          <div
            style={{
              backgroundColor: palette.carbonBg,
              border: `2px solid ${palette.ink}`,
              boxShadow: `6px 6px 0 ${palette.danger}`,
              padding: "16px 24px",
              maxWidth: "30%",
            }}
          >
            <HinglishText text={beat.visualData.statValue} sizePx={42} variant="display" color="#FBF8F0" />
            <HinglishText text={beat.visualData.statLabel || "VERIFIED EXHIBIT"} sizePx={18} variant="mono" color="#F3EDE0" />
          </div>
        )}
      </div>

      {/* Physical oak desk ledge at bottom IN FRONT of TalkingHostRig torso */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: isVertical ? 235 : 0,
          height: isVertical ? 68 : 96,
          backgroundColor: "#6B4226",
          borderTop: `4px solid ${palette.ink}`,
          zIndex: 28,
        }}
      />
    </AbsoluteFill>
  );
};
