import React from "react";
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CapsulePill, ImpactTitle3D } from "../core/HanzlaPills";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Maritime Security Gate & LED Ticker Lockdown (`sheet-03 #62..#73` Craft):
 * - Chained container gate backdrop behind descending vertical metallic security gate bars + LED amber header!
 */
export const PolarityFlipXRay: React.FC<SceneModuleProps> = ({ beat }) => {
  const frame = useCurrentFrame();
  const { fps, height, width } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const wipe = getCurveProgress(frame, fps, "WHIP_PAN", Math.min(14, beat.enterFrames), 0);

  const jamFrame = Math.round(beatFrames * 0.36);
  const gateDrop = getCurveProgress(frame, fps, "SPRING_SLAM", 12, 4);
  const pushScale = interpolate(frame, [0, beatFrames], [1.02, 1.14], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const ledOffset = -(frame * 4) % 480;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#06090F",
        clipPath: `inset(0 0 ${Math.round((1 - wipe) * 100)}% 0)`,
        overflow: "hidden",
      }}
    >
      <AbsoluteFill style={{ transform: `scale(${pushScale.toFixed(4)})` }}>
        <Img src={staticFile("assets/host/scene_supply_chain_locked.jpg")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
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
            HORMUZ CLOSED // FLOW -90% // CRUDE + CARGO HALTED // HORMUZ CLOSED // FLOW -90% // CRUDE + CARGO HALTED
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
          <CapsulePill text={frame >= jamFrame ? "90% HORMUZ DROP" : "SUPPLY CHAIN LOCK"} color="red" sizePx={24} startFrame={6} tiltDeg={-2} />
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
