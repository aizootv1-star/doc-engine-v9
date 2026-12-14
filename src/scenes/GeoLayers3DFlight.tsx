import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

// Calibrated screen waypoints (0..1000 x 0..562.5) aligned to assets/host/sat_hormuz_dark.jpg
const HORMUZ_WAYPOINTS: Record<string, [number, number]> = {
  FRANKFURT: [34, 24],
  RED_SEA: [122, 265],
  SUEZ: [42, 118],
  BAB_EL_MANDEB: [226, 444],
  DUBAI: [452, 198],
  HORMUZ: [495, 174],
  OMAN_SEA: [548, 206],
  MUMBAI: [825, 307],
  SINGAPORE: [965, 472],
};

/**
 * True Dark Bathymetric Satellite GeoLayers 3D Map (`V05 / V24` Craft):
 * - High-resolution shaded-relief bathymetric satellite texture (`sat_hormuz_dark.jpg`) tilted in 3D CSS perspective!
 * - Smooth animated camera fly-along following the glowing red cargo route + pulsing sonar rings + floating HUD.
 */
export const GeoLayers3DFlight: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const routeP = getCurveProgress(frame, fps, "MAP_GLIDE", Math.max(24, beatFrames - 8), 2);
  const isHormuzLock = beat.visualData?.actionPreset === "hormuz_lock_map";

  const cityKeys = beat.visualData?.routeCities?.length
    ? beat.visualData.routeCities
    : isHormuzLock
      ? ["DUBAI", "HORMUZ", "MUMBAI", "SINGAPORE"]
      : ["MUMBAI", "HORMUZ", "DUBAI", "FRANKFURT"];

  const points = cityKeys
    .map((k) => {
      const upper = k.toUpperCase();
      const coords = HORMUZ_WAYPOINTS[upper];
      if (!coords) return null;
      return { name: upper, x: coords[0], y: coords[1] };
    })
    .filter((p): p is { name: string; x: number; y: number } => p !== null);

  const safePts = points.length >= 2 ? points : [
    { name: "DUBAI", x: 452, y: 198 },
    { name: "HORMUZ", x: 495, y: 174 },
    { name: "MUMBAI", x: 825, y: 307 },
  ];

  // Sample moving camera target & cargo vessel along polyline `routeP`
  const segCount = Math.max(1, safePts.length - 1);
  const scaled = routeP * segCount;
  const segIdx = Math.min(segCount - 1, Math.floor(scaled));
  const segT = scaled - segIdx;

  const p0 = safePts[segIdx];
  const p1 = safePts[Math.min(safePts.length - 1, segIdx + 1)];
  const camFocusX = p0.x + (p1.x - p0.x) * segT;
  const camFocusY = p0.y + (p1.y - p0.y) * segT;
  const shipAngleDeg = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;

  const zoom = interpolate(frame, [0, beatFrames], [1.22, 1.62], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  // Pan satellite stage smoothly toward active ship coordinates
  const panShiftX = ((500 - camFocusX) / 1000) * width * 0.42;
  const panShiftY = ((281 - camFocusY) / 562.5) * height * 0.42;

  const activePts = safePts.slice(0, segIdx + 1).concat([{ name: "VESSEL", x: camFocusX, y: camFocusY }]);
  const activePathD = activePts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
  const fullPathD = safePts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");

  return (
    <AbsoluteFill style={{ backgroundColor: "#04101A", overflow: "hidden" }}>
      {/* 3D Tilted GeoLayers Shaded-Relief Satellite World Plane */}
      <div
        style={{
          position: "absolute",
          inset: "-10%",
          transform: `perspective(1200px) rotateX(22deg) scale(${zoom.toFixed(4)}) translate3d(${panShiftX.toFixed(1)}px, ${panShiftY.toFixed(1)}px, 0)`,
          transformOrigin: "50% 52%",
        }}
      >
        <Img
          src={staticFile("assets/host/sat_hormuz_dark.jpg")}
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />

        {/* Matched Vector Waypoint & Glowing Route Overlay aligned 1:1 to satellite stage */}
        <svg
          viewBox="0 0 1000 562.5"
          preserveAspectRatio="xMidYMid slice"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
        >
          {/* Lat/Lon technical hairlines */}
          <g stroke="rgba(56, 189, 248, 0.12)" strokeWidth="0.6">
            {[150, 300, 450, 600, 750, 900].map((lx) => (
              <line key={lx} x1={lx} y1={0} x2={lx} y2={562.5} />
            ))}
            {[110, 220, 330, 440].map((ly) => (
              <line key={ly} x1={0} y1={ly} x2={1000} y2={ly} />
            ))}
          </g>

          {/* Dashed ghost planned corridor */}
          <path d={fullPathD} fill="none" stroke="rgba(251,248,240,0.34)" strokeWidth="2.5" strokeDasharray="7 6" />

          {/* Active glowing red/amber shipping track */}
          <path d={activePathD} fill="none" stroke={isHormuzLock ? "#EF4444" : "#38BDF8"} strokeWidth="6" strokeOpacity="0.28" strokeLinecap="round" />
          <path d={activePathD} fill="none" stroke={isHormuzLock ? "#EF4444" : "#FDE047"} strokeWidth="3.2" strokeLinecap="round" />

          {/* City Radar Beacons */}
          {safePts.map((pt, idx) => (
            <g key={pt.name}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={7 + ((frame + idx * 9) % 18) * 0.9}
                fill="none"
                stroke={pt.name === "HORMUZ" ? "#EF4444" : "#38BDF8"}
                strokeWidth="1.4"
                opacity={0.85 - (((frame + idx * 9) % 18) / 20)}
              />
              <circle cx={pt.x} cy={pt.y} r="5.5" fill="#FBF8F0" stroke="#14110E" strokeWidth="1.6" />
              <rect x={pt.x + 9} y={pt.y - 16} width={pt.name.length * 8.5 + 14} height={20} rx={3} fill="rgba(11,22,34,0.88)" stroke="rgba(56,189,248,0.55)" strokeWidth="0.9" />
              <text x={pt.x + 15} y={pt.y - 2} fill="#FBF8F0" fontSize="12" fontWeight="700" fontFamily="V9Mono, monospace">
                {pt.name}
              </text>
            </g>
          ))}

          {/* Moving Ship Marker & Choke Radar Ring */}
          <g transform={`translate(${camFocusX.toFixed(1)} ${camFocusY.toFixed(1)}) rotate(${shipAngleDeg.toFixed(1)})`}>
            <circle cx="0" cy="0" r="18" fill="rgba(239,68,68,0.22)" stroke="#EF4444" strokeWidth="1.4" />
            <polygon points="-10,-5 12,0 -10,5 -6,0" fill="#FDE047" stroke="#14110E" strokeWidth="1" />
          </g>
        </svg>
      </div>

      {/* Top 3D Telemetry Title Plate */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? 110 : 40,
          left: isVertical ? 72 : 56,
          zIndex: 25,
          backgroundColor: "rgba(11, 22, 34, 0.92)",
          border: `2px solid ${palette.danger}`,
          boxShadow: `6px 6px 0 ${palette.danger}`,
          padding: "12px 24px",
        }}
      >
        <HinglishText text="GEOLAYERS 3D SATELLITE" sizePx={16} variant="mono" color="#38BDF8" />
        <HinglishText
          text={beat.typography?.headline || cityKeys.join(" → ")}
          sizePx={isVertical ? 54 : 40}
          variant="display"
          color="#FBF8F0"
        />
      </div>

      {/* Floating Top-Right Telemetry HUD */}
      <div
        style={{
          position: "absolute",
          right: isVertical ? 60 : 54,
          top: isVertical ? 230 : 40,
          backgroundColor: "rgba(17, 18, 21, 0.92)",
          border: "2px solid #38BDF8",
          boxShadow: "5px 5px 0 #14110E",
          padding: "12px 20px",
          zIndex: 25,
        }}
      >
        <HinglishText
          text={isHormuzLock ? "HORMUZ CHOKE: -90% FLOW" : `ACTIVE LEG: ${p0.name} → ${p1.name}`}
          sizePx={20}
          variant="mono"
          color="#38BDF8"
        />
      </div>
    </AbsoluteFill>
  );
};
