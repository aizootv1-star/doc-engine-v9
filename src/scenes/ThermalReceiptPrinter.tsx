import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CapsulePill, ImpactTitle3D } from "../core/HanzlaPills";
import { HinglishText } from "../core/HinglishTypography";
import { DymoTapeSticker } from "../core/MotionPrimitives13";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Leather Bill Folder + Rising Shipping Manifest Slip (`sheet-06 #137..#143` & `sheet-07 #144..#155`):
 * - Opens a sleek dark stitched leather bill folder resting over Red Sea bathymetric chart table.
 * - Crisp white receipt shows green exponential surge chart + yellow glowing pill `257 LINES`!
 */
export const ThermalReceiptPrinter: React.FC<SceneModuleProps> = ({ beat, palette: _palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const roll = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);

  const items = beat.visualData?.items?.length
    ? beat.visualData.items
    : [
        { label: (beat.typography?.headline || "EVENT SUMMARY").slice(0, 26), value: "VERIFIED", highlight: false },
        { label: (beat.visualData?.statLabel || "KEY FIGURE").slice(0, 26), value: (beat.visualData?.statValue || "ACTIVE").slice(0, 14), highlight: true },
      ];

  const surgeP = interpolate(frame, [4, Math.max(24, beatFrames * 0.72)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const bgPath = beat.visualData?.bgImagePath || "assets/host/detective_corkboard_bg.jpg";
  const heroCutout = beat.visualData?.cutoutPath;
  const cardTag = beat.visualData?.statLabel || beat.typography?.headline || "LEDGER BREAKDOWN";
  const cardStat = beat.visualData?.statValue || "VERIFIED SLIP";

  return (
    <AbsoluteFill style={{ backgroundColor: "#1E1812", overflow: "hidden" }}>
      {/* Warm archival chart/desk table backdrop */}
      <AbsoluteFill style={{ opacity: 0.28 }}>
        <Img
          src={staticFile(bgPath)}
          style={{ width: "100%", height: "100%", objectFit: "cover", filter: "sepia(0.45) contrast(1.1)" }}
        />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 45%, rgba(30,24,18,0.35) 0%, rgba(12,10,8,0.88) 100%)" }} />

      <AbsoluteFill
        style={{
          padding: isVertical ? "105px 60px 280px" : "48px 80px 100px",
          display: "flex",
          flexDirection: isVertical ? "column" : "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 32,
        }}
      >
        {/* Left: Dark Telemetry Card + Optional Cutout or Crisp Vector Surge Waveform */}
        <div
          style={{
            flex: isVertical ? "0 0 auto" : "0 0 38%",
            width: isVertical ? "100%" : undefined,
            backgroundColor: "#0B192C",
            border: "2px solid rgba(56,189,248,0.4)",
            borderRadius: 16,
            boxShadow: "0 20px 50px rgba(0,0,0,0.65)",
            padding: 26,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <CapsulePill text={cardTag} color="green" sizePx={18} startFrame={4} />
          <ImpactTitle3D text={cardStat} sizePx={isVertical ? 60 : 54} color="#FACC15" startFrame={6} />
          <div style={{ height: isVertical ? 140 : 185, display: "flex", justifyContent: "center", alignItems: "center", marginTop: 8 }}>
            {heroCutout ? (
              <Img
                src={staticFile(heroCutout)}
                style={{
                  height: "100%",
                  width: "auto",
                  objectFit: "contain",
                  transform: `translate3d(${Math.round(-10 + surgeP * 20)}px, ${Math.sin(frame * 0.14) * 3}px, 0)`,
                  filter: "drop-shadow(0 0 2px #FFFFFF) drop-shadow(0 12px 24px rgba(0,0,0,0.6))",
                }}
              />
            ) : (
              <svg viewBox="0 0 320 140" style={{ width: "100%", height: "100%" }}>
                <line x1="16" y1="120" x2="304" y2="120" stroke="#334155" strokeWidth="2" />
                <line x1="16" y1="80" x2="304" y2="80" stroke="#1E293B" strokeWidth="1" strokeDasharray="4 4" />
                <line x1="16" y1="40" x2="304" y2="40" stroke="#1E293B" strokeWidth="1" strokeDasharray="4 4" />
                <path
                  d="M 20 112 L 90 100 L 160 88 L 225 48 L 298 22"
                  fill="none"
                  stroke="#FACC15"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={360}
                  strokeDashoffset={Math.round(360 * (1 - surgeP))}
                />
                <circle cx="298" cy="22" r={5 + Math.sin(frame * 0.25) * 2} fill="#EF4444" opacity={surgeP > 0.85 ? 1 : 0} />
              </svg>
            )}
          </div>
        </div>

        {/* Right: Stitched Black Leather Bill Folder + Crisp White Manifest Slip (`sheet-07 #146`) */}
        <div
          style={{
            flex: isVertical ? "0 0 auto" : "1 1 56%",
            width: isVertical ? "100%" : undefined,
            background: "linear-gradient(145deg, #1E1E22 0%, #0D0D10 100%)",
            border: "3px solid #2D2D34",
            borderRadius: 18,
            boxShadow: "0 26px 64px rgba(0,0,0,0.8)",
            padding: isVertical ? 20 : "24px 120px 24px 28px",
            transform: `translate3d(0, ${Math.round((1 - roll) * 70)}px, 0) rotate(-1.5deg)`,
            opacity: Math.min(1, roll * 1.4),
          }}
        >
          <div style={{ backgroundColor: "#FFFFFF", borderRadius: 8, padding: isVertical ? 24 : 30, boxShadow: "0 10px 30px rgba(0,0,0,0.45)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "2px dashed #CBD5E1", paddingBottom: 12, marginBottom: 14 }}>
              <HinglishText text={cardTag} sizePx={16} variant="mono" color="#475569" />
              <CapsulePill text={beat.visualData?.stampText || "VERIFIED"} color="green" sizePx={15} startFrame={10} />
            </div>

            {/* Rising green line mini-chart just like sheet-06 #142 */}
            <svg viewBox="0 0 360 72" style={{ width: "100%", height: 56, marginBottom: 10 }}>
              <path d="M10 62 L110 54 L220 34 L340 12" fill="none" stroke="#16A34A" strokeWidth="6" strokeLinecap="round" />
            </svg>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {items.map((row, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "10px 14px",
                    borderRadius: 8,
                    backgroundColor: row.highlight ? "#FEF08A" : "#F1F5F9",
                  }}
                >
                  <HinglishText text={row.label} sizePx={20} variant="mono" weight={700} color="#0F172A" />
                  <HinglishText text={row.value} sizePx={26} variant="mono" weight={900} color={row.highlight ? "#B91C1C" : "#0F172A"} />
                </div>
              ))}
            </div>

            {beat.visualData?.dymoTags?.length ? (
              <div style={{ marginTop: 14, display: "flex", gap: 8, flexWrap: "wrap" }}>
                {beat.visualData.dymoTags.map((d, i) => (
                  <DymoTapeSticker key={i} label={d.label} tone={d.tone} startFrame={12 + i * 4} />
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
