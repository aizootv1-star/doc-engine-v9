import React, { useMemo } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import rough from "roughjs";
import { getCurveProgress } from "./motionCurves.v9";

export interface RoughHighlighterProps {
  width: number;
  height?: number;
  kind?: "underline" | "box" | "circle";
  color?: string;
  strokeWidth?: number;
  seed?: number;
  startFrame?: number;
  durationFrames?: number;
}

/**
 * Strictly deterministic hand-drawn SVG highlighter (`roughjs` + Remotion frame math).
 * Replaces DOM-mutating external libraries so multi-shard Cloud renders stay 100% identical.
 */
export const RoughHighlighter: React.FC<RoughHighlighterProps> = ({
  width,
  height = 44,
  kind = "underline",
  color = "#C8321A",
  strokeWidth = 4,
  seed = 42,
  startFrame = 4,
  durationFrames = 18,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = getCurveProgress(frame, fps, "TACTILE_SNAP", durationFrames, startFrame);

  const pathD = useMemo(() => {
    const gen = rough.generator();
    const drawable =
      kind === "box"
        ? gen.rectangle(4, 4, Math.max(20, width - 8), Math.max(16, height - 8), {
            seed,
            roughness: 1.5,
            strokeWidth,
          })
        : kind === "circle"
          ? gen.ellipse(width * 0.5, height * 0.5, Math.max(24, width - 10), Math.max(18, height - 10), {
              seed,
              roughness: 1.4,
              strokeWidth,
            })
          : gen.line(4, height * 0.6, Math.max(20, width - 4), height * 0.55, {
              seed,
              roughness: 1.8,
              strokeWidth,
            });
    return gen.toPaths(drawable).map((item) => item.d);
  }, [width, height, kind, strokeWidth, seed]);

  const totalLen = Math.max(120, Math.round((width + height) * 2.2));
  const dashOffset = Math.round(totalLen * (1 - p));

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ overflow: "visible", pointerEvents: "none", display: "block" }}
    >
      {pathD.map((d, idx) => (
        <path
          key={idx}
          d={d}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={totalLen}
          strokeDashoffset={dashOffset}
        />
      ))}
    </svg>
  );
};
