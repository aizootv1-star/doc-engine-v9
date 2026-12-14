import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CapsulePill, ImpactTitle3D } from "../core/HanzlaPills";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Cape of Good Hope Emerald-Gold Laser Arc + Horizontal Port/Corridor Pan (`sheet-04 #95` + `sheet-09 #194..#204`):
 * - `cape_detour_calendar`: Shaded dark Africa satellite map + animated gold/emerald laser beads curving past Cape + red radar eye (`✕ SUEZ`) + Split-Flap board!
 * - Default (`Beat 12`): Horizontal pan across `scene_imec_port_corridor.jpg` + hanging `INSURANCE ?` tag + green `STRATEGIC INSURANCE` pill!
 */
export const TornStripUnroll: React.FC<SceneModuleProps> = ({ beat }) => {
  const frame = useCurrentFrame();
  const { fps, height, width } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const preset = beat.visualData?.actionPreset;
  const enter = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);

  if (preset === "cape_detour_calendar") {
    const shipP = interpolate(frame, [4, Math.max(24, beatFrames - 6)], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.inOut(Easing.cubic),
    });
    const dayNum = Math.max(1, Math.min(14, Math.round(1 + shipP * 13)));

    return (
      <AbsoluteFill style={{ backgroundColor: "#061322", overflow: "hidden" }}>
        <AbsoluteFill style={{ transform: `scale(${(1.03 + shipP * 0.1).toFixed(4)})` }}>
          <Img src={staticFile("assets/host/sat_africa_europe.jpg")} style={{ width: "100%", height: "100%", objectFit: "cover", filter: "contrast(1.12)" }} />
          <svg viewBox="0 0 1000 562.5" preserveAspectRatio="xMidYMid slice" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
            {/* Blocked Suez X + Pulsing Radar Eye */}
            <line x1="684" y1="218" x2="626" y2="124" stroke="#EF4444" strokeWidth="4" strokeDasharray="7 6" />
            <circle cx="626" cy="124" r={12 + (frame % 15) * 1.4} fill="none" stroke="#EF4444" strokeWidth="2.5" opacity={1 - (frame % 15) / 16} />
            <circle cx="626" cy="124" r="10" fill="#DC2626" stroke="#FFFFFF" strokeWidth="2" />
            <text x="644" y="130" fill="#FCA5A5" fontSize="22" fontWeight="900" fontFamily="V9Display, sans-serif">✕ SUEZ LOCKED</text>

            {/* Glowing Emerald-Gold Laser Detour Stream around Cape of Good Hope */}
            <path
              d="M 915 198 C 820 265, 760 350, 685 450 C 610 535, 520 555, 435 450 C 330 340, 210 245, 290 95 L 435 10"
              fill="none"
              stroke="rgba(34, 197, 94, 0.25)"
              strokeWidth="12"
            />
            <path
              d="M 915 198 C 820 265, 760 350, 685 450 C 610 535, 520 555, 435 450 C 330 340, 210 245, 290 95 L 435 10"
              fill="none"
              stroke="#4ADE80"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray="16 14"
              strokeDashoffset={-(frame * 4)}
            />
          </svg>
        </AbsoluteFill>

        {/* Floating Top Pills + Split-Flap Board (`+14 DAYS DETOUR`) */}
        <div style={{ position: "absolute", top: isVertical ? 105 : 44, left: isVertical ? 48 : 54, display: "flex", flexDirection: "column", gap: 10 }}>
          <CapsulePill text="RED SEA BLOCKED -> AFRICA DETOUR" color="red" sizePx={18} startFrame={4} />
          <ImpactTitle3D text={`+${String(dayNum).padStart(2, "0")} DAYS ADDED`} sizePx={isVertical ? 72 : 76} color="#FDE047" startFrame={6} />
          <CapsulePill text="80% INDIA-EU GOODS LANE" color="blue" sizePx={18} startFrame={12} />
        </div>
      </AbsoluteFill>
    );
  }

  // Beat 12 (`IMEC CORRIDOR` / `STRATEGIC INSURANCE`): Smooth pan across futuristic port + rail corridor + hanging tag + Green Pill!
  const panX = interpolate(frame, [0, beatFrames], [0, -width * 0.06], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ backgroundColor: "#0B192C", overflow: "hidden" }}>
      <AbsoluteFill style={{ transform: `scale(1.1) translate3d(${panX.toFixed(1)}px, 0, 0)` }}>
        <Img
          src={staticFile(beat.visualData?.bgImagePath || "assets/host/scene_imec_port_corridor.jpg")}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
        <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(11,25,44,0.45) 0%, rgba(11,25,44,0.12) 55%, rgba(11,25,44,0.68) 100%)" }} />
      </AbsoluteFill>

      {/* Center Glossy Strategic Insurance Banner + Hanging Yellow Tag (`sheet-04 #95`) */}
      <div
        style={{
          position: "absolute",
          left: isVertical ? 54 : 64,
          top: isVertical ? 110 : 54,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 12,
          opacity: enter,
        }}
      >
        <CapsulePill text="STRATEGIC INSURANCE" color="green" sizePx={22} startFrame={4} />
        <ImpactTitle3D text={beat.typography?.headline || "IMEC CORRIDOR"} sizePx={isVertical ? 72 : 68} startFrame={6} />
        {beat.visualData?.caption && (
          <div style={{ backgroundColor: "rgba(15, 23, 42, 0.85)", padding: "8px 20px", borderRadius: 999 }}>
            <HinglishText text={beat.visualData.caption} sizePx={22} variant="body" color="#F8FAFC" />
          </div>
        )}
      </div>

      {/* Hanging Yellow Luggage/Risk Tag (`sheet-04 #95` detail!) */}
      <div
        style={{
          position: "absolute",
          right: isVertical ? 60 : 88,
          top: isVertical ? 140 : 48,
          backgroundColor: "#FACC15",
          border: "3px solid #14110E",
          borderRadius: 10,
          padding: "16px 22px",
          boxShadow: "0 18px 40px rgba(0,0,0,0.45)",
          transform: `rotate(${Math.sin(frame * 0.1) * 4}deg)`,
          textAlign: "center",
        }}
      >
        <HinglishText text="RESILIENCE" sizePx={16} variant="mono" weight={900} color="#14110E" align="center" />
        <HinglishText text="2X LANES" sizePx={26} variant="display" color="#DC2626" align="center" />
      </div>
    </AbsoluteFill>
  );
};
