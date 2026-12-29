import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CapsulePill, ImpactTitle3D } from "../../core/HanzlaPills";
import { HinglishText } from "../../core/HinglishTypography";
import { getCurveProgress } from "../../core/motionCurves.v9";
import type { SceneModuleProps } from "../sceneTypes";

/**
 * Narrative Opening Hook (`phone_to_petrol` & `petrol_to_port` — @ANYWAYHANZLA Split-Flap & Glossy Pill Craft):
 * - Beat 00 (`phone_to_petrol`): Silent character scrolling glowing phone + floating 3D Split-Flap Port Board & Glossy Pill!
 * - Beat 01 (`petrol_to_port`): Petrol pump fueling + glowing ₹ dispenser readout + 3D extruded 95% TRADE VOLUME + Green Pill!
 */
export const PhoneToPetrolHook: React.FC<SceneModuleProps> = ({ beat, palette: _palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const preset = beat.visualData?.actionPreset || "phone_to_petrol";
  const enter = getCurveProgress(frame, fps, "TACTILE_SNAP", 14, 0);

  if (preset === "phone_to_petrol") {
    const camZoom = interpolate(frame, [0, beatFrames], [1.02, 1.18], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.inOut(Easing.cubic),
    });
    const panX = interpolate(frame, [0, beatFrames], [0, -width * 0.03], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const phoneGlowPulse = 0.28 + Math.sin(frame * 0.35) * 0.12;
    const flapFlip = frame > 28;

    return (
      <AbsoluteFill style={{ backgroundColor: "#0D1117", overflow: "hidden" }}>
        <AbsoluteFill style={{ transform: `scale(${camZoom.toFixed(4)}) translate3d(${panX.toFixed(1)}px, 0, 0)` }}>
          <Img src={staticFile("assets/host/scene_phone_chair.jpg")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          <div
            style={{
              position: "absolute",
              left: "48%",
              top: "42%",
              width: 280,
              height: 280,
              borderRadius: "50%",
              background: `radial-gradient(circle, rgba(56,189,248,${phoneGlowPulse.toFixed(2)}) 0%, transparent 70%)`,
              mixBlendMode: "screen",
              pointerEvents: "none",
            }}
          />
        </AbsoluteFill>

        {/* Floating 3D Split-Flap Port/Trade Board (`sheet-01 #3..#8` aesthetic) */}
        <div
          style={{
            position: "absolute",
            right: isVertical ? 48 : 56,
            top: isVertical ? 100 : 48,
            width: isVertical ? width - 96 : 540,
            backgroundColor: "rgba(15, 23, 42, 0.92)",
            border: "2px solid rgba(56,189,248,0.45)",
            borderRadius: 12,
            padding: 20,
            boxShadow: "0 20px 50px rgba(0,0,0,0.65)",
            transform: `perspective(900px) rotateY(-8deg) translate3d(${Math.round((1 - enter) * 44)}px, 0, 0)`,
            opacity: enter,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <HinglishText text={beat.visualData?.statLabel || "SUPPLY STATUS"} sizePx={16} variant="mono" color="#94A3B8" />
            <CapsulePill text={beat.visualData?.statValue || "LIVE TELEMETRY"} color="blue" sizePx={16} startFrame={6} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", backgroundColor: "#1E293B", borderRadius: 8 }}>
            <HinglishText text={(beat.visualData?.routeCities || ["ORIGIN", "CRITICAL HUB"]).join(" -> ")} sizePx={22} variant="mono" weight={700} color="#F8FAFC" />
            <CapsulePill text={flapFlip ? (beat.visualData?.stampText || "AT RISK!") : "ONLINE"} color={flapFlip ? "red" : "green"} sizePx={17} startFrame={flapFlip ? 28 : 4} />
          </div>
          <div style={{ marginTop: 14 }}>
            <ImpactTitle3D text={beat.typography?.headline || "95% SEA ROUTE"} sizePx={isVertical ? 46 : 36} startFrame={10} />
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  // `petrol_to_port`: Daylight editorial petrol pump + rolling ₹ LED + glossy pills
  const panX = interpolate(frame, [0, beatFrames], [0, -width * 0.08], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const zoom = interpolate(frame, [0, beatFrames], [1.08, 1.18], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const pumpTotal = Math.round(
    interpolate(frame, [2, beatFrames * 0.85], [147, 950], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }),
  );

  return (
    <AbsoluteFill style={{ backgroundColor: "#EFE9DA", overflow: "hidden" }}>
      <AbsoluteFill style={{ transform: `scale(${zoom.toFixed(4)}) translate3d(${panX.toFixed(1)}px, 0, 0)` }}>
        <Img src={staticFile("assets/host/scene_petrol_pump.jpg")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        <div
          style={{
            position: "absolute",
            left: "73.8%",
            top: "33.6%",
            minWidth: 94,
            textAlign: "center",
            backgroundColor: "#090F1A",
            border: "2px solid #1E293B",
            boxShadow: "inset 0 0 12px rgba(74, 222, 128, 0.35)",
            padding: "4px 10px",
            transform: "translate(-50%, -50%)",
          }}
        >
          <HinglishText text={`₹${pumpTotal}`} sizePx={24} variant="mono" weight={700} color="#4ADE80" />
        </div>
      </AbsoluteFill>

      {/* Top-Left Impact Title + Glossy Pill (`@ANYWAYHANZLA` dark slate + green capsule) */}
      <div
        style={{
          position: "absolute",
          left: isVertical ? 54 : 58,
          top: isVertical ? 100 : 48,
          backgroundColor: "rgba(15, 23, 42, 0.88)",
          borderRadius: 14,
          border: "2px solid rgba(255,255,255,0.22)",
          boxShadow: "0 18px 40px rgba(0,0,0,0.45)",
          padding: "18px 26px",
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 10,
          opacity: enter,
        }}
      >
        <CapsulePill text="MARITIME LIFELINE" color="green" sizePx={18} startFrame={4} />
        <ImpactTitle3D text="95% TRADE VOLUME" sizePx={isVertical ? 58 : 48} color="#FACC15" startFrame={6} />
        <HinglishText text="MOVES THROUGH SEA PORTS" sizePx={19} variant="mono" color="#E2E8F0" />
      </div>
    </AbsoluteFill>
  );
};
