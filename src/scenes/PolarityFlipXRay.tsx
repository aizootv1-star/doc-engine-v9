import React from "react";
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CapsulePill, ImpactTitle3D } from "../core/HanzlaPills";
import { HinglishText } from "../core/HinglishTypography";
import { ChromaticWordSlam, FocusRadarRings } from "../core/MotionPrimitives13";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Maritime Security Gate & Vertical Guillotine Polarity Flip (`V04`, `V13`, `V23`):
 * - Supports `polarity_flip_slam` (kraft -> dark crimson X-Ray guillotine wipe + 2px ChromaticWordSlam!)
 * - Preserves Maritime Lockdown Gate & LED Ticker (topic-agnostic default).
 */
export const PolarityFlipXRay: React.FC<SceneModuleProps> = ({ beat }) => {
  const frame = useCurrentFrame();
  const { fps, height, width } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const preset = beat.visualData?.actionPreset;
  const wipe = getCurveProgress(frame, fps, "WHIP_PAN", Math.min(14, beat.enterFrames), 0);

  if (preset === "polarity_flip_slam") {
    const words = beat.visualData?.gridWords?.length
      ? beat.visualData.gridWords
      : (beat.typography?.headline || "HIDDEN RISK EXPOSED").split(" ");
    return (
      <AbsoluteFill
        style={{
          backgroundColor: "#111215",
          clipPath: `inset(0 0 ${Math.round((1 - wipe) * 100)}% 0)`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: isVertical ? "140px 60px 280px" : "80px 100px",
          gap: 22,
          overflow: "hidden",
        }}
      >
        <div style={{ position: "absolute", left: "50%", top: "48%", transform: "translate(-50%, -50%)", opacity: 0.45 }}>
          <FocusRadarRings sizePx={isVertical ? 360 : 440} color="#C8321A" />
        </div>
        <CapsulePill text="SYSTEM POLARITY FLIP" color="red" sizePx={22} startFrame={4} />
        <ChromaticWordSlam words={words} stepFrames={13} sizePx={isVertical ? 96 : 92} baseColor="#FBF8F0" />
        {beat.visualData?.caption && (
          <HinglishText text={beat.visualData.caption} sizePx={isVertical ? 32 : 24} variant="body" align="center" color="#E2E8F0" />
        )}
      </AbsoluteFill>
    );
  }

  const jamFrame = Math.round(beatFrames * 0.36);
  const gateDrop = getCurveProgress(frame, fps, "SPRING_SLAM", 12, 4);
  const pushScale = interpolate(frame, [0, beatFrames], [1.02, 1.14], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const ledOffset = -(frame * 4) % 480;

  const tickerLabel = beat.visualData?.gridWords?.length
    ? beat.visualData.gridWords.join(" // ")
    : `${(beat.typography?.headline || "SYSTEM OVERRIDE").toUpperCase()} // ${(beat.visualData?.statValue || "CRITICAL SHIFT").toUpperCase()}`;
  const tickerText = `${tickerLabel} // ${tickerLabel}`;
  const badgeText = beat.visualData?.statLabel || (frame >= jamFrame ? (beat.visualData?.statValue || "THRESHOLD BREACHED") : "SIGNAL MONITOR");

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#06090F",
        clipPath: `inset(0 0 ${Math.round((1 - wipe) * 100)}% 0)`,
        overflow: "hidden",
      }}
    >
      <AbsoluteFill style={{ transform: `scale(${pushScale.toFixed(4)})` }}>
        {beat.visualData?.bgImagePath ? (
          <Img src={staticFile(beat.visualData.bgImagePath)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <AbsoluteFill
            style={{
              background: "radial-gradient(circle at 50% 38%, rgba(200,50,26,0.28) 0%, rgba(15,23,42,0.92) 55%, #06090F 100%)",
              backgroundImage: "radial-gradient(circle at 50% 38%, rgba(200,50,26,0.28) 0%, rgba(15,23,42,0.92) 55%, #06090F 100%), repeating-linear-gradient(0deg, rgba(148,163,184,0.06) 0px, rgba(148,163,184,0.06) 1px, transparent 1px, transparent 42px), repeating-linear-gradient(90deg, rgba(148,163,184,0.06) 0px, rgba(148,163,184,0.06) 1px, transparent 1px, transparent 42px)",
            }}
          />
        )}
        <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(6,9,15,0.45) 0%, rgba(6,9,15,0.68) 100%)" }} />
      </AbsoluteFill>

      {/* Descending Metallic Vertical Security Bars (`sheet-03 #63` IPO Gate motif) */}
      <div
        style={{
          position: "absolute",
          left: isVertical ? "8%" : "14%",
          right: isVertical ? "8%" : "14%",
          top: isVertical ? 140 : 62,
          bottom: isVertical ? 260 : 88,
          border: "10px solid #475569",
          borderRadius: 12,
          overflow: "hidden",
          boxShadow: "0 24px 60px rgba(0,0,0,0.8)",
          transform: `translate3d(0, ${Math.round((1 - gateDrop) * -120)}%, 0)`,
        }}
      >
        {/* Top Glowing Amber LED Ticker Banner */}
        <div style={{ height: 52, backgroundColor: "#0F172A", borderBottom: "4px solid #334155", display: "flex", alignItems: "center", overflow: "hidden", whiteSpace: "nowrap" }}>
          <div style={{ transform: `translate3d(${ledOffset}px, 0, 0)`, fontFamily: "V9Mono, monospace", fontSize: 24, fontWeight: 900, color: "#FACC15", letterSpacing: "0.08em" }}>
            {tickerText}
          </div>
        </div>

        {/* Vertical Gate Bars */}
        <div style={{ position: "absolute", inset: "52px 0 0 0", display: "flex", justifyContent: "space-between", padding: "0 24px", pointerEvents: "none" }}>
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} style={{ width: 10, height: "100%", background: "linear-gradient(90deg, #94A3B8 0%, #334155 100%)", boxShadow: "4px 0 12px rgba(0,0,0,0.6)" }} />
          ))}
        </div>

        {/* Center Glossy Lockdown Plaque over Gate Bars */}
        <div style={{ position: "relative", zIndex: 15, height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 18, padding: 32, textAlign: "center" }}>
          <CapsulePill text={badgeText} color="red" sizePx={24} startFrame={6} tiltDeg={-2} />
          <ImpactTitle3D text={beat.typography?.headline || "SYSTEM FROZEN"} sizePx={isVertical ? 76 : 68} startFrame={10} />
          {beat.visualData?.caption && (
            <div style={{ backgroundColor: "rgba(15, 23, 42, 0.88)", padding: "10px 24px", borderRadius: 999 }}>
              <HinglishText text={beat.visualData.caption} sizePx={isVertical ? 32 : 24} variant="body" color="#F8FAFC" />
            </div>
          )}
        </div>
      </div>
    </AbsoluteFill>
  );
};
