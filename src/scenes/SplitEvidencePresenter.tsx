import React, { useId } from "react";
import { AbsoluteFill, Easing, Img, interpolate, random, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ArticulatedCharacter } from "../characters/ArticulatedCharacter";
import { CapsulePill, ImpactTitle3D } from "../core/HanzlaPills";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Narrative Split Presenter (`@ANYWAYHANZLA` Currency Counter & Macro Newspaper + Stamp):
 * - `shock_freight_chart`: Cobalt dark counter stage + flying banknotes shooting up beside shocked reaction host (`sheet-07 #158..#164`)!
 * - `duty_stamper`: Sunlit Macro Gazette Newspaper + sweeping yellow highlighter + 3D Wooden Rubber Stamp descending onto `"0% DUTY"` (`sheet-04 #75..#91` & `sheet-05 #116`)!
 */
export const SplitEvidencePresenter: React.FC<SceneModuleProps> = ({ beat, palette, globalFrame, voRig }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const gradId = `hanzlaGoldGrad_${uid}`;
  const clipId = `freightClip_${uid}`;
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const preset = beat.visualData?.actionPreset;
  const p = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);

  if (preset === "vertical_packet_scroll") {
    const scrollP = interpolate(frame, [4, Math.max(24, beatFrames - 6)], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.25, 1, 0.5, 1),
    });
    const panY = Math.round((1 - scrollP) * (isVertical ? 260 : 190));

    return (
      <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 30%, #0F2744 0%, #060D1A 80%)", overflow: "hidden" }}>
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 24,
            transform: `translate3d(0, ${panY}px, 0)`,
          }}
        >
          {/* Top Destination: 3D Isometric Server / Hub Stack */}
          <div
            style={{
              width: isVertical ? 420 : 480,
              padding: "20px 26px",
              backgroundColor: "#0B192C",
              border: "3px solid #38BDF8",
              boxShadow: "0 18px 40px rgba(56,189,248,0.28)",
              borderRadius: 14,
              textAlign: "center",
            }}
          >
            <CapsulePill text={beat.visualData?.statValue || "CORE INFRASTRUCTURE"} color="blue" sizePx={20} startFrame={6} />
            <div style={{ marginTop: 10 }}>
              <HinglishText text={beat.typography?.headline || "CLOUD SERVER STACK"} sizePx={isVertical ? 42 : 36} variant="display" align="center" color="#F8FAFC" />
            </div>
          </div>

          {/* Rising Neon Pink/Cyan Data Packets (`Video 7 V10` motif) */}
          <div style={{ position: "relative", width: 120, height: 150, overflow: "hidden", display: "flex", justifyContent: "center" }}>
            <div style={{ position: "absolute", width: 6, height: "100%", backgroundColor: "rgba(236,72,153,0.35)" }} />
            {[0, 1, 2].map((i) => {
              const yShift = 140 - ((frame * 5.2 + i * 50) % 160);
              return (
                <div
                  key={i}
                  style={{
                    position: "absolute",
                    top: yShift,
                    width: 44,
                    height: 22,
                    borderRadius: 6,
                    backgroundColor: "#EC4899",
                    border: "2px solid #FBCFE8",
                    boxShadow: "0 0 14px rgba(236,72,153,0.75)",
                  }}
                />
              );
            })}
          </div>

          {/* Source Device Node */}
          <div
            style={{
              width: isVertical ? 320 : 360,
              padding: "16px 22px",
              backgroundColor: "#1E293B",
              border: "3px solid #EC4899",
              borderRadius: 20,
              textAlign: "center",
            }}
          >
            <HinglishText text={beat.visualData?.caption || "USER REQUEST SIGNAL"} sizePx={22} variant="mono" weight={800} align="center" color="#F9A8D4" />
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  if (preset === "shock_freight_chart") {
    const spikeP = interpolate(frame, [4, Math.max(24, beatFrames * 0.72)], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    });
    const counterVal = Math.round(100 + spikeP * 1800);

    return (
      <AbsoluteFill style={{ background: "radial-gradient(circle at 68% 45%, #1D4ED8 0%, #091326 62%, #04070E 100%)", overflow: "hidden" }}>
        {/* Flying Banknotes shooting upward cleanly (`sheet-07 #160` effect) */}
        {Array.from({ length: 10 }).map((_, i) => {
          const cycle = (frame * 2.2 + i * 24) % 140;
          const bx = Math.round(width * (0.48 + random(`bx-${i}`) * 0.42));
          const by = Math.round(height - cycle * 7);
          const rot = Math.round((random(`br-${i}`) - 0.5) * 60 + frame * 2);
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: bx,
                top: by,
                width: 96,
                height: 46,
                borderRadius: 4,
                backgroundColor: "#DCFCE7",
                border: "2px solid #15803D",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: "V9Mono, monospace",
                fontWeight: 900,
                fontSize: 20,
                color: "#15803D",
                transform: `rotate(${rot}deg)`,
                opacity: 0.85,
                pointerEvents: "none",
              }}
            >
              $$$
            </div>
          );
        })}

        {/* Left: Shocked Host grounded at desk edge */}
        <div
          style={{
            position: "absolute",
            left: isVertical ? width * 0.14 : 44,
            top: isVertical ? 120 : undefined,
            bottom: isVertical ? undefined : 0,
            width: isVertical ? width * 0.72 : width * 0.38,
            height: isVertical ? height * 0.32 : height * 0.8,
            zIndex: 20,
          }}
        >
          <ArticulatedCharacter
            action="shocked_reaction"
            globalFrame={globalFrame}
            voRig={voRig}
            accentColor={palette.danger}
            sceneAmbientHex="#FACC15"
          />
        </div>

        {/* Right: Glowing Black-and-Gold Digital Rate Counter + Area Chart (`sheet-07 #158`) */}
        <div
          style={{
            position: "absolute",
            top: isVertical ? Math.round(height * 0.44) : 72,
            right: isVertical ? 54 : 60,
            left: isVertical ? 54 : Math.round(width * 0.43),
            backgroundColor: "rgba(15, 23, 42, 0.94)",
            border: "3px solid #FACC15",
            borderRadius: 18,
            boxShadow: "0 24px 60px rgba(0,0,0,0.7)",
            padding: isVertical ? 26 : 34,
            opacity: p,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <CapsulePill text="SPOT FREIGHT COST" color="red" sizePx={18} startFrame={4} />
            <CapsulePill text="LIVE SURGE" color="yellow" sizePx={16} startFrame={10} />
          </div>
          <ImpactTitle3D text={`+${counterVal.toLocaleString()}%`} sizePx={isVertical ? 88 : 96} color="#FACC15" shadowColor="#991B1B" startFrame={4} />

          <svg viewBox="0 0 560 200" preserveAspectRatio="none" style={{ width: "100%", height: isVertical ? 180 : 210, marginTop: 14, display: "block" }}>
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FACC15" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#FACC15" stopOpacity="0.02" />
              </linearGradient>
              <clipPath id={clipId}>
                <rect x="0" y="0" width={Math.round(560 * spikeP)} height="200" />
              </clipPath>
            </defs>
            <path d="M20 175 L145 170 L245 162 L345 138 L425 84 L520 18 L520 180 L20 180 Z" fill={`url(#${gradId})`} clipPath={`url(#${clipId})`} />
            <path d="M20 175 L145 170 L245 162 L345 138 L425 84 L520 18" fill="none" stroke="#FACC15" strokeWidth="7" strokeLinecap="round" clipPath={`url(#${clipId})`} />
          </svg>
        </div>
      </AbsoluteFill>
    );
  }

  // `duty_stamper`: Sunlit Macro Printed Gazette Newspaper + Sweeping Marker + Descending 3D Wooden Stamper!
  const stampDrop = getCurveProgress(frame, fps, "SPRING_SLAM", 14, Math.round(beatFrames * 0.34));
  const highlightSweep = interpolate(frame, [6, Math.round(beatFrames * 0.34)], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const handleOffsetY = Math.round((1 - stampDrop) * -280);
  const impactShake = stampDrop > 0.7 && stampDrop < 0.96 ? Math.sin(frame * 2.4) * 5 : 0;

  return (
    <AbsoluteFill style={{ transform: `translate3d(0, ${impactShake.toFixed(1)}px, 0)`, overflow: "hidden" }}>
      {/* Warm window sunlit diagonal beam overlay */}
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          background: "linear-gradient(125deg, rgba(254,243,199,0.35) 0%, rgba(254,243,199,0.0) 55%)",
          zIndex: 5,
        }}
      />

      <div
        style={{
          position: "absolute",
          top: isVertical ? Math.round(height * 0.44) : 64,
          right: isVertical ? 48 : 60,
          left: isVertical ? 48 : Math.round(width * 0.43),
          backgroundColor: "#F5F0E1",
          border: "2px solid #D6D0BE",
          boxShadow: "0 28px 65px rgba(0,0,0,0.45)",
          padding: isVertical ? 28 : 38,
          transform: `rotate(-1.2deg) scale(${(1.0 + frame * 0.0012).toFixed(4)})`,
        }}
      >
        <div style={{ borderBottom: "3px solid #14110E", paddingBottom: 8, marginBottom: 14, display: "flex", justifyContent: "space-between" }}>
          <HinglishText text="THE INDIA GAZETTE" sizePx={22} variant="mono" weight={900} color="#14110E" />
          <HinglishText text="NOTIF. 12/2026" sizePx={18} variant="mono" color="#DC2626" />
        </div>

        <HinglishText
          text={beat.typography?.headline || "CUSTOMS DUTY CUT"}
          sizePx={isVertical ? 60 : 54}
          variant="display"
          color="#DC2626"
        />

        {/* Animated Bright-Yellow Marker Highlight Sweep (`sheet-04 #76..#88`) */}
        <div style={{ marginTop: 18, padding: "12px 16px", position: "relative", overflow: "hidden", borderLeft: "5px solid #14110E" }}>
          <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${highlightSweep.toFixed(1)}%`, backgroundColor: "#FDE047" }} />
          <div style={{ position: "relative", zIndex: 1 }}>
            <HinglishText text="40 PETROCHEMICAL TARIFF LINES: METHANOL, STYRENE, PVC" sizePx={20} variant="mono" weight={900} color="#14110E" />
          </div>
        </div>

        {beat.visualData?.caption && (
          <div style={{ marginTop: 14 }}>
            <HinglishText text={beat.visualData.caption} sizePx={isVertical ? 30 : 24} variant="body" weight={600} color="#334155" />
          </div>
        )}

        {/* 3D Wooden Rubber Stamp Handle slamming onto the sheet (`sheet-05 #116` aesthetic!) */}
        <div
          style={{
            marginTop: 18,
            display: "flex",
            justifyContent: "flex-end",
            transform: `translate3d(0, ${handleOffsetY}px, 0)`,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
            {/* Turned Wooden Stamp Knob & Neck */}
            <div style={{ width: 34, height: 34, borderRadius: "50%", background: "radial-gradient(circle at 35% 30%, #D97706, #78350F)" }} />
            <div style={{ width: 18, height: 22, background: "linear-gradient(90deg, #92400E, #451A03)" }} />
            <CapsulePill text="0% DUTY / 40 ITEMS" color="red" sizePx={24} startFrame={Math.round(beatFrames * 0.34)} tiltDeg={-4} />
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
