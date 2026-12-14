import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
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

export const GeoLayers3DFlight: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  const routeP = getCurveProgress(frame, fps, "MAP_GLIDE", Math.min(36, durationInFrames), 2);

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

  const pathD =
    points.length >= 2
      ? points.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ")
      : "";

  // Focus viewBox gently over route centroid with smooth zoom glide
  const avgX = points.length ? points.reduce((s, p) => s + p.x, 0) / points.length : 1220;
  const avgY = points.length ? points.reduce((s, p) => s + p.y, 0) / points.length : 410;
  const zoom = interpolate(frame, [0, durationInFrames], [1.45, 1.85], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const vbW = MAP_WIDTH / zoom;
  const vbH = MAP_HEIGHT / zoom;
  const vbX = Math.max(0, Math.min(MAP_WIDTH - vbW, avgX - vbW * 0.5));
  const vbY = Math.max(0, Math.min(MAP_HEIGHT - vbH, avgY - vbH * 0.5));

  return (
    <AbsoluteFill style={{ backgroundColor: "#DCE5EB" }}>
      {/* Headline banner */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? 110 : 44,
          left: isVertical ? 72 : 64,
          zIndex: 20,
          backgroundColor: palette.sheet,
          border: `2px solid ${palette.ink}`,
          boxShadow: `5px 5px 0 ${palette.ink}`,
          padding: "12px 22px",
        }}
      >
        <HinglishText text="GEOLAYERS CORRIDOR TRACK" sizePx={18} variant="mono" color={palette.accent} />
        <HinglishText
          text={beat.typography?.headline || cityKeys.join(" → ")}
          sizePx={isVertical ? 54 : 38}
          variant="display"
          color={palette.ink}
        />
      </div>

      {/* Vector landmass + animated route corridor */}
      <svg
        viewBox={`${vbX.toFixed(1)} ${vbY.toFixed(1)} ${vbW.toFixed(1)} ${vbH.toFixed(1)}`}
        preserveAspectRatio="xMidYMid slice"
        style={{ width: "100%", height: "100%" }}
      >
        <g fill="#EFE9DA" stroke="#8C8375" strokeWidth="1.2">
          {WORLD_LAND_PATHS.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>

        {pathD && (
          <path
            d={pathD}
            fill="none"
            stroke={palette.danger}
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray="1600"
            strokeDashoffset={Math.round(1600 * (1 - routeP))}
          />
        )}

        {points.map((pt, idx) => (
          <g key={pt.name}>
            <circle cx={pt.x} cy={pt.y} r={5 + ((frame + idx * 9) % 12) * 0.5} fill="none" stroke={palette.danger} strokeWidth="2" opacity={0.45} />
            <circle cx={pt.x} cy={pt.y} r="6" fill={palette.ink} stroke="#FBF8F0" strokeWidth="2" />
            <text
              x={pt.x + 10}
              y={pt.y - 8}
              fill={palette.ink}
              fontSize="16"
              fontWeight="700"
              fontFamily="V9Mono, monospace"
            >
              {pt.name}
            </text>
          </g>
        ))}
      </svg>
    </AbsoluteFill>
  );
};
