import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

export const SplitEvidencePresenter: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const p = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);

  return (
    <AbsoluteFill>
      {/* Evidence specimen plate positioned opposite TalkingHostRig (SPLIT_EVIDENCE) */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? Math.round(height * 0.48) : 90,
          right: isVertical ? 72 : 64,
          left: isVertical ? 72 : Math.round(width * 0.44),
          backgroundColor: palette.sheet,
          border: `2px solid ${palette.ink}`,
          boxShadow: `8px 8px 0 ${palette.ink}`,
          padding: isVertical ? 32 : 38,
          transform: `translate3d(${Math.round((1 - p) * 60)}px, 0, 0)`,
          opacity: p,
        }}
      >
        <HinglishText text="PRIMARY EXHIBIT SHEET" sizePx={20} variant="mono" color={palette.accent} />
        <div style={{ marginTop: 12 }}>
          <HinglishText
            text={beat.typography?.headline || "SIDE-BY-SIDE PROOF"}
            sizePx={isVertical ? 70 : 54}
            variant="display"
            color={palette.ink}
          />
        </div>
        {beat.visualData?.statValue && (
          <div style={{ marginTop: 16, padding: "12px 18px", backgroundColor: palette.ink, display: "inline-block" }}>
            <HinglishText text={beat.visualData.statValue} sizePx={isVertical ? 48 : 38} variant="mono" color="#FBF8F0" />
          </div>
        )}
        {beat.visualData?.caption && (
          <div style={{ marginTop: 18 }}>
            <HinglishText text={beat.visualData.caption} sizePx={isVertical ? 38 : 26} variant="body" weight={600} color={palette.ink} />
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
