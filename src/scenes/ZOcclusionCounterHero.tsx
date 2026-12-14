import React from "react";
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress, stepped12FpsWave } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

export const ZOcclusionCounterHero: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const p = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);
  const sway = stepped12FpsWave(frame, fps, 2.2);

  const statValue = beat.visualData?.statValue || "95%";
  const statLabel = beat.visualData?.statLabel || "VERIFIED SCALE";
  const bgScale = 1.0 + frame * 0.0012;
  const fgScale = 1.0 + frame * 0.0028;

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {/* Far Plane: Depth-prepared archival backdrop */}
      {beat.visualData?.bgImagePath && (
        <AbsoluteFill style={{ transform: `scale(${bgScale.toFixed(4)})`, opacity: 0.45 }}>
          <Img src={staticFile(beat.visualData.bgImagePath)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </AbsoluteFill>
      )}

      {/* Mid-Plane: Giant Kinetic Typography Behind Cutout Subject (Z-Occlusion!) */}
      <AbsoluteFill
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "flex-start",
          paddingTop: isVertical ? 140 : 62,
          opacity: p,
          transform: `translate3d(0, ${Math.round((1 - p) * 32)}px, 0)`,
        }}
      >
        <HinglishText
          text={statValue}
          sizePx={isVertical ? 188 : 260}
          variant="display"
          align="center"
          color={palette.danger}
        />
        <div
          style={{
            backgroundColor: "rgba(251, 248, 240, 0.90)",
            border: `2px solid ${palette.ink}`,
            padding: "6px 18px",
            marginTop: -12,
          }}
        >
          <HinglishText
            text={statLabel}
            sizePx={isVertical ? 36 : 26}
            variant="mono"
            align="center"
            color={palette.ink}
          />
        </div>
      </AbsoluteFill>

      {/* Foreground Hero Plane: BiRefNet+ViTMatte PNG cutout occluding giant stat */}
      {beat.visualData?.cutoutPath && (
        <div
          style={{
            position: "absolute",
            left: isVertical ? "8%" : "22%",
            right: isVertical ? "8%" : "22%",
            bottom: isVertical ? 250 : 0,
            height: isVertical ? "56%" : "82%",
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
            transform: `translate3d(${sway.toFixed(1)}px, ${Math.round((1 - p) * 60)}px, 0) scale(${fgScale.toFixed(4)})`,
            zIndex: 15,
          }}
        >
          <Img
            src={staticFile(beat.visualData.cutoutPath)}
            style={{
              maxHeight: "100%",
              maxWidth: "100%",
              objectFit: "contain",
              filter: "drop-shadow(0 0 2px #FFFFFF) drop-shadow(6px 6px 0 #D62E1F)",
            }}
          />
        </div>
      )}
    </AbsoluteFill>
  );
};
