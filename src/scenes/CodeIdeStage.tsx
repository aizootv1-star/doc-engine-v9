import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * 3D Tilted Curved-OLED IDE Code-Typing Stage (inspired by MIT zmy16/code-lyric-video):
 * - Deterministic character-by-character typing synced to beat frame timeline
 * - Crisp syntax highlighting, blinking caret, status bar, zero lag or blur overhead.
 */
export const CodeIdeStage: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));

  const enter = getCurveProgress(frame, fps, "CRASH_IN", 14, 0);
  const tiltY = interpolate(frame, [0, beatFrames], [-5.5, 4.5], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const lang = beat.visualData?.codeLang || "typescript";
  const headline = beat.typography?.headline || "LIVE PAYLOAD TRACE";
  const narrationClean = (beat.narration || "").replace(/\[CLAIM:[^\]]+\]/g, "").trim().slice(0, 56);
  const defaultLines = [
    `// ${headline}`,
    `const event = {`,
    `  summary: ${JSON.stringify(narrationClean || headline)},`,
    `  verified: true,`,
    `};`,
    `dispatch(event);`,
  ];
  const lines = beat.visualData?.codeLines?.length ? beat.visualData.codeLines : defaultLines;
  const fullText = lines.join("\n");
  const visibleChars = Math.max(
    1,
    Math.round(
      interpolate(frame, [2, Math.max(16, beatFrames - 8)], [0, fullText.length], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      }),
    ),
  );
  const typedLines = fullText.slice(0, visibleChars).split("\n");
  const caretOn = Math.floor(frame / 8) % 2 === 0;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#090D12",
        padding: isVertical ? "96px 40px 280px" : "48px 72px 124px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: isVertical ? 980 : 1480,
          backgroundColor: "#0D1117",
          border: `2px solid ${palette.accent}`,
          borderRadius: 16,
          boxShadow: `0 24px 60px rgba(0,0,0,0.75), 0 0 0 1px rgba(56,189,248,0.22)`,
          overflow: "hidden",
          transform: `perspective(1200px) rotateY(${tiltY.toFixed(2)}deg) scale(${Math.min(1.04, enter).toFixed(4)})`,
        }}
      >
        {/* Top Window Chrome */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 18px",
            backgroundColor: "#161B22",
            borderBottom: "1px solid #30363D",
          }}
        >
          <div style={{ display: "flex", gap: 8 }}>
            <div style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#FF5F56" }} />
            <div style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#FFBD2E" }} />
            <div style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#27C93F" }} />
          </div>
          <HinglishText text={`engine.${lang === "python" ? "py" : "ts"} — ${headline}`} sizePx={isVertical ? 17 : 14} variant="mono" weight={700} color="#94A3B8" />
          <div style={{ padding: "2px 10px", backgroundColor: palette.accent, borderRadius: 6 }}>
            <HinglishText text={lang.toUpperCase()} sizePx={12} variant="mono" weight={900} color="#090D12" />
          </div>
        </div>

        {/* Code Body */}
        <div
          style={{
            padding: isVertical ? "26px 24px" : "28px 34px",
            fontFamily: "JetBrains Mono, monospace",
            fontSize: isVertical ? 26 : 24,
            lineHeight: 1.55,
            minHeight: isVertical ? 460 : 380,
            color: "#E2E8F0",
            whiteSpace: "pre-wrap",
          }}
        >
          {typedLines.map((ln, idx) => {
            const isLast = idx === typedLines.length - 1;
            const isComment = ln.trimStart().startsWith("//") || ln.trimStart().startsWith("#");
            const isDiffAdd = ln.trimStart().startsWith("+");
            const isDiffDel = ln.trimStart().startsWith("-");
            const fg = isComment ? "#64748B" : isDiffAdd ? "#4ADE80" : isDiffDel ? "#FB7185" : "#E2E8F0";
            return (
              <div key={idx} style={{ display: "flex", gap: 16 }}>
                <span style={{ color: "#475569", userSelect: "none", width: 28, textAlign: "right" }}>{idx + 1}</span>
                <span style={{ color: fg }}>
                  {ln}
                  {isLast && caretOn && (
                    <span style={{ display: "inline-block", width: 11, height: "1em", backgroundColor: palette.accent, marginLeft: 3, verticalAlign: "text-bottom" }} />
                  )}
                </span>
              </div>
            );
          })}
        </div>

        {/* Bottom Status Bar */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            padding: "8px 18px",
            backgroundColor: "#161B22",
            borderTop: "1px solid #30363D",
          }}
        >
          <HinglishText text={`UTF-8 • LN ${typedLines.length}/${lines.length}`} sizePx={13} variant="mono" weight={700} color="#64748B" />
          <HinglishText text="V9 STUDIO // ZERO LATENCY" sizePx={13} variant="mono" weight={800} color={palette.accent} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
