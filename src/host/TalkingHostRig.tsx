import React from "react";
import { Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { getCurveProgress, stepped12FpsWave } from "../core/motionCurves.v9";
import type { HostMode, HostPose, VisemeShape, VoRigTrack } from "../types/episode.v9";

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

const VISEME_OPEN_SCALE: Record<VisemeShape, { ry: number; rx: number }> = {
  M0: { rx: 14, ry: 2.2 },
  M1: { rx: 17, ry: 4.5 },
  M2: { rx: 15, ry: 8.5 },
  M3: { rx: 16, ry: 13.5 },
  M4: { rx: 18, ry: 18.0 },
};

function resolveFrameRig(globalFrame: number, fps: number, voRig?: VoRigTrack | null) {
  const row = voRig?.frames?.[globalFrame];
  if (row) {
    return row;
  }
  // Deterministic cadence fallback if no VO track is attached yet (unit previews)
  const cycle = globalFrame % Math.max(12, Math.round(fps * 1.4));
  const shapes: VisemeShape[] = ["M2", "M4", "M3", "M1", "M2", "M0", "M3", "M4"];
  const viseme = shapes[Math.floor(cycle / 4) % shapes.length];
  const blink = (globalFrame % 108) < 3 && globalFrame > 15;
  return { f: globalFrame, rms: 0.45, zcr: 0.12, viseme, blink };
}

/**
 * Permanent Illustrated / Cutout Talking Host Rig:
 * - Supports 4 modes (`DESK_HERO`, `SPLIT_EVIDENCE`, `CORNER_PIP y<=890px`, `WORLD_3D_EMBED`).
 * - Supports 4 expressive poses + deterministic M0..M4 lip-sync + periodic eye blinks.
 * - Includes crisp 6px warm Screen light-wrap & subtle 12fps physical motion.
 */
export const TalkingHostRig: React.FC<TalkingHostRigProps> = ({
  mode,
  pose,
  globalFrame,
  voRig,
  pipYpx = 840,
  cutoutPath,
  accentColor = "#C8321A",
  fillParent = false,
}) => {
  const localFrame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  if (mode === "NONE") return null;

  const isVertical = height > width;
  const enter = getCurveProgress(localFrame, fps, "SPRING_SLAM", 16, 0);
  const rig = resolveFrameRig(globalFrame, fps, voRig);
  const mouth = VISEME_OPEN_SCALE[rig.viseme];
  const sway = stepped12FpsWave(localFrame, fps, 2.8);
  const breathe = 1 + Math.sin(localFrame * 0.07) * 0.014;

  const clampedPipY = Math.min(890, Math.max(220, pipYpx));

  // Compute responsive geometry per hostMode
  let boxStyle: React.CSSProperties;
  if (fillParent) {
    boxStyle = { inset: 0, width: "100%", height: "100%" };
  } else if (mode === "DESK_HERO") {
    boxStyle = isVertical
      ? { left: width * 0.1, right: width * 0.1, bottom: 270, height: height * 0.44 }
      : { left: width * 0.29, width: width * 0.42, bottom: 32, height: height * 0.72 };
  } else if (mode === "SPLIT_EVIDENCE") {
    boxStyle = isVertical
      ? { left: width * 0.14, right: width * 0.14, top: 140, height: height * 0.34 }
      : { left: 48, width: width * 0.36, bottom: 48, height: height * 0.74 };
  } else if (mode === "WORLD_3D_EMBED") {
    boxStyle = isVertical
      ? { left: 64, bottom: 280, width: 250, height: 270 }
      : { left: 54, bottom: 64, width: 290, height: 320 };
  } else {
    // CORNER_PIP strictly respects subtitle clearance y <= 890px on 1080p
    const topPos = isVertical ? Math.round(height * 0.62) : Math.round((clampedPipY / 1080) * height - 220);
    boxStyle = {
      right: isVertical ? 56 : 44,
      top: Math.max(80, topPos),
      width: isVertical ? 230 : 220,
      height: isVertical ? 250 : 220,
      borderRadius: 16,
      border: "2px solid #14110E",
      backgroundColor: "#FBF8F0",
      boxShadow: "6px 6px 0 #14110E",
      overflow: "hidden",
    };
  }

  const headTilt =
    pose === "lean_forward_intense"
      ? 2.2
      : pose === "skeptical_hands"
        ? -3.5
        : pose === "point_exhibit"
          ? 4.0
          : 0;

  return (
    <div
      style={{
        position: "absolute",
        ...boxStyle,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        transform: `translate3d(0, ${Math.round((1 - enter) * 42)}px, 0) scale(${(breathe * (0.94 + enter * 0.06)).toFixed(4)})`,
        pointerEvents: "none",
        zIndex: 25,
      }}
    >
      {/* 6px ambient edge light-wrap only inside framed PIP card (no stray border on full scenes) */}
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

      {cutoutPath ? (
        <Img
          src={staticFile(cutoutPath)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
            objectPosition: "bottom center",
            transform: `translate3d(${sway.toFixed(1)}px, ${Math.round(-rig.rms * 6)}px, 0) rotate(${(headTilt * 0.45 + Math.sin(localFrame * 0.14) * rig.rms * 1.4).toFixed(2)}deg) scale(${(1 + rig.rms * 0.028).toFixed(4)})`,
            filter: "drop-shadow(0 0 2px #FFFFFF) drop-shadow(5px 5px 0 #D62E1F)",
          }}
        />
      ) : (
        /* Clean architectural vector talking host rig (fallback & guaranteed zero-blank rendering) */
        <svg
          viewBox="0 0 320 380"
          style={{
            width: "100%",
            height: "100%",
            overflow: "visible",
            transform: `translate3d(${sway.toFixed(1)}px, 0, 0)`,
          }}
        >
          {/* Jacket & torso */}
          <path
            d="M42 378 C46 268, 92 246, 160 246 C228 246, 274 268, 278 378 Z"
            fill="#1D4E5F"
            stroke="#14110E"
            strokeWidth="4"
          />
          {/* Inner shirt */}
          <path d="M126 248 L160 328 L194 248 Z" fill="#FBF8F0" stroke="#14110E" strokeWidth="3" />
          {/* Neck */}
          <rect x="139" y="198" width="42" height="54" rx="14" fill="#EAC1A0" stroke="#14110E" strokeWidth="3.5" />

          {/* Articulated head group */}
          <g transform={`translate(160 142) rotate(${(headTilt + sway * 0.35).toFixed(2)}) translate(-160 -142)`}>
            {/* Head */}
            <rect x="102" y="64" width="116" height="142" rx="46" fill="#F1C9A8" stroke="#14110E" strokeWidth="4" />
            {/* Stylized hair crest matching investigative cartoon silhouette */}
            <path
              d="M98 118 C92 60, 128 32, 178 34 C216 36, 232 62, 224 114 C205 84, 182 88, 164 78 C144 92, 120 92, 98 118 Z"
              fill="#22252A"
              stroke="#14110E"
              strokeWidth="4"
            />
            {/* Brows */}
            <path
              d={pose === "lean_forward_intense" ? "M118 116 L146 122" : "M118 118 Q132 112 146 118"}
              stroke="#14110E"
              strokeWidth="4.5"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d={pose === "skeptical_hands" ? "M174 114 Q188 106 202 114" : "M174 118 Q188 112 202 118"}
              stroke="#14110E"
              strokeWidth="4.5"
              strokeLinecap="round"
              fill="none"
            />
            {/* Eyes + blink */}
            {rig.blink ? (
              <>
                <line x1="121" y1="133" x2="143" y2="133" stroke="#14110E" strokeWidth="3.5" strokeLinecap="round" />
                <line x1="177" y1="133" x2="199" y2="133" stroke="#14110E" strokeWidth="3.5" strokeLinecap="round" />
              </>
            ) : (
              <>
                <ellipse cx="132" cy="133" rx="11" ry="8" fill="#FFFFFF" stroke="#14110E" strokeWidth="2.5" />
                <circle cx="133" cy="133" r="4.5" fill="#14110E" />
                <ellipse cx="188" cy="133" rx="11" ry="8" fill="#FFFFFF" stroke="#14110E" strokeWidth="2.5" />
                <circle cx="189" cy="133" r="4.5" fill="#14110E" />
              </>
            )}
            {/* Nose */}
            <path d="M160 132 L155 154 L164 156" fill="none" stroke="#14110E" strokeWidth="3" strokeLinecap="round" />
            {/* Audio-driven M0..M4 viseme mouth */}
            <ellipse
              cx="160"
              cy="176"
              rx={mouth.rx}
              ry={mouth.ry}
              fill={rig.viseme === "M0" ? "#14110E" : "#8F2218"}
              stroke="#14110E"
              strokeWidth="3"
            />
            {mouth.ry > 6 && (
              <rect x={160 - mouth.rx * 0.6} y={176 - mouth.ry + 2} width={mouth.rx * 1.2} height={4} rx={1.5} fill="#FFFFFF" />
            )}
          </g>

          {/* Expressive clasped / pointing hands */}
          {pose === "point_exhibit" ? (
            <g transform={`translate(244 ${274 + sway * 1.1})`}>
              <circle cx="0" cy="0" r="18" fill="#F1C9A8" stroke="#14110E" strokeWidth="3.5" />
              <line x1="8" y1="-4" x2="42" y2="-22" stroke={accentColor} strokeWidth="5" strokeLinecap="round" />
            </g>
          ) : (
            <rect
              x="126"
              y={292 + sway * 0.8}
              width="68"
              height="36"
              rx="16"
              fill="#F1C9A8"
              stroke="#14110E"
              strokeWidth="3.5"
            />
          )}
        </svg>
      )}
    </div>
  );
};
