import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CapsulePill, ImpactTitle3D } from "../core/HanzlaPills";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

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
 * Glowing Laser-Bead GeoLayers 3D Map (`sheet-02 #30..#47` + `sheet-09 #194`):
 * - Shaded dark satellite relief + animated laser beads pulsing down the corridor + red radar eye at Hormuz + glossy capsules!
 */
export const GeoLayers3DFlight: React.FC<SceneModuleProps> = ({ beat }) => {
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
      return coords ? { name: upper, x: coords[0], y: coords[1] } : null;
    })
    .filter((p): p is { name: string; x: number; y: number } => p !== null);

  const safePts = points.length >= 2 ? points : [
    { name: "DUBAI", x: 452, y: 198 },
    { name: "HORMUZ", x: 495, y: 174 },
    { name: "MUMBAI", x: 825, y: 307 },
  ];

  const segCount = Math.max(1, safePts.length - 1);
  const scaled = routeP * segCount;
  const segIdx = Math.min(segCount - 1, Math.floor(scaled));
  const segT = scaled - segIdx;
  const p0 = safePts[segIdx];
  const p1 = safePts[Math.min(safePts.length - 1, segIdx + 1)];
  const camFocusX = p0.x + (p1.x - p0.x) * segT;
  const camFocusY = p0.y + (p1.y - p0.y) * segT;

  const zoom = interpolate(frame, [0, beatFrames], [1.22, 1.62], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const panShiftX = ((500 - camFocusX) / 1000) * width * 0.42;
  const panShiftY = ((281 - camFocusY) / 562.5) * height * 0.42;

  const activePts = safePts.slice(0, segIdx + 1).concat([{ name: "VESSEL", x: camFocusX, y: camFocusY }]);
  const activePathD = activePts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
  const fullPathD = safePts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");

  const beamColor = isHormuzLock ? "#EF4444" : "#22C55E";
  const beadColor = isHormuzLock ? "#FDE047" : "#38BDF8";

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
        <Img
          src={staticFile("assets/host/sat_hormuz_dark.jpg")}
          style={{ width: "100%", height: "100%", objectFit: "cover", filter: "contrast(1.15) saturate(1.2)" }}
        />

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

          {safePts.map((pt, idx) => (
            <g key={pt.name}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={8 + ((frame + idx * 9) % 18) * 1.1}
                fill="none"
                stroke={pt.name === "HORMUZ" ? "#EF4444" : "#38BDF8"}
                strokeWidth="1.8"
                opacity={0.9 - (((frame + idx * 9) % 18) / 20)}
              />
              <circle cx={pt.x} cy={pt.y} r="6" fill={pt.name === "HORMUZ" ? "#EF4444" : "#FFFFFF"} stroke="#0F172A" strokeWidth="2" />
              <rect x={pt.x + 10} y={pt.y - 16} width={pt.name.length * 9 + 16} height={22} rx={11} fill={pt.name === "HORMUZ" ? "#DC2626" : "#1D4ED8"} />
              <text x={pt.x + 18} y={pt.y - 1} fill="#FFFFFF" fontSize="12" fontWeight="900" fontFamily="V9Display, sans-serif">
                {pt.name}
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* Glossy Top-Left Title + Top-Right Pill (`sheet-02 #42..#47` look) */}
      <div style={{ position: "absolute", top: isVertical ? 105 : 42, left: isVertical ? 54 : 56, zIndex: 25, display: "flex", flexDirection: "column", gap: 10 }}>
        <CapsulePill text={isHormuzLock ? "REGISTERED CHOKEPOINT" : "NEW CORRIDOR ROUTE"} color={isHormuzLock ? "red" : "green"} sizePx={19} startFrame={4} />
        <ImpactTitle3D text={beat.typography?.headline || cityKeys.join(" → ")} sizePx={isVertical ? 56 : 48} startFrame={6} />
      </div>

      <div style={{ position: "absolute", right: isVertical ? 54 : 52, top: isVertical ? 225 : 42, zIndex: 25 }}>
        <CapsulePill
          text={isHormuzLock ? "TRAFFIC DOWN -90%" : `${p0.name} -> ${p1.name}`}
          color={isHormuzLock ? "yellow" : "blue"}
          sizePx={20}
          startFrame={10}
        />
      </div>
    </AbsoluteFill>
  );
};
