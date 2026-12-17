import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { ArticulatedCharacter } from "../characters/ArticulatedCharacter";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { HostMode, HostPose, VoRigTrack } from "../types/episode.v9";

export interface TalkingHostRigProps {
  mode: HostMode;
  pose: HostPose;
  globalFrame: number;
  voRig?: VoRigTrack | null;
  pipYpx?: number;
  cutoutPath?: string;
  accentColor?: string;
  sceneAmbientHex?: string;
  fillParent?: boolean;
}

/**
 * Studio-Grade Talking Host Rig:
 * - Wraps `ArticulatedCharacter` (`host_anchor.png` + pixel-calibrated M0..M4 mouth & eyelid blinks)
 *   across all 4 camera placements (`DESK_HERO`, `SPLIT_EVIDENCE`, `CORNER_PIP`, `WORLD_3D_EMBED`).
 */
export const TalkingHostRig: React.FC<TalkingHostRigProps> = ({
  mode,
  pose,
  globalFrame,
  voRig,
  pipYpx = 840,
  accentColor = "#C8321A",
  sceneAmbientHex = "#F5F0E5",
  fillParent = false,
}) => {
  const localFrame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  if (mode === "NONE") return null;

  const isVertical = height > width;
  const enter = getCurveProgress(localFrame, fps, "SPRING_SLAM", 16, 0);
  const clampedPipY = Math.min(890, Math.max(220, pipYpx));

  let boxStyle: React.CSSProperties;
  if (fillParent) {
    boxStyle = { inset: 0, width: "100%", height: "100%" };
  } else if (mode === "DESK_HERO") {
    boxStyle = isVertical
      ? { left: width * 0.08, right: width * 0.08, bottom: 260, height: height * 0.48 }
      : { left: width * 0.28, width: width * 0.44, bottom: 0, height: height * 0.82 };
  } else if (mode === "SPLIT_EVIDENCE") {
    boxStyle = isVertical
      ? { left: width * 0.14, right: width * 0.14, top: 120, height: height * 0.36 }
      : { left: 28, width: width * 0.40, bottom: 0, height: height * 0.84 };
  } else if (mode === "WORLD_3D_EMBED") {
    boxStyle = {
      left: isVertical ? 54 : 44,
      bottom: isVertical ? 265 : 44,
      width: isVertical ? 230 : 210,
      height: isVertical ? 230 : 210,
      borderRadius: "50%",
      border: "4px solid #C8321A",
      background: "radial-gradient(circle at 50% 35%, #1E293B 0%, #071A26 100%)",
      boxShadow: "0 12px 28px rgba(0,0,0,0.55)",
      overflow: "hidden",
    };
  } else {
    const topPos = isVertical ? Math.round(height * 0.62) : Math.round((clampedPipY / 1080) * height - 230);
    boxStyle = {
      right: isVertical ? 54 : 44,
      top: Math.max(72, topPos),
      width: isVertical ? 210 : 206,
      height: isVertical ? 210 : 206,
      borderRadius: "50%",
      border: "4px solid #14110E",
      background: "radial-gradient(circle at 50% 35%, #FBF8F0 0%, #DFD6C3 100%)",
      boxShadow: "6px 6px 0 #C8321A",
      overflow: "hidden",
    };
  }

  const showCircularRig = mode === "CORNER_PIP" || mode === "WORLD_3D_EMBED";
  const showDeskRail = !fillParent && (mode === "DESK_HERO" || mode === "SPLIT_EVIDENCE");

  return (
    <>
      <div
        style={{
          position: "absolute",
          ...boxStyle,
          display: "flex",
          alignItems: showCircularRig ? "flex-start" : "flex-end",
          justifyContent: "center",
          transform: `translate3d(0, ${Math.round((1 - enter) * 36)}px, 0) scale(${(0.95 + enter * 0.05).toFixed(4)})`,
          pointerEvents: "none",
          zIndex: 25,
        }}
      >
        <div
          style={{
            width: showCircularRig ? "128%" : "100%",
            height: showCircularRig ? "155%" : "100%",
            marginTop: showCircularRig ? 4 : 0,
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
          }}
        >
          <ArticulatedCharacter
            action={pose === "point_exhibit" || mode === "SPLIT_EVIDENCE" ? "point_side" : "anchor_desk"}
            pose={pose}
            globalFrame={globalFrame}
            voRig={voRig}
            accentColor={accentColor}
            sceneAmbientHex={sceneAmbientHex}
          />
        </div>
      </div>

      {/* Tactile Editorial Wooden Desk Foreground Occlusion (prevents cropped waist floating!) */}
      {showDeskRail && !isVertical && (
        <div
          style={{
            position: "absolute",
            left: mode === "SPLIT_EVIDENCE" ? 0 : width * 0.22,
            width: mode === "SPLIT_EVIDENCE" ? width * 0.44 : width * 0.56,
            bottom: 0,
            height: mode === "SPLIT_EVIDENCE" ? 86 : 98,
            background: "linear-gradient(180deg, #5C3A21 0%, #3E2412 52%, #241309 100%)",
            borderTop: "4px solid #14110E",
            boxShadow: "0 -10px 24px rgba(17,18,21,0.38)",
            zIndex: 28,
            pointerEvents: "none",
          }}
        >
          <div style={{ height: 4, width: "100%", backgroundColor: "rgba(251, 248, 240, 0.22)" }} />
        </div>
      )}
    </>
  );
};
