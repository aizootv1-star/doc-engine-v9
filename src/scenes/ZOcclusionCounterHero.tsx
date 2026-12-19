import React from "react";
import { AbsoluteFill, Easing, Img, OffthreadVideo, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CapsulePill, ImpactTitle3D, RadialHudBackdrop } from "../core/HanzlaPills";
import { BreakOutPolaroid, FocusRadarRings } from "../core/MotionPrimitives13";
import { ScultaProp3D } from "../core/ScultaProp3D";
import { getCurveProgress, stepped12FpsWave } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Radial HUD Sea Trade Hero (`ZOcclusionCounterHero` — `V08, V16, V23`):
 * - Rotating cobalt radial HUD sphere backdrop (`RadialHudBackdrop`) + 3D skewed white display stat (`95%`) behind hero subject!
 * - Video 3/6/8 upgrade: optional BreakOutPolaroid (`breakOutCutout`) + concentric FocusRadarRings around target point.
 */
export const ZOcclusionCounterHero: React.FC<SceneModuleProps> = ({ beat }) => {
  const frame = useCurrentFrame();
  const { fps, height, width } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const p = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);
  const sway = stepped12FpsWave(frame, fps, 2.2);

  const statRaw = beat.visualData?.statValue || "95%";
  const matchNum = statRaw.match(/^(\d+(?:\.\d+)?)(.*)$/);
  const targetNum = matchNum ? parseFloat(matchNum[1]) : null;
  const suffix = matchNum ? matchNum[2] : "";
  const countProgress = interpolate(frame, [4, Math.min(44, beatFrames - 6)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const displayStat = targetNum !== null ? `${Math.round(targetNum * countProgress)}${suffix}` : statRaw;

  const waveShift = -(frame * 3.6) % 320;
  const fgScale = 1.0 + frame * 0.0024;
  const showBreakOut = Boolean(beat.visualData?.breakOutCutout);

  return (
    <AbsoluteFill style={{ backgroundColor: "#050C1F", overflow: "hidden" }}>
      <RadialHudBackdrop accent="#38BDF8" />

      {/* Optional Pre-Rendered 3D GPU/CPU Hero B-Roll Clip (`videoBrollPath`) */}
      {beat.visualData?.videoBrollPath && (
        <AbsoluteFill style={{ opacity: 0.72, zIndex: 2 }}>
          <OffthreadVideo
            src={staticFile(beat.visualData.videoBrollPath)}
            muted
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "linear-gradient(180deg, rgba(5,12,31,0.58) 0%, rgba(5,12,31,0.18) 55%, rgba(5,12,31,0.72) 100%)",
            }}
          />
        </AbsoluteFill>
      )}

      {/* Mid-Plane: Giant 3D Skewed White Stat + Glossy Pill Behind Subject (Z-Occlusion!) */}
      <AbsoluteFill
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "flex-start",
          paddingTop: isVertical ? 130 : 38,
          opacity: p,
          gap: 10,
          zIndex: 8,
        }}
      >
        <CapsulePill text={beat.visualData?.statLabel || "9 OUT OF 10 CONTAINERS"} color="blue" sizePx={22} startFrame={4} />
        <ImpactTitle3D
          text={displayStat}
          sizePx={isVertical ? Math.min(180, Math.round(900 / Math.max(4, displayStat.length * 0.65))) : 240}
          color="#FFFFFF"
          shadowColor="#1D4ED8"
          startFrame={2}
        />
      </AbsoluteFill>

      {/* Video 6 & 9: Pulsing radar lock ring on key hero plane */}
      <div style={{ position: "absolute", right: isVertical ? 60 : 120, top: isVertical ? 260 : 90, zIndex: 12, opacity: 0.78 }}>
        <FocusRadarRings sizePx={110} color="#EF4444" />
      </div>

      {/* Foreground Hero Plane: Ship/Subject cutout breaking in front of giant counter */}
      {beat.visualData?.cutoutPath && !showBreakOut && (
        <div
          style={{
            position: "absolute",
            left: isVertical ? "6%" : "18%",
            right: isVertical ? "6%" : "18%",
            bottom: isVertical ? 260 : 28,
            height: isVertical ? "52%" : "72%",
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
            transform: `translate3d(${(sway * 1.4).toFixed(1)}px, ${Math.round(Math.sin(frame * 0.12) * 5)}px, 0) scale(${fgScale.toFixed(4)})`,
            zIndex: 15,
          }}
        >
          <Img
            src={staticFile(beat.visualData.cutoutPath)}
            style={{
              maxHeight: "100%",
              maxWidth: "100%",
              objectFit: "contain",
              filter: "drop-shadow(0 0 2px #FFFFFF) drop-shadow(0 18px 34px rgba(0,0,0,0.65))",
            }}
          />
        </div>
      )}

      {showBreakOut && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            bottom: isVertical ? 428 : 134,
            transform: "translateX(-50%)",
            zIndex: 19,
          }}
        >
          <BreakOutPolaroid
            photoPath={beat.visualData?.bgImagePath}
            cutoutPath={beat.visualData?.cutoutPath}
            caption={beat.typography?.headline || "KEY EXHIBIT"}
            breakOut
          />
        </div>
      )}

      {/* Optional sculta-3d .glb Hero Prop inside @remotion/three (`visualData.glbPropPath`) */}
      {beat.visualData?.glbPropPath && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            bottom: isVertical ? 428 : 132,
            transform: "translateX(-50%)",
            zIndex: 19,
          }}
        >
          <ScultaProp3D glbPath={beat.visualData.glbPropPath} widthPx={isVertical ? 540 : 620} heightPx={isVertical ? 400 : 440} />
        </div>
      )}

      {/* Animated Glowing Cyan Ocean Waves */}
      <svg
        viewBox="0 0 1920 120"
        preserveAspectRatio="none"
        style={{ position: "absolute", left: 0, right: 0, bottom: isVertical ? 235 : 0, height: 110, zIndex: 18, opacity: 0.92 }}
      >
        <g transform={`translate(${waveShift} 0)`}>
          <path
            d="M0 40 Q80 10 160 40 T320 40 T480 40 T640 40 T800 40 T960 40 T1120 40 T1280 40 T1440 40 T1600 40 T1760 40 T1920 40 T2080 40 T2240 40 V120 H0 Z"
            fill="#071B3B"
            stroke="#38BDF8"
            strokeWidth="3.5"
          />
        </g>
      </svg>
    </AbsoluteFill>
  );
};
