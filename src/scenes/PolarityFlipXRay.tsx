import React from "react";
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Maritime Corridor Lockdown (`PolarityFlipXRay` — V13/V19 Craft):
 * - Rich illustrated chained industrial container port gate (`scene_supply_chain_locked.jpg`) pushing forward.
 * - Glowing energy/supply circuit traces snap shut on `jamFrame` as a heavy crimson padlock shockwave locks down!
 */
export const PolarityFlipXRay: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const wipe = getCurveProgress(frame, fps, "WHIP_PAN", Math.min(14, beat.enterFrames), 0);

  const jamFrame = Math.round(beatFrames * 0.40);
  const lockDrop = getCurveProgress(frame, fps, "SPRING_SLAM", 14, jamFrame - 4);
  const isJammed = frame >= jamFrame;
  const pushScale = interpolate(frame, [0, beatFrames], [1.02, 1.15], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const impactShake = lockDrop > 0.65 && lockDrop < 0.96 ? Math.sin(frame * 2.4) * 5 : 0;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.carbonBg,
        clipPath: `inset(0 0 ${Math.round((1 - wipe) * 100)}% 0)`,
        transform: `translate3d(0, ${impactShake.toFixed(1)}px, 0)`,
        overflow: "hidden",
      }}
    >
      {/* Full-bleed chained nocturnal port lockdown illustration */}
      <AbsoluteFill style={{ transform: `scale(${pushScale.toFixed(4)})` }}>
        <Img
          src={staticFile("assets/host/scene_supply_chain_locked.jpg")}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
        <AbsoluteFill
          style={{
            background:
              "linear-gradient(90deg, rgba(17,18,21,0.18) 0%, rgba(17,18,21,0.32) 45%, rgba(17,18,21,0.86) 100%)",
          }}
        />
      </AbsoluteFill>

      {/* Live Energy + Supply Chain X-Ray Telemetry Overlay + Lock Flash */}
      <AbsoluteFill
        style={{
          padding: isVertical ? "110px 64px 300px" : "60px 80px 120px",
          display: "flex",
          flexDirection: isVertical ? "column" : "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 32,
        }}
      >
        {/* Left: Energy & Supply Conduit HUD Ring slamming shut */}
        <div
          style={{
            flex: isVertical ? "0 0 auto" : "0 0 42%",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <svg viewBox="0 0 320 260" style={{ width: isVertical ? 320 : 400, height: "auto" }}>
            <circle
              cx="160"
              cy="130"
              r={72 + (isJammed ? Math.sin(frame * 0.4) * 4 : 0)}
              fill="rgba(17, 18, 21, 0.55)"
              stroke={isJammed ? "#EF4444" : "#38BDF8"}
              strokeWidth="4"
              strokeDasharray="12 8"
            />
            <line x1="20" y1="130" x2="108" y2="130" stroke={isJammed ? "#EF4444" : "#38BDF8"} strokeWidth="5" />
            <line x1="212" y1="130" x2="300" y2="130" stroke={isJammed ? "#EF4444" : "#38BDF8"} strokeWidth="5" />
            <g transform={`translate(160 ${Math.round(60 + lockDrop * 52)})`} opacity={Math.min(1, lockDrop * 2)}>
              <path d="M-24 0 V-22 A24 24 0 0 1 24 -22 V0" fill="none" stroke="#F8FAFC" strokeWidth="9" strokeLinecap="round" />
              <rect x="-38" y="0" width="76" height="58" rx="9" fill="#C8321A" stroke="#14110E" strokeWidth="4" />
              <circle cx="0" cy="24" r="8" fill="#14110E" />
            </g>
          </svg>
        </div>

        {/* Right: Sharp Editorial Classified Verdict Plaque */}
        <div
          style={{
            flex: isVertical ? "0 0 auto" : "1 1 52%",
            border: `3px solid ${palette.danger}`,
            padding: isVertical ? 32 : 40,
            backgroundColor: "rgba(20, 22, 28, 0.94)",
            boxShadow: `10px 10px 0 ${palette.danger}`,
          }}
        >
          <HinglishText text={isJammed ? "CHOKEPOINT STATUS: LOCKED" : "ENERGY + SUPPLY CHAIN"} sizePx={20} variant="mono" color={palette.danger} />
          <div style={{ marginTop: 12 }}>
            <HinglishText
              text={beat.typography?.headline || "90% HORMUZ DROP"}
              sizePx={isVertical ? 80 : 62}
              variant="display"
              color="#FBF8F0"
            />
          </div>
          {beat.visualData?.caption && (
            <div style={{ marginTop: 16 }}>
              <HinglishText text={beat.visualData.caption} sizePx={isVertical ? 40 : 28} variant="body" weight={600} color="#E7E1D3" />
            </div>
          )}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
