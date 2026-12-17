import React from "react";
import { AbsoluteFill, random, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Deterministic generative procedural stage:
 * - Renders rhythmic waveforms, vector flow ribbons, and particle constellations
 *   strictly keyed to frame & `random(seed)` (zero math jitter / non-determinism).
 */
export const CanvasGenerativeStage: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const sec = frame / Math.max(1, fps);
  const enter = getCurveProgress(frame, fps, "CRASH_IN", 14, 0);

  const stamp = beat.visualData?.stampText || "ALGORITHMIC SIGNAL FIELD";
  const headline = beat.typography?.headline || beat.visualData?.statValue || "SYSTEM DYNAMICS";
  const items = beat.visualData?.items || [];

  const waveCount = 7;
  const pointsPerWave = 26;
  const svgW = isVertical ? 960 : 1680;
  const svgH = isVertical ? 760 : 620;

  const paths = Array.from({ length: waveCount }, (_, wIdx) => {
    const baseY = (svgH / (waveCount + 1)) * (wIdx + 1);
    const freq = 0.008 + wIdx * 0.0018;
    const amp = 26 + wIdx * 9;
    const phase = sec * (1.8 + wIdx * 0.35) + wIdx * 0.9;
    let d = "";
    for (let pIdx = 0; pIdx <= pointsPerWave; pIdx += 1) {
      const x = (pIdx / pointsPerWave) * svgW;
      const y = baseY + Math.sin(x * freq + phase) * amp + Math.cos(x * freq * 0.5 - phase * 0.6) * (amp * 0.45);
      d += `${pIdx === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)} `;
    }
    return d;
  });

  const nodes = Array.from({ length: 18 }, (_, i) => {
    const rx = random(`${beat.id}-nx-${i}`);
    const ry = random(`${beat.id}-ny-${i}`);
    const r = 4 + random(`${beat.id}-nr-${i}`) * 7;
    const bob = Math.sin(sec * (1.4 + (i % 4) * 0.4) + i) * 14;
    return {
      cx: rx * (svgW - 80) + 40,
      cy: ry * (svgH - 80) + 40 + bob,
      r,
      hot: i % 3 === 0,
    };
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.bg,
        padding: isVertical ? "88px 48px 280px" : "46px 64px 120px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          backgroundColor: palette.sheet,
          border: `2px solid ${palette.ink}`,
          boxShadow: `6px 6px 0 ${palette.ink}`,
          padding: isVertical ? "16px 20px" : "14px 22px",
          maxWidth: isVertical ? "100%" : "68%",
          transform: `scale(${(0.92 + Math.min(1.06, enter) * 0.08).toFixed(4)})`,
          zIndex: 4,
        }}
      >
        <HinglishText text={stamp} sizePx={isVertical ? 17 : 13} variant="mono" weight={800} color={palette.danger} />
        <div style={{ marginTop: 4 }}>
          <HinglishText text={headline} sizePx={isVertical ? 44 : 34} variant="display" weight={900} color={palette.ink} />
        </div>
      </div>

      <div
        style={{
          flex: 1,
          marginTop: 22,
          marginBottom: items.length > 0 ? 18 : 0,
          backgroundColor: palette.sheet,
          border: `2px solid ${palette.ink}`,
          boxShadow: `8px 8px 0 ${palette.ink}`,
          position: "relative",
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: "100%", height: "100%" }}>
          {paths.map((d, idx) => (
            <path
              key={idx}
              d={d}
              fill="none"
              stroke={idx % 2 === 0 ? palette.accent : palette.danger}
              strokeWidth={idx === 3 ? 4.5 : 2.5}
              strokeOpacity={0.35 + idx * 0.08}
            />
          ))}
          {nodes.map((node, i) => (
            <circle
              key={i}
              cx={node.cx}
              cy={node.cy}
              r={node.r}
              fill={node.hot ? palette.danger : palette.accent}
              stroke={palette.ink}
              strokeWidth={2}
            />
          ))}
        </svg>
      </div>

      {items.length > 0 && (
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", zIndex: 4 }}>
          {items.slice(0, 3).map((item, idx) => (
            <div
              key={idx}
              style={{
                flex: "1 1 200px",
                backgroundColor: item.highlight ? palette.danger : palette.sheet,
                border: `2px solid ${palette.ink}`,
                boxShadow: `4px 4px 0 ${palette.ink}`,
                padding: "10px 14px",
              }}
            >
              <HinglishText
                text={item.label}
                sizePx={isVertical ? 15 : 13}
                variant="mono"
                weight={800}
                color={item.highlight ? "#FBF8F0" : palette.accent}
              />
              <HinglishText
                text={item.value}
                sizePx={isVertical ? 26 : 22}
                variant="display"
                weight={900}
                color={item.highlight ? "#FBF8F0" : palette.ink}
              />
            </div>
          ))}
        </div>
      )}
    </AbsoluteFill>
  );
};
