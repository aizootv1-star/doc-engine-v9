import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../../core/HinglishTypography";
import { RoughHighlighter } from "../../core/RoughHighlighter";
import { getCurveProgress } from "../../core/motionCurves.v9";
import type { SceneModuleProps } from "../sceneTypes";

/**
 * High-Craft Narrative Hook (`phone_to_petrol` & `petrol_to_port`):
 * - `phone_to_petrol`: Uses rich editorial illustration `assets/host/scene_phone_chair.jpg`
 *   (character sits silently absorbed scrolling glowing smartphone, ZERO fake talking mouth!)
 *   with continuous smooth camera dolly push + glowing phone reflection & pop-out headline card.
 * - `petrol_to_port`: Uses rich daylight illustration `assets/host/scene_petrol_pump.jpg`
 *   (same character fueling teal car at petrol pump) with continuous horizontal pan, ticking ₹147..₹950 LED meter overlay,
 *   and crane pull-up stamp (`95% TRADE VOLUME`).
 */
export const PhoneToPetrolHook: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const preset = beat.visualData?.actionPreset || "phone_to_petrol";
  const enter = getCurveProgress(frame, fps, "TACTILE_SNAP", 14, 0);

  if (preset === "phone_to_petrol") {
    // Smooth continuous camera push toward the silent scrolling man + glowing screen ambient flicker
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
    const cardPop = getCurveProgress(frame, fps, "SPRING_SLAM", 16, 12);

    return (
      <AbsoluteFill style={{ backgroundColor: "#0D1117", overflow: "hidden" }}>
        {/* Full-frame illustrated cozy room scene */}
        <AbsoluteFill
          style={{
            transform: `scale(${camZoom.toFixed(4)}) translate3d(${panX.toFixed(1)}px, 0, 0)`,
          }}
        >
          <Img
            src={staticFile("assets/host/scene_phone_chair.jpg")}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
          {/* Animated blue phone screen reflection cast softly near hands/face */}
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

        {/* Localized top-right editorial plaque without covering the character */}
        <div
          style={{
            position: "absolute",
            right: isVertical ? 64 : 68,
            top: isVertical ? 110 : 58,
            width: isVertical ? width - 128 : 500,
            backgroundColor: "rgba(251, 248, 240, 0.96)",
            border: "3px solid #14110E",
            boxShadow: "9px 9px 0 #C8321A",
            padding: isVertical ? 26 : 30,
            transform: `scale(${(0.88 + cardPop * 0.12).toFixed(4)}) translate3d(${Math.round((1 - enter) * 40)}px, 0, 0)`,
            opacity: enter,
          }}
        >
          <HinglishText text="DAILY LIFE // SUPPLY CHAIN" sizePx={18} variant="mono" color={palette.accent} />
          <div style={{ marginTop: 6 }}>
            <HinglishText
              text={beat.typography?.headline || "95% SEA DEPENDENCE"}
              sizePx={isVertical ? 68 : 50}
              variant="display"
              color="#14110E"
            />
          </div>
          <RoughHighlighter width={260} height={16} kind="underline" color={palette.danger} startFrame={14} />
        </div>
      </AbsoluteFill>
    );
  }

  // `petrol_to_port`: Daylight editorial petrol station scene + live rolling LED meter + camera pan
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
      <AbsoluteFill
        style={{
          transform: `scale(${zoom.toFixed(4)}) translate3d(${panX.toFixed(1)}px, 0, 0)`,
        }}
      >
        <Img
          src={staticFile("assets/host/scene_petrol_pump.jpg")}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />

        {/* Animated rolling LED rupee ticker inset inside the right dispenser screen */}
        <div
          style={{
            position: "absolute",
            left: "73.8%",
            top: "33.6%",
            minWidth: 92,
            textAlign: "center",
            backgroundColor: "#090F1A",
            border: "2px solid #1E293B",
            boxShadow: "inset 0 0 10px rgba(74, 222, 128, 0.25)",
            padding: "4px 10px",
            transform: "translate(-50%, -50%)",
          }}
        >
          <HinglishText text={`₹${pumpTotal}`} sizePx={24} variant="mono" weight={700} color="#4ADE80" />
        </div>
      </AbsoluteFill>

      {/* Top-Left Stamp Banner (`V01` / `V08` editorial stamp feel) */}
      <div
        style={{
          position: "absolute",
          left: isVertical ? 64 : 64,
          top: isVertical ? 110 : 54,
          backgroundColor: "#FBF8F0",
          border: "3px solid #14110E",
          boxShadow: "8px 8px 0 #C8321A",
          padding: "18px 28px",
          transform: `scale(${(0.9 + enter * 0.1).toFixed(4)})`,
          opacity: enter,
        }}
      >
        <HinglishText text="95% TRADE VOLUME" sizePx={isVertical ? 62 : 48} variant="display" color={palette.danger} />
        <HinglishText text="MOVES THROUGH SEA PORTS" sizePx={20} variant="mono" color="#14110E" />
      </div>
    </AbsoluteFill>
  );
};
