import React from "react";
import { Easing, interpolate, random, useCurrentFrame } from "remotion";

export type WordStyle = "clean" | "red_pill" | "color_3d" | "binary_decode" | "whip_slam";

export const KineticWord: React.FC<{
  text: string;
  startFrame: number;
  variant?: WordStyle;
  sizePx?: number;
  color?: string;
}> = ({ text, startFrame, variant = "clean", sizePx = 74, color = "#FFFFFF" }) => {
  const frame = useCurrentFrame();
  const f = frame - startFrame;
  if (f < 0) return null;

  const p = interpolate(f, [0, 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.back(1.5)),
  });

  if (variant === "binary_decode") {
    const settled = f >= 9;
    const display = settled
      ? text
      : text
          .split("")
          .map((_, idx) => (random(`${text}-${f}-${idx}`) > 0.5 ? "1" : "0"))
          .join("");
    return (
      <span
        style={{
          display: "inline-block",
          fontFamily: "V9Mono, monospace",
          fontWeight: 900,
          fontSize: sizePx,
          color: settled ? color : "#38BDF8",
          textShadow: settled ? "0 4px 18px rgba(56,189,248,0.45)" : "0 0 14px #38BDF8",
          transform: `scale(${(0.88 + p * 0.12).toFixed(3)})`,
        }}
      >
        {display}
      </span>
    );
  }

  if (variant === "red_pill") {
    return (
      <span
        style={{
          display: "inline-block",
          backgroundColor: "#EF4444",
          color: "#FFFFFF",
          padding: "4px 18px",
          borderRadius: 6,
          fontFamily: "V9Display, sans-serif",
          fontWeight: 900,
          fontSize: sizePx,
          transform: `scale(${(1.22 - p * 0.22).toFixed(3)})`,
          boxShadow: "0 8px 24px rgba(239,68,68,0.45)",
        }}
      >
        {text}
      </span>
    );
  }

  if (variant === "color_3d") {
    return (
      <span
        style={{
          display: "inline-block",
          fontFamily: "V9Display, sans-serif",
          fontWeight: 900,
          fontSize: sizePx * 1.18,
          color: "#EF4444",
          WebkitTextStroke: "2px #14110E",
          textShadow: "4px 4px 0 #FDE047, 8px 8px 0 #38BDF8",
          transform: `scale(${(1.35 - p * 0.35).toFixed(3)}) rotate(${(-4 + p * 4).toFixed(1)}deg)`,
        }}
      >
        {text}
      </span>
    );
  }

  if (variant === "whip_slam") {
    return (
      <span
        style={{
          display: "inline-block",
          fontFamily: "V9Display, sans-serif",
          fontWeight: 900,
          fontSize: sizePx * 1.15,
          color,
          transform: `scale(${(1.6 - p * 0.6).toFixed(3)}) translate3d(${Math.round((1 - p) * 60)}px, 0, 0)`,
          opacity: p,
        }}
      >
        {text}
      </span>
    );
  }

  return (
    <span
      style={{
        display: "inline-block",
        fontFamily: "V9Display, sans-serif",
        fontWeight: 800,
        fontSize: sizePx,
        color,
        transform: `translate3d(0, ${Math.round((1 - p) * 22)}px, 0)`,
        opacity: p,
      }}
    >
      {text}
    </span>
  );
};
