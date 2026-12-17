import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { ChromaticWordSlam, FocusRadarRings } from "../core/MotionPrimitives13";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

export const SubSecondMontage: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const gridWords = beat.visualData?.gridWords;
  const isGridMode = beat.visualData?.actionPreset === "grid_word_montage" || Boolean(gridWords?.length);

  if (isGridMode) {
    const words = gridWords?.length ? gridWords : (beat.typography?.headline || "EVERY INVESTOR FEARS").split(" ");
    return (
      <AbsoluteFill
        style={{
          backgroundColor: palette.carbonBg,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: isVertical ? "140px 64px 290px" : "70px 100px",
          overflow: "hidden",
        }}
      >
        {/* Video 8 (`V23`): Thin 3x3 Structural Grid Lines */}
        <AbsoluteFill
          style={{
            backgroundImage:
              "linear-gradient(90deg, rgba(251,248,240,0.16) 1.5px, transparent 1.5px), linear-gradient(0deg, rgba(251,248,240,0.16) 1.5px, transparent 1.5px)",
            backgroundSize: "33.33% 33.33%",
            pointerEvents: "none",
          }}
        />
        <div style={{ position: "absolute", top: isVertical ? 140 : 60, right: isVertical ? 60 : 80, opacity: 0.75 }}>
          <FocusRadarRings sizePx={110} color={palette.danger} />
        </div>
        <ChromaticWordSlam words={words} stepFrames={13} sizePx={isVertical ? 104 : 96} baseColor="#FDE047" />
      </AbsoluteFill>
    );
  }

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
          <ChromaticWordSlam
            words={[cards[activeIdx]]}
            stepFrames={sliceFrames}
            sizePx={isVertical ? 88 : 76}
            baseColor={darkInvert ? "#FBF8F0" : palette.ink}
          />
        </div>
      </div>
    </AbsoluteFill>
  );
};
