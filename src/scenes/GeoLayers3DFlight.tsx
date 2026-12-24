import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CapsulePill, ImpactTitle3D } from "../core/HanzlaPills";
import { HinglishText } from "../core/HinglishTypography";
import { FocusRadarRings, VolumetricCloudPart } from "../core/MotionPrimitives13";
import { getCurveProgress, linearOrbitalDrift, samplePolylineAtT } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

const GEO_WAYPOINTS: Record<string, [number, number]> = {
  FRANKFURT: [34, 24],
  RED_SEA: [122, 265],
  SUEZ: [42, 118],
  BAB_EL_MANDEB: [226, 444],
  DUBAI: [452, 198],
  CHOKEPOINT: [495, 174],
  CORRIDOR: [495, 174],
  OMAN_SEA: [548, 206],
  MUMBAI: [825, 307],
  SINGAPORE: [965, 472],
  UAE: [452, 198],
  HONG_KONG: [915, 290],
  GANGA_START: [790, 210],
  GANGA_DELTA: [868, 282],
};

/**
 * Glowing Laser-Bead GeoLayers 3D Map (`Video 5 V24`, `Video 6 V16`, `Video 13 Ganga`):
 * - Shaded dark satellite relief + Volumetric Cloud-Parting entry (`VolumetricCloudPart`)
 * - Smooth tip-tracking camera (`samplePolylineAtT`) + guaranteed non-zero post-trace `linearOrbitalDrift` (fixes Video-13 end freeze!)
 * - Optional tilted drifting `hudCard` (`CUSTOMS DATA` / red corner-bracket HUD)
 */
