import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ArticulatedCharacter } from "../../characters/ArticulatedCharacter";
import { HinglishText } from "../../core/HinglishTypography";
import { getCurveProgress } from "../../core/motionCurves.v9";
import type { SceneModuleProps } from "../sceneTypes";

/**
 * Shared Breaking News Studio Broadcast JSX (used BOTH inside the wall TV screen
 * and full-screen once the camera dollies into the TV!).
 */
const BreakingNewsStudioContent: React.FC<{
  width: number;
  height: number;
  isVertical: boolean;
  globalFrame: number;
  voRig: SceneModuleProps["voRig"];
  lockDrop: number;
  lockShockwave: number;
  headline?: string;
  tickerTag?: string;
  lockLabel?: string;
}> = ({ width, height, isVertical, globalFrame, voRig, lockDrop, lockShockwave, headline, tickerTag, lockLabel }) => {
  return (
    <div style={{ width, height, backgroundColor: "#0A192F", position: "relative", overflow: "hidden" }}>
      {/* Live News Top Ticker Banner */}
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
        <HinglishText text={headline || "BREAKING BRIEF // LIVE"} sizePx={isVertical ? 40 : 34} variant="display" color="#FBF8F0" />
        <HinglishText text={tickerTag || "SUPPLY CHAIN WATCH"} sizePx={22} variant="mono" color="#FEF08A" />
      </div>

      {/* Left: Studio-Grade Nano Banana Talking News Anchor (`host_anchor.png` + real M0..M4 mouth!) */}
      <div
        style={{
          position: "absolute",
          left: isVertical ? 40 : 54,
          bottom: isVertical ? 280 : 96,
          width: isVertical ? width * 0.45 : width * 0.42,
          height: isVertical ? height * 0.38 : height * 0.74,
          zIndex: 20,
        }}
      >
        <ArticulatedCharacter
          action="anchor_desk"
          pose="neutral_explain"
          globalFrame={globalFrame}
          voRig={voRig}
          accentColor="#C8321A"
          sceneAmbientHex="#93C5FD"
        />
      </div>

      {/* Anchor Desk Ledge */}
      <div
        style={{
          position: "absolute",
          left: 0,
          width: isVertical ? "100%" : "48%",
          bottom: isVertical ? 235 : 0,
          height: isVertical ? 60 : 108,
          backgroundColor: "#1E293B",
          borderTop: "5px solid #38BDF8",
          zIndex: 22,
        }}
      />

      {/* Right: Satellite Shaded Relief + Dropping Red/Steel PADLOCK (`ताला`) */}
      <div
        style={{
          position: "absolute",
          right: isVertical ? 48 : 54,
          top: isVertical ? 140 : 116,
          width: isVertical ? width - 96 : width * 0.47,
          height: isVertical ? height * 0.36 : height * 0.68,
          backgroundColor: "#04101A",
          border: "4px solid #FBF8F0",
          boxShadow: "10px 10px 0 #14110E",
          overflow: "hidden",
        }}
      >
        <Img
          src={staticFile("assets/host/sat_africa_europe.jpg")}
          style={{ width: "100%", height: "100%", objectFit: "cover", transform: "scale(1.12)" }}
        />
        <svg viewBox="0 0 1000 562.5" preserveAspectRatio="xMidYMid slice" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          <path
            d="M825,307 L548,206 L495,174 L452,198"
            stroke="#EF4444"
            strokeWidth="5"
            strokeDasharray="10 7"
            fill="none"
          />
          <circle
            cx={495}
            cy={174}
            r={16 + lockShockwave * 48}
            fill="none"
            stroke="#EF4444"
            strokeWidth="4"
            opacity={1 - lockShockwave * 0.65}
          />
        </svg>

        {/* Dropping Padlock (`ताला`) over critical route node */}
        <div
          style={{
            position: "absolute",
            left: "49.5%",
            top: "31%",
            opacity: Math.min(1, lockDrop * 2.2),
            transform: `translate(-50%, ${Math.round(-190 + lockDrop * 140)}%) scale(${(1.25 - lockDrop * 0.25).toFixed(3)})`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          }}
        >
          <svg width="150" height="175" viewBox="0 0 160 190">
            <path
              d={`M46 ${82 - (1 - lockDrop) * 26} V52 A34 34 0 0 1 114 52 V${82 - (1 - lockDrop) * 26}`}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="16"
              strokeLinecap="round"
            />
            <rect x="24" y="78" width="112" height="92" rx="14" fill="#C8321A" stroke="#14110E" strokeWidth="5" />
            <circle cx="80" cy="116" r="12" fill="#14110E" />
            <path d="M74 122 L70 148 H90 L86 122 Z" fill="#14110E" />
          </svg>
          <div style={{ backgroundColor: "#111215", border: "2px solid #FBF8F0", padding: "4px 16px" }}>
            <HinglishText text={lockLabel || "NODE LOCKED"} sizePx={22} variant="mono" weight={700} color="#F87171" />
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Beat 2 (`tv_news_lock`):
 * 1) Shows real editorial living room illustration (`scene_living_room_tv.jpg`): character in armchair watching TV.
 * 2) Breaking News broadcast plays LIVE inside the TV screen bezel!
 * 3) Continuous smooth camera dolly zoom pushes directly into the TV -> reveals full-screen Breaking News anchor
 *    talking while crimson Padlock slams onto the critical route map!
 */
