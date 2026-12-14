import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { RoughHighlighter } from "../core/RoughHighlighter";
import { getCurveProgress, stepped12FpsWave } from "../core/motionCurves.v9";
import { WORLD_LAND_PATHS } from "../data/worldLandPaths";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Tactile Evidence & Detour Exhibits (`TornStripUnroll`):
 * - `cape_detour_calendar`: Animated Cape of Good Hope ship detour path around Africa + blocked Red Sea X + flipping DAY 01 -> DAY 14 calendar!
 * - Default: Archival photo scanned dynamically by moving circular brass magnifier loupe + stamp slam!
 */
export const TornStripUnroll: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const preset = beat.visualData?.actionPreset;
  const enter = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);
  const stampP = getCurveProgress(frame, fps, "STAMP_DECEL", 12, 10);
  const wobble = stepped12FpsWave(frame, fps, 1.3);

  if (preset === "cape_detour_calendar") {
    const shipP = interpolate(frame, [4, Math.max(24, beatFrames - 6)], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.inOut(Easing.cubic),
    });
    const dayNum = Math.max(1, Math.min(14, Math.round(1 + shipP * 13)));
    const dashLen = 700;

    return (
      <AbsoluteFill
        style={{
          backgroundColor: "#0D2C3D",
          padding: isVertical ? "110px 64px 300px" : "56px 84px 120px",
          display: "flex",
          flexDirection: isVertical ? "column" : "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 32,
        }}
      >
        {/* Left: Africa Cape of Good Hope Animated Detour Map */}
        <div
          style={{
            flex: isVertical ? "0 0 auto" : "1 1 60%",
            width: isVertical ? "100%" : undefined,
            height: isVertical ? 420 : "88%",
            backgroundColor: "#071A26",
            border: "3px solid #FBF8F0",
            boxShadow: "10px 10px 0 #14110E",
            position: "relative",
            overflow: "hidden",
          }}
        >
          <div style={{ position: "absolute", top: 18, left: 22, zIndex: 10 }}>
            <HinglishText text="RED SEA BLOCKED -> AFRICA DETOUR" sizePx={20} variant="mono" color="#38BDF8" />
          </div>
          <svg viewBox="850 220 520 440" style={{ width: "100%", height: "100%" }}>
            <g fill="#192E3B" stroke="#38BDF8" strokeWidth="1.2">
              {WORLD_LAND_PATHS.map((d, i) => (
                <path key={i} d={d} />
              ))}
            </g>
            {/* Blocked Red Sea shortcut with animated crimson X */}
            <line x1="1260" y1="335" x2="1150" y2="285" stroke="#EF4444" strokeWidth="3" strokeDasharray="5 5" opacity={0.5} />
            <text x="1160" y="302" fill="#EF4444" fontSize="22" fontWeight="900">✕ SUEZ</text>

            {/* Long curving detour around southern Africa */}
            <path
              d="M 1275 345 Q 1230 560, 1085 620 Q 930 560, 945 275"
              fill="none"
              stroke="#FDE047"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={dashLen}
              strokeDashoffset={Math.round(dashLen * (1 - shipP))}
            />
          </svg>
        </div>

        {/* Right: Flipping Split-Flap Calendar Card (DAY 01 -> DAY 14) */}
        <div
          style={{
            flex: isVertical ? "0 0 auto" : "0 0 34%",
            width: isVertical ? "100%" : undefined,
            backgroundColor: "#FBF8F0",
            border: "3px solid #14110E",
            boxShadow: "10px 10px 0 #C8321A",
            padding: 32,
            textAlign: "center",
          }}
        >
          <div style={{ backgroundColor: "#C8321A", padding: "8px 14px", marginBottom: 18 }}>
            <HinglishText text="EXTRA TRANSIT TIME" sizePx={20} variant="mono" weight={700} color="#FBF8F0" align="center" />
          </div>
          <HinglishText text={`+${String(dayNum).padStart(2, "0")} DAYS`} sizePx={isVertical ? 88 : 76} variant="display" color="#14110E" align="center" />
          <div style={{ marginTop: 12 }}>
            <HinglishText text="80% INDIA-EU GOODS LANE" sizePx={20} variant="mono" color={palette.accent} align="center" />
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  // Default / Archive: Archival Photo + Animated Brass Circular Loupe Scan + Red Stamp Slam
  const headline = beat.typography?.headline || "ARCHIVE FILE";
  const caption = beat.visualData?.caption || "";
  const stamp = beat.visualData?.stampText || "VERIFIED EXHIBIT";
  const loupeX = interpolate(frame, [0, beatFrames], [15, 78], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.sin),
  });
  const loupeY = 50 + Math.sin(frame * 0.1) * 14;

  return (
    <AbsoluteFill
      style={{
        padding: isVertical ? "120px 64px 300px" : "64px 96px 128px",
        display: "flex",
        flexDirection: isVertical ? "column" : "row",
        gap: 32,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {/* Evidence photo dossier with sweeping circular brass loupe */}
      <div
        style={{
          flex: isVertical ? "0 0 auto" : "1 1 58%",
          width: isVertical ? "100%" : undefined,
          backgroundColor: palette.sheet,
          border: `3px solid ${palette.ink}`,
          boxShadow: `10px 10px 0 ${palette.ink}`,
          padding: isVertical ? 26 : 32,
          clipPath: `inset(0 ${Math.round((1 - enter) * 100)}% 0 0)`,
          transform: `rotate(${(-1.0 + wobble * 0.2).toFixed(2)}deg)`,
          position: "relative",
        }}
      >
        <HinglishText text={headline} sizePx={isVertical ? 72 : 56} variant="display" color={palette.ink} />
        <RoughHighlighter width={280} height={16} kind="underline" color={palette.danger} startFrame={6} />
        {caption && (
          <div style={{ marginTop: 12 }}>
            <HinglishText text={caption} sizePx={isVertical ? 36 : 25} variant="body" weight={600} color={palette.ink} />
          </div>
        )}
        {beat.visualData?.bgImagePath && (
          <div style={{ marginTop: 18, overflow: "hidden", border: `2px solid ${palette.ink}`, height: isVertical ? 320 : 280, position: "relative" }}>
            <Img
              src={staticFile(beat.visualData.bgImagePath)}
              style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${(1.0 + frame * 0.002).toFixed(4)})` }}
            />
            {/* Animated Scanning Circular Brass Loupe */}
            <div
              style={{
                position: "absolute",
                left: `${loupeX.toFixed(1)}%`,
                top: `${loupeY.toFixed(1)}%`,
                width: 126,
                height: 126,
                borderRadius: "50%",
                border: "7px solid #B45309",
                boxShadow: "0 0 0 3px #14110E, inset 0 0 24px rgba(56,189,248,0.28)",
                transform: "translate(-50%, -50%)",
                pointerEvents: "none",
              }}
            />
          </div>
        )}
        <div
          style={{
            position: "absolute",
            right: 26,
            bottom: 22,
            border: `4px solid ${palette.danger}`,
            padding: "6px 14px",
            transform: `rotate(-8deg) scale(${(1.6 - stampP * 0.6).toFixed(3)})`,
            opacity: stampP,
            backgroundColor: "rgba(251, 248, 240, 0.94)",
          }}
        >
          <HinglishText text={stamp} sizePx={22} variant="mono" weight={700} color={palette.danger} />
        </div>
      </div>

      {beat.visualData?.statValue && (
        <div
          style={{
            flex: isVertical ? "0 0 auto" : "0 0 34%",
            width: isVertical ? "100%" : undefined,
            backgroundColor: palette.accent,
            border: `3px solid ${palette.ink}`,
            boxShadow: `8px 8px 0 ${palette.ink}`,
            padding: 28,
            transform: `translate3d(0, ${Math.round((1 - enter) * 34)}px, 0)`,
          }}
        >
          <HinglishText text={beat.visualData.statValue} sizePx={isVertical ? 70 : 58} variant="display" color="#FBF8F0" />
          <HinglishText text={beat.visualData.statLabel || "VERIFIED FIGURE"} sizePx={22} variant="mono" color="#F3EDE0" />
        </div>
      )}
    </AbsoluteFill>
  );
};
