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
  fillParent?: boolean;
}

/**
 * Real Articulated Documentary Host Rig:
 * - Always renders the genuine multi-joint `ArticulatedCharacter` (`M0..M4` real jaw/teeth/tongue,
 *   blinking eyes, animated eyebrows, articulated pointing/gesturing forearms) so the character
 *   TRULY speaks & acts instead of bouncing a static PNG!
 */
export const TalkingHostRig: React.FC<TalkingHostRigProps> = ({
  mode,
  pose,
  globalFrame,
  voRig,
  pipYpx = 840,
  accentColor = "#C8321A",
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
      ? { left: width * 0.1, right: width * 0.1, bottom: 295, height: height * 0.44 }
      : { left: width * 0.29, width: width * 0.42, bottom: 84, height: height * 0.72 };
  } else if (mode === "SPLIT_EVIDENCE") {
    boxStyle = isVertical
      ? { left: width * 0.14, right: width * 0.14, top: 140, height: height * 0.34 }
      : { left: 48, width: width * 0.36, bottom: 48, height: height * 0.74 };
  } else if (mode === "WORLD_3D_EMBED") {
    boxStyle = isVertical
      ? { left: 64, bottom: 280, width: 250, height: 270 }
      : { left: 44, bottom: 58, width: 280, height: 310 };
  } else {
    const topPos = isVertical ? Math.round(height * 0.62) : Math.round((clampedPipY / 1080) * height - 220);
    boxStyle = {
      right: isVertical ? 56 : 44,
      top: Math.max(80, topPos),
      width: isVertical ? 230 : 220,
      height: isVertical ? 250 : 220,
      borderRadius: 16,
      border: "2.5px solid #14110E",
      backgroundColor: "#FBF8F0",
      boxShadow: "6px 6px 0 #14110E",
      overflow: "hidden",
    };
  }

  return (
    <div
      style={{
        position: "absolute",
        ...boxStyle,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        transform: `translate3d(0, ${Math.round((1 - enter) * 40)}px, 0) scale(${(0.95 + enter * 0.05).toFixed(4)})`,
        pointerEvents: "none",
        zIndex: 25,
      }}
    >
      {mode === "CORNER_PIP" && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: 14,
            boxShadow: "inset 0 0 10px rgba(255, 214, 150, 0.24)",
            mixBlendMode: "screen",
            pointerEvents: "none",
          }}
        />
      )}
      <ArticulatedCharacter
        action="anchor_desk"
        pose={pose}
        globalFrame={globalFrame}
        voRig={voRig}
        accentColor={accentColor}
      />
    </div>
  );
};
