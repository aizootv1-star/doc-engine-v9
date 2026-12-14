import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { ArticulatedCharacter } from "../../characters/ArticulatedCharacter";
import { HinglishText } from "../../core/HinglishTypography";
import { RoughHighlighter } from "../../core/RoughHighlighter";
import { getCurveProgress } from "../../core/motionCurves.v9";
import type { SceneModuleProps } from "../sceneTypes";

/**
 * Beat 1A (`phone_to_petrol`) & Beat 1B (`petrol_to_port`):
 * Continuous physical camera flow:
 * - Part A: Character sitting in chair scrolling glowing smartphone -> camera glides toward screen -> pop-out 95% stat bubble.
 * - Part B: Continuous horizontal pan to Petrol Pump fueling car (rolling meter ₹104 -> ₹950) -> camera pulls up/right to Cargo Port ship!
 */
export const PhoneToPetrolHook: React.FC<SceneModuleProps> = ({ beat, palette, globalFrame, voRig }) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  const preset = beat.visualData?.actionPreset || "phone_to_petrol";
  const enter = getCurveProgress(frame, fps, "TACTILE_SNAP", 14, 0);

  if (preset === "phone_to_petrol") {
    // Continuous camera dolly-in toward the scrolling phone & pop-out notification card
    const camZoom = interpolate(frame, [0, durationInFrames], [1.0, 1.24], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.inOut(Easing.cubic),
    });
    const camShiftX = interpolate(frame, [0, durationInFrames], [0, -width * 0.06], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const cardPop = getCurveProgress(frame, fps, "SPRING_SLAM", 16, 18);

    return (
      <AbsoluteFill style={{ backgroundColor: "#141821", overflow: "hidden" }}>
        {/* Warm sunlit room wall + window diagonal light beam */}
        <AbsoluteFill
          style={{
            background: "radial-gradient(circle at 65% 35%, #2B3447 0%, #141821 78%)",
            transform: `scale(${camZoom.toFixed(4)}) translate3d(${camShiftX.toFixed(1)}px, 0, 0)`,
          }}
        >
          {/* Room window grid shadow */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              backgroundImage:
                "linear-gradient(-25deg, rgba(56,189,248,0.06) 0%, transparent 45%, rgba(251,191,36,0.06) 100%)",
            }}
          />
          {/* Floor plank */}
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: isVertical ? 420 : 210,
              backgroundColor: "#251B14",
              borderTop: "4px solid #0B0D12",
            }}
          />

          {/* Chair-seated articulated character scrolling smartphone */}
          <div
            style={{
              position: "absolute",
              left: isVertical ? width * 0.08 : width * 0.14,
              bottom: isVertical ? 320 : 120,
              width: isVertical ? 540 : 620,
              height: isVertical ? 540 : 620,
            }}
          >
            <ArticulatedCharacter
              action="seated_phone"
              globalFrame={globalFrame}
              voRig={voRig}
              accentColor={palette.danger}
            />
          </div>

          {/* Floating UI Pop-Out from Phone Screen */}
          <div
            style={{
              position: "absolute",
              right: isVertical ? 72 : width * 0.11,
              top: isVertical ? 140 : 150,
              width: isVertical ? width - 144 : 580,
              backgroundColor: "#FBF8F0",
              border: "3px solid #14110E",
              boxShadow: "10px 10px 0 #C8321A",
              padding: isVertical ? 28 : 34,
              transform: `scale(${(0.84 + cardPop * 0.16).toFixed(4)}) translate3d(${Math.round((1 - enter) * 50)}px, 0, 0)`,
              opacity: enter,
            }}
          >
            <HinglishText text="DAILY LIFE // SUPPLY CHAIN" sizePx={20} variant="mono" color={palette.accent} />
            <div style={{ marginTop: 8 }}>
              <HinglishText
                text={beat.typography?.headline || "AAPKE PHONE SE..."}
                sizePx={isVertical ? 72 : 58}
                variant="display"
                color="#14110E"
              />
            </div>
            <RoughHighlighter width={300} height={18} kind="underline" color={palette.danger} startFrame={16} />
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
    );
  }

  // Part B: `petrol_to_port` — Character fueling car at Petrol Pump + rising fuel gauge -> Ship & 95% reveal
  const panX = interpolate(frame, [0, durationInFrames], [0, -width * 0.14], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const pumpTotal = Math.round(interpolate(frame, [0, durationInFrames * 0.75], [100, 950], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  }));
  const wheelSpin = frame * 8;

  return (
    <AbsoluteFill style={{ backgroundColor: "#EFE9DA", overflow: "hidden" }}>
      {/* Continuous scrolling forecourt & port backdrop */}
      <AbsoluteFill
        style={{
          width: width * 1.3,
          transform: `translate3d(${panX.toFixed(1)}px, 0, 0)`,
        }}
      >
        {/* Sky gradient & distant port cranes */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(180deg, #E2E8F0 0%, #F3EDE0 62%, #334155 62%, #1E293B 100%)",
          }}
        />

        {/* Animated Petrol Dispenser Tower */}
        <div
          style={{
            position: "absolute",
            left: isVertical ? 90 : 190,
            bottom: isVertical ? 410 : 210,
            width: 170,
            height: 310,
            backgroundColor: "#C8321A",
            border: "4px solid #14110E",
            boxShadow: "8px 8px 0 #14110E",
            padding: 14,
          }}
        >
          <div style={{ backgroundColor: "#111215", padding: "10px 8px", border: "2px solid #FBF8F0" }}>
            <HinglishText text={`₹${pumpTotal}`} sizePx={34} variant="mono" weight={700} color="#4ADE80" align="center" />
            <HinglishText text="FUEL METER" sizePx={13} variant="mono" color="#94A3B8" align="center" />
          </div>
        </div>

        {/* Character holding nozzle pumping petrol */}
        <div
          style={{
            position: "absolute",
            left: isVertical ? 230 : 340,
            bottom: isVertical ? 360 : 165,
            width: 420,
            height: 360,
            zIndex: 10,
          }}
        >
          <ArticulatedCharacter
            action="fueling_car"
            globalFrame={globalFrame}
            voRig={voRig}
            accentColor={palette.danger}
          />
        </div>

        {/* Sleek Vector Car beside Pump */}
        <svg
          viewBox="0 0 380 180"
          style={{
            position: "absolute",
            left: isVertical ? 470 : 660,
            bottom: isVertical ? 380 : 185,
            width: 420,
            height: 200,
          }}
        >
          <path d="M24 125 L54 70 L145 52 L248 56 L332 88 L356 125 Z" fill="#1D4E5F" stroke="#14110E" strokeWidth="5" />
          <path d="M78 74 L145 58 L224 62 L262 88 L72 88 Z" fill="#BAE6FD" stroke="#14110E" strokeWidth="3.5" />
          {/* Spinning wheels */}
          <g transform={`translate(96 132) rotate(${wheelSpin})`}>
            <circle cx="0" cy="0" r="32" fill="#111215" stroke="#14110E" strokeWidth="4" />
            <circle cx="0" cy="0" r="14" fill="#E2E8F0" />
            <line x1="-12" y1="0" x2="12" y2="0" stroke="#14110E" strokeWidth="3" />
          </g>
          <g transform={`translate(284 132) rotate(${wheelSpin})`}>
            <circle cx="0" cy="0" r="32" fill="#111215" stroke="#14110E" strokeWidth="4" />
            <circle cx="0" cy="0" r="14" fill="#E2E8F0" />
            <line x1="-12" y1="0" x2="12" y2="0" stroke="#14110E" strokeWidth="3" />
          </g>
        </svg>

        {/* Bold Editorial Stamp Panel */}
        <div
          style={{
            position: "absolute",
            right: isVertical ? 80 : width * 0.24,
            top: isVertical ? 120 : 64,
            backgroundColor: "#FBF8F0",
            border: "3px solid #14110E",
            boxShadow: "8px 8px 0 #14110E",
            padding: "20px 30px",
            transform: `scale(${(0.9 + enter * 0.1).toFixed(4)})`,
          }}
        >
          <HinglishText text="95% TRADE VOLUME" sizePx={isVertical ? 64 : 52} variant="display" color={palette.danger} />
          <HinglishText text="MOVES THROUGH SEA PORTS" sizePx={24} variant="mono" color="#14110E" />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
