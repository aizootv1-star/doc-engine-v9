import React from "react";
import { Easing, interpolate, useCurrentFrame } from "remotion";

export type PillColor = "red" | "green" | "blue" | "yellow" | "dark";

const PILL_STYLES: Record<PillColor, { bg: string; fg: string; glow: string }> = {
  red: { bg: "linear-gradient(180deg, #EF4444 0%, #B91C1C 100%)", fg: "#FFFFFF", glow: "rgba(239,68,68,0.45)" },
  green: { bg: "linear-gradient(180deg, #22C55E 0%, #15803D 100%)", fg: "#FFFFFF", glow: "rgba(34,197,94,0.45)" },
  blue: { bg: "linear-gradient(180deg, #3B82F6 0%, #1D4ED8 100%)", fg: "#FFFFFF", glow: "rgba(59,130,246,0.45)" },
  yellow: { bg: "linear-gradient(180deg, #FDE047 0%, #EAB308 100%)", fg: "#14110E", glow: "rgba(250,204,21,0.45)" },
  dark: { bg: "linear-gradient(180deg, #1E293B 0%, #0F172A 100%)", fg: "#FACC15", glow: "rgba(15,23,42,0.65)" },
};

/**
 * Tactile Glossy Capsule Pill Badge (`INDIAN CUSTOMERS`, `FOREIGN`, `EASY FUNDING`, `NOT FREE` style).
 */
export const CapsulePill: React.FC<{
  text: string;
  color?: PillColor;
  sizePx?: number;
  startFrame?: number;
  tiltDeg?: number;
}> = ({ text, color = "red", sizePx = 28, startFrame = 0, tiltDeg = 0 }) => {
  const frame = useCurrentFrame();
  const f = frame - startFrame;
  const p = interpolate(f, [0, 9], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.back(1.5)),
  });
  const s = PILL_STYLES[color];

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        padding: `${Math.round(sizePx * 0.32)}px ${Math.round(sizePx * 0.9)}px`,
        borderRadius: 999,
        background: s.bg,
        border: "2px solid rgba(255,255,255,0.28)",
        boxShadow: `inset 0 2px 3px rgba(255,255,255,0.42), 0 10px 26px ${s.glow}`,
        transform: `scale(${(0.75 + p * 0.25).toFixed(3)}) rotate(${tiltDeg}deg)`,
        opacity: Math.min(1, p * 1.3),
      }}
    >
      <span
        style={{
          fontFamily: "V9Display, sans-serif",
          fontWeight: 900,
          fontSize: sizePx,
          letterSpacing: "0.03em",
          color: s.fg,
          lineHeight: 1.08,
          whiteSpace: "nowrap",
        }}
      >
        {text}
      </span>
    </div>
  );
};

/**
 * 3D Skewed White/Gradient Impact Title (`INDIAN`, `WHY?`, `THE GAME CHANGED`, `INDIA` look).
 */
export const ImpactTitle3D: React.FC<{
  text: string;
  sizePx?: number;
  color?: string;
  shadowColor?: string;
  startFrame?: number;
}> = ({ text, sizePx = 92, color = "#FFFFFF", shadowColor = "#0F172A", startFrame = 0 }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame - startFrame, [0, 10], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  return (
    <div
      style={{
        fontFamily: "V9Display, sans-serif",
        fontWeight: 900,
        fontSize: sizePx,
        color,
        lineHeight: /[\u0900-\u097F]/.test(text) ? 1.24 : 1.0,
        textTransform: /[\u0900-\u097Fµμ]/.test(text) ? "none" : "uppercase",
        transform: `skewX(-8deg) scale(${(1.18 - p * 0.18).toFixed(3)})`,
        textShadow: `0 4px 0 ${shadowColor}, 0 8px 22px rgba(0,0,0,0.65)`,
        opacity: p,
        whiteSpace: "nowrap",
      }}
    >
      {text}
    </div>
  );
};

/**
 * Cobalt Blue Radial HUD Background (`THE GAME CHANGED` / `INDIAN CUSTOMERS` look).
 */
export const RadialHudBackdrop: React.FC<{ accent?: string }> = ({ accent = "#38BDF8" }) => {
  const frame = useCurrentFrame();
  const rot = frame * 0.4;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: "radial-gradient(circle at 50% 48%, #1D4ED8 0%, #0F2D6B 42%, #050C1F 100%)",
        overflow: "hidden",
      }}
    >
      <svg
        viewBox="0 0 1000 1000"
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: 1180,
          height: 1180,
          transform: `translate(-50%, -50%) rotate(${rot.toFixed(2)}deg)`,
          opacity: 0.34,
        }}
      >
        <circle cx="500" cy="500" r="240" fill="none" stroke={accent} strokeWidth="2.5" strokeDasharray="16 12" />
        <circle cx="500" cy="500" r="350" fill="none" stroke={accent} strokeWidth="1.5" />
        <circle cx="500" cy="500" r="460" fill="none" stroke="#FFFFFF" strokeWidth="1.5" strokeDasharray="4 14" />
        {Array.from({ length: 12 }).map((_, i) => {
          const ang = (i * Math.PI) / 6;
          return (
            <line
              key={i}
              x1={500 + Math.cos(ang) * 160}
              y1={500 + Math.sin(ang) * 160}
              x2={500 + Math.cos(ang) * 460}
              y2={500 + Math.sin(ang) * 460}
              stroke={accent}
              strokeWidth="1.2"
            />
          );
        })}
      </svg>
    </div>
  );
};