export const GeoLayers3DFlight: React.FC<SceneModuleProps> = ({ beat }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  // Use MAP_FLY ([0.2, 0, 0, 1]) by default unless beat overrides curve
  const activeCurve = beat.motionCurve === "MAP_GLIDE" ? "MAP_GLIDE" : "MAP_FLY";
  const routeP = getCurveProgress(frame, fps, activeCurve, Math.max(24, beatFrames - 10), 2);
  const orbital = linearOrbitalDrift(frame, fps, 0.011);
  const isLockRoute = Boolean(beat.visualData?.actionPreset?.includes("lock_map"));

  const cityKeys = beat.visualData?.routeCities?.length
    ? beat.visualData.routeCities
    : isLockRoute
      ? ["ORIGIN", "CHOKEPOINT", "HUB", "DEST"]
      : ["FRANKFURT", "MUMBAI", "SINGAPORE"];

  const points = cityKeys
    .map((k, idx) => {
      const upper = k.toUpperCase();
      const coords = GEO_WAYPOINTS[upper];
      if (coords) return { name: upper, x: coords[0], y: coords[1] };
      const t = cityKeys.length > 1 ? idx / (cityKeys.length - 1) : 0.5;
      return { name: upper, x: Math.round(140 + t * 720), y: Math.round(210 + Math.sin(t * Math.PI) * 110) };
    })
    .filter((p): p is { name: string; x: number; y: number } => p !== null);

  const safePts = points.length >= 2 ? points : [
    { name: cityKeys[0] || "ORIGIN", x: 220, y: 210 },
    { name: cityKeys[1] || "TARGET", x: 780, y: 290 },
  ];

  // Tip-following coordinate tracker (`Video 13` + `Video 5`)
  const sampled = samplePolylineAtT(safePts, routeP);
  const p0 = safePts[sampled.segIndex];
  const p1 = safePts[Math.min(safePts.length - 1, sampled.segIndex + 1)];

  const zoom =
    interpolate(frame, [0, beatFrames], [1.22, 1.56], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.inOut(Easing.cubic),
    }) *
    (1 + (orbital.scale - 1) * 0.45);
  const panShiftX = ((500 - sampled.x) / 1000) * width * 0.42 + orbital.panXpx;
  const panShiftY = ((281 - sampled.y) / 562.5) * height * 0.42 + orbital.panYpx;

  const activePathD = sampled.activePoints.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
  const fullPathD = safePts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");

  const beamColor = isLockRoute ? "#EF4444" : "#22C55E";
  const beadColor = isLockRoute ? "#FDE047" : "#38BDF8";
  const showClouds = beat.visualData?.cloudPart ?? true;
  const hudCard = beat.visualData?.hudCard;

  return (
    <AbsoluteFill style={{ backgroundColor: "#04101A", overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: "-10%",
          transform: `perspective(1200px) rotateX(22deg) scale(${zoom.toFixed(4)}) translate3d(${panShiftX.toFixed(1)}px, ${panShiftY.toFixed(1)}px, 0)`,
          transformOrigin: "50% 52%",
        }}
      >
        {beat.visualData?.bgImagePath ? (
          <Img
            src={staticFile(beat.visualData.bgImagePath)}
            style={{ width: "100%", height: "100%", objectFit: "cover", filter: "contrast(1.15) saturate(1.2)" }}
          />
        ) : (
          <AbsoluteFill
            style={{
              background: "radial-gradient(circle at 52% 45%, #0C2B42 0%, #061826 60%, #030B14 100%)",
              backgroundImage: "radial-gradient(circle at 52% 45%, #0C2B42 0%, #061826 60%, #030B14 100%), repeating-linear-gradient(0deg, rgba(56,189,248,0.08) 0px, rgba(56,189,248,0.08) 1px, transparent 1px, transparent 48px), repeating-linear-gradient(90deg, rgba(56,189,248,0.08) 0px, rgba(56,189,248,0.08) 1px, transparent 1px, transparent 48px)",
            }}
          />
        )}

        <svg viewBox="0 0 1000 562.5" preserveAspectRatio="xMidYMid slice" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          <path d={fullPathD} fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="2.2" strokeDasharray="6 6" />
          {/* Outer glowing laser halo */}
          <path d={activePathD} fill="none" stroke={beamColor} strokeWidth="10" strokeOpacity="0.32" strokeLinecap="round" />
          {/* Core glowing animated dashed laser beads */}
          <path
            d={activePathD}
            fill="none"
            stroke={beadColor}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray="10 14"
            strokeDashoffset={-(frame * 3.5)}
          />
          {/* Leading tip tracker pulse */}
          <circle cx={sampled.x} cy={sampled.y} r="7" fill="#FFFFFF" stroke={beamColor} strokeWidth="3" />

          {safePts.map((pt, idx) => (
            <g key={pt.name}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={8 + ((frame + idx * 9) % 18) * 1.1}
                fill="none"
                stroke={idx === 1 && isLockRoute ? "#EF4444" : "#38BDF8"}
                strokeWidth="1.8"
                opacity={0.9 - (((frame + idx * 9) % 18) / 20)}
              />
              <circle cx={pt.x} cy={pt.y} r="6" fill={idx === 1 && isLockRoute ? "#EF4444" : "#FFFFFF"} stroke="#0F172A" strokeWidth="2" />
              <rect x={pt.x + 10} y={pt.y - 16} width={pt.name.length * 9 + 16} height={22} rx={11} fill={idx === 1 && isLockRoute ? "#DC2626" : "#1D4ED8"} />
              <text x={pt.x + 18} y={pt.y - 1} fill="#FFFFFF" fontSize="12" fontWeight="900" fontFamily="V9Display, sans-serif">
                {pt.name}
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* Video 13: Volumetric Cloud-Parting Entry Reveal */}
      {showClouds && <VolumetricCloudPart splitFrames={32} />}

      {/* Glossy Top-Left Title + Optional Right Metric */}
      <div style={{ position: "absolute", top: isVertical ? 105 : 42, left: isVertical ? 54 : 56, zIndex: 25, display: "flex", flexDirection: "column", gap: 10 }}>
        {beat.visualData?.statLabel && (
          <CapsulePill text={beat.visualData.statLabel} color={isLockRoute ? "red" : "green"} sizePx={19} startFrame={4} />
        )}
        <ImpactTitle3D text={beat.typography?.headline || cityKeys.join(" → ")} sizePx={isVertical ? 56 : 48} startFrame={6} />
      </div>

      {beat.visualData?.statValue && (
        <div style={{ position: "absolute", right: isVertical ? 54 : 52, top: isVertical ? 225 : 42, zIndex: 25 }}>
          <CapsulePill
            text={beat.visualData.statValue || `${p0.name} -> ${p1.name}`}
            color={isLockRoute ? "yellow" : "blue"}
            sizePx={20}
            startFrame={10}
          />
        </div>
      )}

      {/* Video 5 (`V24`) Tilted Drifting 3D HUD Data Card — strictly above bottom subtitle zone */}
      {hudCard && (
        <div
          style={{
            position: "absolute",
            right: isVertical ? 48 : 56,
            bottom: isVertical ? 430 : 136,
            width: isVertical ? 340 : 320,
            backgroundColor: "#FBF8F0",
            border: "2px solid #14110E",
            boxShadow: "8px 10px 0 #C8321A",
            padding: "16px 20px",
            transform: `perspective(900px) rotateY(-8deg) rotateX(4deg) translate3d(${(orbital.panXpx * 0.45).toFixed(1)}px, 0, 0)`,
            zIndex: 26,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <HinglishText text={hudCard.tag} sizePx={14} variant="mono" weight={900} color="#C8321A" />
            <FocusRadarRings sizePx={28} color="#C8321A" />
          </div>
          <HinglishText text={hudCard.title} sizePx={22} variant="body" weight={800} color="#14110E" />
          <div style={{ marginTop: 6 }}>
            <HinglishText text={hudCard.stat} sizePx={36} variant="display" color="#1546C0" />
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
