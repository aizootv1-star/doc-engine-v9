import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { ArticulatedCharacter } from "../../characters/ArticulatedCharacter";
import { HinglishText } from "../../core/HinglishTypography";
import { getCurveProgress } from "../../core/motionCurves.v9";
import { CITY_COORDS, WORLD_LAND_PATHS, projectLonLat } from "../../data/worldLandPaths";
import type { SceneModuleProps } from "../sceneTypes";

/**
 * Beat 2 (`tv_news_lock`):
 * Two continuous phases inside one seamless dolly camera push:
 * 1) 0..38% of beat: Character sits in armchair watching glowing TV -> camera pushes into the TV frame.
 * 2) 38..100% of beat: Inside live "BREAKING NEWS" screen -> Articulated talking anchor (`M0..M4`)
 *    reports while a giant steel/vermilion PADLOCK (`ताला`) drops onto the Strait of Hormuz map and snaps LOCKED!
 */
export const LivingRoomTvNewsLock: React.FC<SceneModuleProps> = ({ beat, palette, globalFrame, voRig }) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const isVertical = height > width;

  const pushFrame = Math.round(durationInFrames * 0.34);
  const pushProgress = interpolate(frame, [12, pushFrame], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  // Padlock slam starts smoothly right after zooming into the TV news broadcast
  const lockDrop = getCurveProgress(frame, fps, "SPRING_SLAM", 16, pushFrame + 8);
  const lockShockwave = getCurveProgress(frame, fps, "TACTILE_SNAP", 20, pushFrame + 14);

  // Camera dolly scale zooms straight into the TV center
  const dollyScale = interpolate(pushProgress, [0, 1], [0.56, 1.0]);
  const hormuz = projectLonLat(56.25, 26.56);
  const dubai = projectLonLat(CITY_COORDS.DUBAI[0], CITY_COORDS.DUBAI[1]);
  const mumbai = projectLonLat(CITY_COORDS.MUMBAI[0], CITY_COORDS.MUMBAI[1]);

  return (
    <AbsoluteFill style={{ backgroundColor: "#0D1117", overflow: "hidden" }}>
      {/* Living Room Frame surrounding the TV as camera pushes in */}
      <AbsoluteFill
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {/* TV Studio Screen (scales up seamlessly from mid-room TV -> full screen broadcast!) */}
        <div
          style={{
            width,
            height,
            transform: `scale(${dollyScale.toFixed(4)}) translate3d(0, ${Math.round((1 - pushProgress) * -90)}px, 0)`,
            border: `${Math.round((1 - pushProgress) * 28)}px solid #1E293B`,
            boxShadow: pushProgress < 0.95 ? "0 0 90px rgba(200,50,26,0.45)" : "none",
            backgroundColor: "#0A192F",
            position: "relative",
            overflow: "hidden",
          }}
        >
          {/* Newsroom Split Screen: Left Articulated Anchor / Right Strait of Hormuz Map + Padlock */}
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: isVertical ? 110 : 88,
              backgroundColor: "#C8321A",
              borderBottom: "4px solid #14110E",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0 48px",
              zIndex: 30,
            }}
          >
            <HinglishText text="BREAKING NEWS // FEB 2026" sizePx={isVertical ? 40 : 34} variant="display" color="#FBF8F0" />
            <HinglishText text="HORMUZ MARITIME ALERT" sizePx={22} variant="mono" color="#FEF08A" />
          </div>

          {/* Left: Articulated Animated News Anchor at Desk (`M0..M4` real mouth!) */}
          <div
            style={{
              position: "absolute",
              left: isVertical ? 40 : 64,
              bottom: isVertical ? 280 : 110,
              width: isVertical ? width * 0.44 : width * 0.4,
              height: isVertical ? height * 0.36 : height * 0.68,
              zIndex: 20,
            }}
          >
            <ArticulatedCharacter
              action="anchor_desk"
              pose="point_exhibit"
              globalFrame={globalFrame}
              voRig={voRig}
              accentColor="#C8321A"
            />
          </div>
          {/* Studio Anchor Desk */}
          <div
            style={{
              position: "absolute",
              left: 0,
              width: isVertical ? "100%" : "48%",
              bottom: isVertical ? 235 : 0,
              height: isVertical ? 60 : 120,
              backgroundColor: "#1E293B",
              borderTop: "5px solid #38BDF8",
              zIndex: 22,
            }}
          />

          {/* Right: Strait of Hormuz Dark GeoMap + Dropping Red/Gold PADLOCK (`ताला`) */}
          <div
            style={{
              position: "absolute",
              right: isVertical ? 48 : 54,
              top: isVertical ? 140 : 116,
              width: isVertical ? width - 96 : width * 0.47,
              height: isVertical ? height * 0.36 : height * 0.68,
              backgroundColor: "#071A26",
              border: "4px solid #FBF8F0",
              boxShadow: "10px 10px 0 #14110E",
              overflow: "hidden",
            }}
          >
            <svg viewBox="1120 260 320 200" style={{ width: "100%", height: "100%" }}>
              <g fill="#1B313C" stroke="#38BDF8" strokeWidth="1.2">
                {WORLD_LAND_PATHS.map((d, i) => (
                  <path key={i} d={d} />
                ))}
              </g>
              {/* Route blocked at Hormuz */}
              <path
                d={`M${mumbai[0]},${mumbai[1]} L${dubai[0]},${dubai[1]} L${hormuz[0]},${hormuz[1]}`}
                stroke="#C8321A"
                strokeWidth="3.5"
                strokeDasharray="6 4"
                fill="none"
              />
              <circle cx={hormuz[0]} cy={hormuz[1]} r={8 + lockShockwave * 24} fill="none" stroke="#C8321A" strokeWidth="2.5" opacity={1 - lockShockwave * 0.6} />
            </svg>

            {/* Dropping Padlock (`ताला`) over Hormuz */}
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                opacity: Math.min(1, lockDrop * 2.2),
                transform: `translate(-50%, ${Math.round(-190 + lockDrop * 140)}%) scale(${(1.25 - lockDrop * 0.25).toFixed(3)})`,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
              }}
            >
              <svg width="160" height="190" viewBox="0 0 160 190">
                {/* Shackle drops down slightly as it clicks shut */}
                <path
                  d={`M46 ${82 - (1 - lockDrop) * 26} V52 A34 34 0 0 1 114 52 V${82 - (1 - lockDrop) * 26}`}
                  fill="none"
                  stroke="#E2E8F0"
                  strokeWidth="16"
                  strokeLinecap="round"
                />
                {/* Heavy Red Lock Body */}
                <rect x="24" y="78" width="112" height="92" rx="14" fill="#C8321A" stroke="#14110E" strokeWidth="5" />
                <circle cx="80" cy="116" r="12" fill="#14110E" />
                <path d="M74 122 L70 148 H90 L86 122 Z" fill="#14110E" />
              </svg>
              <div style={{ backgroundColor: "#111215", border: "2px solid #FBF8F0", padding: "4px 16px" }}>
                <HinglishText text="HORMUZ LOCKED" sizePx={22} variant="mono" weight={700} color="#F87171" />
              </div>
            </div>
          </div>
        </div>

        {/* Viewer sitting on armchair watching the TV (fades out cleanly once camera enters screen) */}
        {pushProgress < 0.85 && (
          <div
            style={{
              position: "absolute",
              bottom: -20,
              left: "50%",
              width: 340,
              height: 340,
              transform: `translate(-50%, ${Math.round(pushProgress * 180)}px) scale(${(1 + pushProgress * 0.45).toFixed(3)})`,
              opacity: Math.max(0, 1 - pushProgress * 1.25),
              zIndex: 40,
              pointerEvents: "none",
            }}
          >
            <ArticulatedCharacter action="seated_tv_back" globalFrame={globalFrame} voRig={voRig} />
          </div>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
