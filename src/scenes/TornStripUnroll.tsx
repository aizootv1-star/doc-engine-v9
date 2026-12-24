import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CapsulePill, ImpactTitle3D } from "../core/HanzlaPills";
import { HinglishText } from "../core/HinglishTypography";
import {
  AnimatedHighlighterStreak,
  BreakOutPolaroid,
  DymoTapeSticker,
  EnvelopeFlowchartBurst,
} from "../core/MotionPrimitives13";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Cape of Good Hope Emerald-Gold Laser Arc + Envelope Flowchart + Break-Out Polaroid (`V04, V08, V26, Video 10`):
 * - `cape_detour_calendar`: Shaded dark Africa satellite map + animated gold/emerald laser beads + Split-Flap board!
 * - `envelope_flowchart` / `envelopeSteps`: Wax-sealed kraft envelope ripping open into connected SVG flowchart cards!
 * - Default: Horizontal port pan + optional Break-Out Polaroid, Dymo tape tags & animated yellow highlighter sweep!
 */
export const TornStripUnroll: React.FC<SceneModuleProps> = ({ beat }) => {
  const frame = useCurrentFrame();
  const { fps, height, width } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const preset = beat.visualData?.actionPreset;
  const enter = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);

  if (preset === "envelope_flowchart" || beat.visualData?.envelopeSteps?.length) {
    const steps = beat.visualData?.envelopeSteps || [
      { step: "STEP 01", title: beat.typography?.headline || "TRIGGER SIGNAL" },
      { step: "STEP 02", title: "ROUTE DISRUPTION" },
      { step: "STEP 03", title: "FREIGHT SURGE" },
      { step: "STEP 04", title: beat.visualData?.statValue || "COST SPIKE" },
    ];
    return (
      <AbsoluteFill
        style={{
          padding: isVertical ? "110px 54px 280px" : "58px 86px 110px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 20,
        }}
      >
        <CapsulePill text="CAUSAL BREAKDOWN" color="red" sizePx={20} startFrame={2} />
        <EnvelopeFlowchartBurst steps={steps} totalBeatFrames={beatFrames} />
      </AbsoluteFill>
    );
  }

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
          {beat.visualData?.bgImagePath ? (
            <Img src={staticFile(beat.visualData.bgImagePath)} style={{ width: "100%", height: "100%", objectFit: "cover", filter: "contrast(1.12)" }} />
          ) : (
            <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 45%, #0C253A 0%, #061322 70%)" }} />
          )}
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

  const panX = interpolate(frame, [0, beatFrames], [0, -width * 0.06], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ backgroundColor: "#111827", overflow: "hidden" }}>
      {beat.visualData?.bgImagePath ? (
        <AbsoluteFill style={{ transform: `scale(1.1) translate3d(${panX.toFixed(1)}px, 0, 0)` }}>
          <Img
            src={staticFile(beat.visualData.bgImagePath)}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
          <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(11,25,44,0.45) 0%, rgba(11,25,44,0.12) 55%, rgba(11,25,44,0.68) 100%)" }} />
        </AbsoluteFill>
      ) : (
        <AbsoluteFill
          style={{
            background: "linear-gradient(160deg, #111827 0%, #1E293B 60%, #0F172A 100%)",
            backgroundImage:
              "radial-gradient(circle at 22% 18%, rgba(200,50,26,0.22) 0%, rgba(0,0,0,0) 45%), linear-gradient(rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px)",
            backgroundSize: "100% 100%, 64px 64px, 64px 64px",
          }}
        />
      )}

      {/* Center Glossy Strategic Insurance Banner + Highlighter + Dymo */}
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
          zIndex: 18,
        }}
      >
        <CapsulePill text={beat.visualData?.stampText || "VERIFIED RECORD"} color="green" sizePx={22} startFrame={4} />
        <ImpactTitle3D text={beat.typography?.headline || "KEY EVIDENCE"} sizePx={isVertical ? 72 : 68} startFrame={6} />
        {beat.visualData?.highlighterText && (
          <AnimatedHighlighterStreak text={beat.visualData.highlighterText} sizePx={20} startFrame={8} />
        )}
        {beat.visualData?.caption && (
          <div style={{ backgroundColor: "rgba(15, 23, 42, 0.85)", padding: "8px 20px", borderRadius: 999 }}>
            <HinglishText text={beat.visualData.caption} sizePx={22} variant="body" color="#F8FAFC" />
          </div>
        )}
        {beat.visualData?.dymoTags?.length ? (
          <div style={{ display: "flex", gap: 8 }}>
            {beat.visualData.dymoTags.map((d, i) => (
              <DymoTapeSticker key={i} label={d.label} tone={d.tone} startFrame={10 + i * 4} />
            ))}
          </div>
        ) : null}
      </div>

      {beat.visualData?.breakOutCutout && (
        <div style={{ position: "absolute", right: isVertical ? 56 : 90, bottom: isVertical ? 428 : 132, zIndex: 22 }}>
          <BreakOutPolaroid
            photoPath={beat.visualData.bgImagePath || "assets/host/detective_corkboard_bg.jpg"}
            cutoutPath={beat.visualData.cutoutPath}
            caption={beat.typography?.headline || "RECORD"}
            breakOut
          />
        </div>
      )}

      {!beat.visualData?.breakOutCutout && (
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
      )}
    </AbsoluteFill>
  );
};
