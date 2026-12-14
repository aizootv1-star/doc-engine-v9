import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import {
  CITY_COORDS,
  MAP_HEIGHT,
  MAP_WIDTH,
  WORLD_LAND_PATHS,
  projectLonLat,
} from "../data/worldLandPaths";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * True Dark Bathymetric GeoLayers 3D Map:
 * - Deep oceanic bathymetry (`#071A26` -> `#0D2C3D`) with crisp #1B313C terrain & glowing coastlines.
 * - Oblique 3D perspective camera tilt (`rotateX(28deg)`) dynamically FLYING along the route tip!
 * - Animated cargo vessel moving along the trail + pulsing chokepoint lock / sonar rings + 3D HUD.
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
    : ["MUMBAI", "DUBAI", "SINGAPORE"];

  const points = cityKeys
    .map((k) => {
      const coords = CITY_COORDS[k.toUpperCase()];
      if (!coords) return null;
      const [x, y] = projectLonLat(coords[0], coords[1]);
      return { name: k.toUpperCase(), x, y };
    })
    .filter((p): p is { name: string; x: number; y: number } => p !== null);

  // Sample moving camera target & moving cargo vessel along polyline `routeP` (0..1)
  const segCount = Math.max(1, points.length - 1);
  const scaled = routeP * segCount;
  const segIdx = Math.min(segCount - 1, Math.floor(scaled));
  const segT = scaled - segIdx;

  const p0 = points[segIdx] || { x: 1220, y: 410 };
  const p1 = points[Math.min(points.length - 1, segIdx + 1)] || p0;
  const camFocusX = p0.x + (p1.x - p0.x) * segT;
  const camFocusY = p0.y + (p1.y - p0.y) * segT;
  const shipAngleDeg = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;

  const zoom = interpolate(frame, [0, beatFrames], [2.4, 3.2], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const vbW = MAP_WIDTH / zoom;
  const vbH = MAP_HEIGHT / zoom;
  const vbX = Math.max(0, Math.min(MAP_WIDTH - vbW, camFocusX - vbW * 0.5));
  const vbY = Math.max(0, Math.min(MAP_HEIGHT - vbH, camFocusY - vbH * 0.5));

  // Build exact polyline up to moving vessel head (`routeP`)
  const activePts = points.slice(0, segIdx + 1).concat([{ name: "VESSEL", x: camFocusX, y: camFocusY }]);
  const activePathD = activePts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
  const fullPathD = points.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");

  return (
    <AbsoluteFill
      style={{
        background: "radial-gradient(circle at 50% 45%, #0D2C3D 0%, #05111A 100%)",
        overflow: "hidden",
      }}
    >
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
        <HinglishText text="GEOLAYERS 3D TRACKING" sizePx={16} variant="mono" color="#38BDF8" />
        <HinglishText
          text={beat.typography?.headline || cityKeys.join(" → ")}
          sizePx={isVertical ? 54 : 40}
          variant="display"
          color="#FBF8F0"
        />
      </div>

      {/* 3D Tilted GeoLayers Plane */}
      <div
        style={{
          position: "absolute",
          inset: "-8%",
          transform: "perspective(1100px) rotateX(24deg) scale(1.08)",
          transformOrigin: "50% 55%",
        }}
      >
        <svg
          viewBox={`${vbX.toFixed(1)} ${vbY.toFixed(1)} ${vbW.toFixed(1)} ${vbH.toFixed(1)}`}
          preserveAspectRatio="xMidYMid slice"
          style={{ width: "100%", height: "100%" }}
        >
          {/* Lat/Lon coordinate grid */}
          <g stroke="rgba(56, 189, 248, 0.14)" strokeWidth="0.6">
            {Array.from({ length: 18 }).map((_, i) => (
              <line key={`vx-${i}`} x1={i * 110} y1={0} x2={i * 110} y2={MAP_HEIGHT} />
            ))}
            {Array.from({ length: 9 }).map((_, i) => (
              <line key={`hz-${i}`} x1={0} y1={i * 100} x2={MAP_WIDTH} y2={i * 100} />
            ))}
          </g>

          {/* Dark terrain polygons with sharp cyan rim light */}
          <g fill="#192E3B" stroke="#38BDF8" strokeWidth="0.9">
            {WORLD_LAND_PATHS.map((d, i) => (
              <path key={i} d={d} />
            ))}
          </g>

          {/* Ghost full future track */}
          {fullPathD && (
            <path d={fullPathD} fill="none" stroke="rgba(251,248,240,0.22)" strokeWidth="2.5" strokeDasharray="6 6" />
          )}

          {/* Active glowing vermilion corridor path following ship */}
          {activePathD && (
            <path d={activePathD} fill="none" stroke="#EF4444" strokeWidth="4.5" strokeLinecap="round" />
          )}

          {/* Waypoint radar beacons */}
          {points.map((pt, idx) => (
            <g key={pt.name}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={6 + ((frame + idx * 10) % 16) * 0.7}
                fill="none"
                stroke="#38BDF8"
                strokeWidth="1.2"
                opacity={0.7 - (((frame + idx * 10) % 16) / 18)}
              />
              <circle cx={pt.x} cy={pt.y} r="4.5" fill="#FBF8F0" stroke="#14110E" strokeWidth="1.4" />
              <text x={pt.x + 8} y={pt.y - 6} fill="#FBF8F0" fontSize="11" fontWeight="700" fontFamily="V9Mono, monospace">
                {pt.name}
              </text>
            </g>
          ))}

          {/* Moving animated Cargo Vessel / Hormuz Lock marker at active route tip */}
          <g transform={`translate(${camFocusX.toFixed(1)} ${camFocusY.toFixed(1)}) rotate(${shipAngleDeg.toFixed(1)})`}>
            <circle cx="0" cy="0" r="14" fill="rgba(239,68,68,0.25)" stroke="#EF4444" strokeWidth="1.2" />
            <polygon points="-9,-4 10,0 -9,4 -6,0" fill="#FDE047" stroke="#14110E" strokeWidth="0.8" />
          </g>
        </svg>
      </div>

      {/* Floating 3D HUD Metric Badge in clean Top-Right */}
      <div
        style={{
          position: "absolute",
          right: isVertical ? 60 : 54,
          top: isVertical ? 230 : 40,
          backgroundColor: "rgba(17, 18, 21, 0.92)",
          border: "2px solid #38BDF8",
          padding: "12px 20px",
          zIndex: 25,
        }}
      >
        <HinglishText
          text={isHormuzLock ? "HORMUZ CHOKE: -90% FLOW" : `ACTIVE LEG: ${p0.name || ""} → ${p1.name || ""}`}
          sizePx={20}
          variant="mono"
          color="#38BDF8"
        />
      </div>
    </AbsoluteFill>
  );
};
