import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

export const SubSecondMontage: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;

  const cards = beat.visualData?.subFrames?.length
    ? beat.visualData.subFrames
    : [
        beat.typography?.headline || "EXHIBIT A",
        beat.visualData?.statValue || "PROOF",
        "VERIFIED RECORD",
      ];

  const sliceFrames = Math.max(10, Math.round(fps * 0.55));
  const activeIdx = Math.floor(frame / sliceFrames) % cards.length;
  const subLocal = frame % sliceFrames;
  const snap = getCurveProgress(subLocal, fps, "TACTILE_SNAP", 8, 0);
  const darkInvert = activeIdx % 2 === 1;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: darkInvert ? palette.carbonBg : palette.bg,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: isVertical ? "140px 72px 300px" : "80px 100px",
      }}
    >
      <div
        style={{
          border: `3px solid ${darkInvert ? palette.danger : palette.ink}`,
          backgroundColor: darkInvert ? "#191B20" : palette.sheet,
          boxShadow: `10px 10px 0 ${darkInvert ? palette.danger : palette.ink}`,
          padding: isVertical ? "44px 36px" : "48px 64px",
          transform: `scale(${(0.92 + snap * 0.1).toFixed(4)})`,
        }}
      >
        <HinglishText
          text={`FLASH 0${activeIdx + 1} // EVIDENCE BURST`}
          sizePx={20}
          variant="mono"
          color={palette.danger}
        />
        <div style={{ marginTop: 14 }}>
          <HinglishText
            text={cards[activeIdx]}
            sizePx={isVertical ? 88 : 76}
            variant="display"
            align="center"
            color={darkInvert ? "#FBF8F0" : palette.ink}
          />
        </div>
      </div>
    </AbsoluteFill>
  );
};
