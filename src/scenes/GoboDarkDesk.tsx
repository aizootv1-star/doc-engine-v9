import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

export const GoboDarkDesk: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const p = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.carbonBg,
        padding: isVertical ? "140px 72px 300px" : "80px 120px 140px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {/* Venetian-blind gobo shadow bars */}
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          backgroundImage:
            "repeating-linear-gradient(-22deg, rgba(255,215,155,0.08) 0px, rgba(255,215,155,0.08) 38px, rgba(0,0,0,0.45) 38px, rgba(0,0,0,0.45) 78px)",
          transform: `translate3d(${Math.round(frame * 0.4)}px, 0, 0)`,
        }}
      />

      <div
        style={{
          position: "relative",
          width: "100%",
          maxWidth: isVertical ? "100%" : 1120,
          backgroundColor: "#1B1917",
          border: `2px solid ${palette.danger}`,
          boxShadow: `8px 8px 0 ${palette.danger}`,
          padding: isVertical ? 36 : 44,
          opacity: p,
          transform: `scale(${(0.95 + p * 0.05).toFixed(4)})`,
        }}
      >
        <HinglishText text="CLASSIFIED BRIEFING // GOBO DESK" sizePx={20} variant="mono" color={palette.danger} />
        <div style={{ marginTop: 12 }}>
          <HinglishText
            text={beat.typography?.headline || "UNDER THE SURFACE"}
            sizePx={isVertical ? 84 : 62}
            variant="display"
            color="#FBF8F0"
          />
        </div>
        {beat.visualData?.caption && (
          <div style={{ marginTop: 18 }}>
            <HinglishText text={beat.visualData.caption} sizePx={isVertical ? 42 : 28} variant="body" color="#EFE9DA" />
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
