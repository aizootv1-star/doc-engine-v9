import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress, stepped12FpsWave } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Maritime Port Z-Occlusion Hero:
 * - Layered harbor backdrop + animated rolling ocean swells + animated dock gantry crane lowering container.
 * - Giant counting numeric stat (`0% -> 95%`) sits IN BETWEEN background and ship cutout (`Z-occlusion`).
 */
export const ZOcclusionCounterHero: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  const p = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);
  const sway = stepped12FpsWave(frame, fps, 2.2);

  const statRaw = beat.visualData?.statValue || "95%";
  const statLabel = beat.visualData?.statLabel || "INDIA TOTAL SEAPORT SHARE";

  // Count-up effect for numeric prefix if present (e.g. "95%")
  const matchNum = statRaw.match(/^(\d+(?:\.\d+)?)(.*)$/);
  const targetNum = matchNum ? parseFloat(matchNum[1]) : null;
  const suffix = matchNum ? matchNum[2] : "";
  const countProgress = interpolate(frame, [4, Math.min(48, durationInFrames - 6)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const displayStat = targetNum !== null ? `${Math.round(targetNum * countProgress)}${suffix}` : statRaw;

  const waveShift = -(frame * 3.2) % 320;
  const craneDrop = Math.sin(frame * 0.08) * 18 + 20;
  const bgScale = 1.0 + frame * 0.0014;
  const fgScale = 1.0 + frame * 0.0024;

  return (
    <AbsoluteFill style={{ backgroundColor: "#14222E", overflow: "hidden" }}>
      {/* Far Plane: Archival subsea/maritime depth photo */}
      {beat.visualData?.bgImagePath && (
        <AbsoluteFill style={{ transform: `scale(${bgScale.toFixed(4)})`, opacity: 0.42 }}>
          <Img src={staticFile(beat.visualData.bgImagePath)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </AbsoluteFill>
      )}
      <AbsoluteFill
        style={{
          background: "linear-gradient(180deg, rgba(16,32,46,0.55) 0%, rgba(16,32,46,0.18) 55%, rgba(8,18,28,0.88) 100%)",
        }}
      />

      {/* Animated Port Gantry Crane silhouette lowering container in midground */}
      <svg
        viewBox="0 0 600 400"
        style={{
          position: "absolute",
          right: isVertical ? -40 : 40,
          top: isVertical ? 80 : 20,
          width: isVertical ? 380 : 520,
          height: 360,
          opacity: 0.48,
        }}
      >
        <path d="M460 400 V60 L120 90 L460 110" stroke="#F8FAFC" strokeWidth="10" fill="none" />
        <line x1="220" y1="84" x2="220" y2={150 + craneDrop} stroke="#F8FAFC" strokeWidth="3.5" />
        <rect x="176" y={150 + craneDrop} width="88" height="44" fill="#C8321A" stroke="#14110E" strokeWidth="3" />
      </svg>

      {/* Mid-Plane: Giant Rolling Odometer Number Behind Ship Cutout */}
      <AbsoluteFill
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "flex-start",
          paddingTop: isVertical ? 140 : 52,
          opacity: p,
          transform: `translate3d(0, ${Math.round((1 - p) * 28)}px, 0)`,
        }}
      >
        <HinglishText
          text={displayStat}
          sizePx={isVertical ? 196 : 265}
          variant="display"
          align="center"
          color="#EF4444"
        />
        <div
          style={{
            backgroundColor: "#FBF8F0",
            border: `2.5px solid ${palette.ink}`,
            boxShadow: `6px 6px 0 ${palette.ink}`,
            padding: "6px 20px",
            marginTop: -12,
          }}
        >
          <HinglishText text={statLabel} sizePx={isVertical ? 34 : 26} variant="mono" align="center" color={palette.ink} />
        </div>
      </AbsoluteFill>

      {/* Foreground Hero Plane: Ship cutout rolling gently over animated waves */}
      {beat.visualData?.cutoutPath && (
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
              filter: "drop-shadow(0 0 2px #FFFFFF) drop-shadow(5px 5px 0 #C8321A)",
            }}
          />
        </div>
      )}

      {/* Animated Foreground Ocean Waves below ship hull */}
      <svg
        viewBox="0 0 1920 120"
        preserveAspectRatio="none"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: isVertical ? 235 : 0,
          height: 110,
          zIndex: 18,
          opacity: 0.9,
        }}
      >
        <g transform={`translate(${waveShift} 0)`}>
          <path
            d="M0 40 Q80 10 160 40 T320 40 T480 40 T640 40 T800 40 T960 40 T1120 40 T1280 40 T1440 40 T1600 40 T1760 40 T1920 40 T2080 40 T2240 40 V120 H0 Z"
            fill="#0D2C3D"
            stroke="#38BDF8"
            strokeWidth="3"
          />
        </g>
      </svg>
    </AbsoluteFill>
  );
};
