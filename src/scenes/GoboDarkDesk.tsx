import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CapsulePill, ImpactTitle3D } from "../core/HanzlaPills";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Dusk Supertanker + 3D Frosted Glass Cylinder Meter (`sheet-06 #127..#136` craft):
 * - Smooth moving dusk tanker & refinery backdrop + 3D rising liquid cylinder gauge (`40%`) + Red Pill (`40% CRUDE OIL`).
 */
export const GoboDarkDesk: React.FC<SceneModuleProps> = ({ beat }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const p = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);

  const fillPct = interpolate(frame, [4, Math.max(24, beatFrames * 0.65)], [6, 40], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#0B0E14",
        padding: isVertical ? "115px 60px 280px" : "60px 90px 115px",
        display: "flex",
        flexDirection: isVertical ? "column" : "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 36,
      }}
    >
      <AbsoluteFill style={{ overflow: "hidden" }}>
        {beat.visualData?.bgImagePath ? (
          <Img
            src={staticFile(beat.visualData.bgImagePath)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `scale(${(1.03 + frame * 0.002).toFixed(4)}) translate3d(${(-frame * 0.4).toFixed(1)}px, 0, 0)`,
            }}
          />
        ) : (
          <AbsoluteFill
            style={{
              background: "radial-gradient(circle at 30% 35%, rgba(217,119,6,0.22) 0%, #111318 55%, #07080B 100%)",
            }}
          />
        )}
        <AbsoluteFill style={{ background: "linear-gradient(90deg, rgba(11,14,20,0.45) 0%, rgba(11,14,20,0.75) 100%)" }} />
        {/* Drifting Venetian-Blind Gobo Light Slats + Warm Tungsten Edge */}
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            opacity: 0.35,
            backgroundImage:
              "repeating-linear-gradient(120deg, rgba(0,0,0,0.82) 0px, rgba(0,0,0,0.82) 34px, rgba(255,179,107,0.18) 34px, rgba(255,179,107,0.18) 78px)",
            transform: `translate3d(${((frame * 1.1) % 84).toFixed(1)}px, 0, 0) scale(1.12)`,
          }}
        />
      </AbsoluteFill>

      {/* Left: 3D Frosted Glass Cylinder Gauge (`sheet-06 #127..#136` liquid fill tube) */}
      <div
        style={{
          position: "relative",
          flex: isVertical ? "0 0 auto" : "0 0 38%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 16,
          opacity: p,
          zIndex: 15,
        }}
      >
        <CapsulePill text={`${Math.round(fillPct)}% CRUDE`} color="red" sizePx={24} startFrame={4} />
        <div
          style={{
            width: isVertical ? 140 : 168,
            height: isVertical ? 280 : 360,
            borderRadius: 999,
            border: "3px solid rgba(255,255,255,0.45)",
            background: "linear-gradient(90deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.03) 60%, rgba(255,255,255,0.14) 100%)",
            boxShadow: "0 20px 50px rgba(0,0,0,0.65), inset 0 0 24px rgba(255,255,255,0.12)",
            position: "relative",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: `${fillPct.toFixed(1)}%`,
              background: "linear-gradient(180deg, #F97316 0%, #DC2626 55%, #7F1D1D 100%)",
              boxShadow: "0 -6px 24px rgba(249,115,22,0.75)",
            }}
          />
          <div style={{ position: "absolute", top: 18, bottom: 18, left: 16, width: 14, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.22)" }} />
        </div>
      </div>

      {/* Right: Bold 3D Impact Statement Card */}
      <div
        style={{
          position: "relative",
          flex: isVertical ? "0 0 auto" : "1 1 56%",
          backgroundColor: "rgba(15, 23, 42, 0.88)",
          border: "2px solid rgba(255,255,255,0.2)",
          borderRadius: 18,
          boxShadow: "0 24px 60px rgba(0,0,0,0.65)",
          padding: isVertical ? 30 : 40,
          opacity: p,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 14,
          zIndex: 15,
        }}
      >
        <CapsulePill text="CRITICAL CHOKEPOINT" color="yellow" sizePx={18} startFrame={6} />
        <ImpactTitle3D text={beat.typography?.headline || "40% CRUDE ROUTE"} sizePx={isVertical ? 70 : 62} startFrame={8} />
        {beat.visualData?.caption && (
          <HinglishText text={beat.visualData.caption} sizePx={isVertical ? 36 : 27} variant="body" color="#E2E8F0" />
        )}
      </div>
    </AbsoluteFill>
  );
};