export const LivingRoomTvNewsLock: React.FC<SceneModuleProps> = ({ beat, globalFrame, voRig }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;

  const pushStart = 8;
  const pushEnd = Math.round(beatFrames * 0.44);
  const pushProgress = interpolate(frame, [pushStart, pushEnd], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  const lockDrop = getCurveProgress(frame, fps, "SPRING_SLAM", 16, pushEnd + 2);
  const lockShockwave = getCurveProgress(frame, fps, "TACTILE_SNAP", 20, pushEnd + 8);

  // Camera dollies straight toward the exact center of the wall TV screen `(68.3%, 35.8%)`
  const roomScale = interpolate(pushProgress, [0, 1], [1.0, 2.95]);
  const roomOpacity = interpolate(pushProgress, [0.76, 1.0], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const stageScaleX = width / 1920;
  const stageScaleY = height / 1080;

  return (
    <AbsoluteFill style={{ backgroundColor: "#0A192F", overflow: "hidden" }}>
      {/* Full-screen Breaking News broadcast (underneath living room zoom-out layer) */}
      <BreakingNewsStudioContent
        width={width}
        height={height}
        isVertical={isVertical}
        globalFrame={globalFrame}
        voRig={voRig}
        lockDrop={lockDrop}
        lockShockwave={lockShockwave}
        headline={beat.typography?.headline}
        tickerTag={beat.visualData?.statLabel}
        lockLabel={beat.visualData?.stampText}
      />

      {/* Living room over-the-shoulder shot zooming seamlessly INTO the wall TV screen */}
      {roomOpacity > 0.01 && (
        <AbsoluteFill
          style={{
            opacity: roomOpacity,
            transformOrigin: "68.3% 35.8%",
            transform: `scale(${roomScale.toFixed(4)})`,
            zIndex: 35,
          }}
        >
          {isVertical ? (
            <Img
              src={staticFile("assets/host/scene_living_room_tv.jpg")}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            <div
              style={{
                width: 1920,
                height: 1080,
                position: "relative",
                transformOrigin: "0 0",
                transform: `scale(${stageScaleX.toFixed(6)}, ${stageScaleY.toFixed(6)})`,
              }}
            >
              <Img
                src={staticFile("assets/host/scene_living_room_tv.jpg")}
                style={{ width: 1920, height: 1080, objectFit: "fill", display: "block" }}
              />
              {/* Exact homography CSS matrix3d mapping 1920x1080 broadcast flush inside the TV bezel */}
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  width: 1920,
                  height: 1080,
                  overflow: "hidden",
                  transformOrigin: "0 0",
                  transform:
                    "matrix3d(0.21104810,-0.03771405,0,-0.00008290,0,0.37037037,0,0,0,0,1,0,978.57142857,175.71428571,0,1)",
                  boxShadow: "0 0 22px rgba(200,50,26,0.32)",
                }}
              >
                <BreakingNewsStudioContent
                  width={1920}
                  height={1080}
                  isVertical={false}
                  globalFrame={globalFrame}
                  voRig={voRig}
                  lockDrop={0.12}
                  lockShockwave={0}
                />
              </div>
            </div>
          )}
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
