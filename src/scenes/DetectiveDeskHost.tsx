import React from "react";
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CapsulePill, ImpactTitle3D } from "../core/HanzlaPills";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

export const DetectiveDeskHost: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const enter = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);
  const bgScale = 1.02 + (frame / beatFrames) * 0.06;
  const bgPath = beat.visualData?.bgCorkboardPath || beat.visualData?.bgImagePath;

  return (
    <AbsoluteFill>
      {bgPath && (
        <AbsoluteFill style={{ overflow: "hidden" }}>
          <Img
            src={staticFile(bgPath)}
            style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${bgScale.toFixed(4)})` }}
          />
          <AbsoluteFill
            style={{
              background:
                "radial-gradient(circle at 50% 48%, rgba(220, 38, 38, 0.14) 0%, rgba(15, 23, 42, 0.65) 100%)",
            }}
          />
        </AbsoluteFill>
      )}

      {/* Subtle Red-Rimmed Concentric Camera Lens Halo behind Host (`sheet-10 #216` outro iris feel) */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: isVertical ? "36%" : "44%",
          width: isVertical ? 520 : 640,
          height: isVertical ? 520 : 640,
          borderRadius: "50%",
          border: "3px solid rgba(239, 68, 68, 0.55)",
          boxShadow: "0 0 60px rgba(239, 68, 68, 0.25)",
          transform: `translate(-50%, -50%) rotate(${(frame * 0.6).toFixed(1)}deg)`,
          pointerEvents: "none",
        }}
      />

      <div
        style={{
          position: "absolute",
          top: isVertical ? 105 : 48,
          left: isVertical ? 60 : 64,
          right: isVertical ? 60 : 64,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          opacity: enter,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <CapsulePill text="FINAL VERDICT" color="red" sizePx={18} startFrame={4} />
          <ImpactTitle3D text={beat.typography?.headline || "STRENGTH OR RISK?"} sizePx={isVertical ? 58 : 48} startFrame={6} />
        </div>

        {!isVertical && beat.visualData?.statValue && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
            <CapsulePill text={beat.visualData.statValue} color="blue" sizePx={20} startFrame={8} />
            <HinglishText text={beat.visualData.statLabel || "NEXT CASE"} sizePx={18} variant="mono" color="#E2E8F0" />
          </div>
        )}
      </div>

      {/* Physical oak desk ledge in front of TalkingHostRig torso */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: isVertical ? 235 : 0,
          height: isVertical ? 68 : 96,
          backgroundColor: "#5C3A21",
          borderTop: `4px solid ${palette.ink}`,
          zIndex: 28,
        }}
      />
    </AbsoluteFill>
  );
};
