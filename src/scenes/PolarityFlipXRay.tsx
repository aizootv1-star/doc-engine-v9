import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

export const PolarityFlipXRay: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const wipe = getCurveProgress(frame, fps, "WHIP_PAN", Math.min(18, beat.enterFrames), 0);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.carbonBg,
        clipPath: `inset(0 0 ${Math.round((1 - wipe) * 100)}% 0)`,
        padding: isVertical ? "140px 72px 300px" : "80px 120px 140px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 28,
      }}
    >
      {/* Red X-Ray schematic vector accent */}
      <svg
        viewBox="0 0 1200 120"
        style={{ width: "100%", height: 70, overflow: "visible" }}
      >
        <line
          x1="0"
          y1="60"
          x2={Math.round(1200 * wipe)}
          y2="60"
          stroke={palette.danger}
          strokeWidth="4"
          strokeDasharray="16 10"
        />
        <circle cx={Math.round(1200 * wipe)} cy="60" r="10" fill={palette.danger} />
      </svg>

      <div
        style={{
          border: `2px solid ${palette.danger}`,
          padding: isVertical ? 36 : 42,
          backgroundColor: "#181A20",
          boxShadow: `8px 8px 0 ${palette.danger}`,
        }}
      >
        <HinglishText text="X-RAY SYSTEM FLIP" sizePx={22} variant="mono" color={palette.danger} />
        <div style={{ marginTop: 12 }}>
          <HinglishText
            text={beat.typography?.headline || "THE HIDDEN MECHANISM"}
            sizePx={isVertical ? 84 : 66}
            variant="display"
            color="#FBF8F0"
          />
        </div>
        {beat.visualData?.caption && (
          <div style={{ marginTop: 18 }}>
            <HinglishText
              text={beat.visualData.caption}
              sizePx={isVertical ? 44 : 30}
              variant="body"
              weight={600}
              color="#E7E1D3"
            />
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
