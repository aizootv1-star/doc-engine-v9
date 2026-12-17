import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { V9_FONTS } from "./fonts";
import { HinglishText } from "./HinglishTypography";
import { getCurveProgress } from "./motionCurves.v9";
import type { CaptionPreset, WordTiming } from "../types/episode.v9";

export interface MuseumSubtitleBarProps {
  narration: string;
  accentColor: string;
  wordTimings?: WordTiming[];
  preset?: CaptionPreset;
}

const CLAIM_TAG_STRIP_RE = /\[CLAIM:[A-Za-z0-9_-]+\]/g;
const DEVANAGARI_TEST_RE = /[\u0900-\u097F]/;
const NUMERIC_EMPHASIS_RE = /^[$₹€]?\d+(?:[.,]\d+)?(?:[%BMKT]|cr|k)?$/i;

function resolveActiveWordIndex(
  cleanWords: string[],
  validTimings: WordTiming[] | null,
  currentSec: number,
  totalSec: number,
): number {
  const n = cleanWords.length;
  if (n <= 1) return 0;

  if (validTimings && validTimings.length > 0) {
    // True Whisper word-boundary lookup so spoken pauses & emphasis lock tightly to voice
    let matchedPos = -1;
    for (let i = 0; i < validTimings.length; i += 1) {
      const w = validTimings[i];
      if (currentSec >= w.startSec && currentSec <= w.endSec) {
        matchedPos = i;
        break;
      }
      if (currentSec > w.endSec) {
        matchedPos = i;
      }
    }
    if (matchedPos >= 0) {
      if (validTimings.length === n) return Math.min(n - 1, matchedPos);
      const ratio = matchedPos / Math.max(1, validTimings.length - 1);
      return Math.min(n - 1, Math.round(ratio * (n - 1)));
    }
  }

  const spanStart = validTimings ? validTimings[0].startSec : 0;
  const spanEnd = validTimings ? Math.max(spanStart + 0.5, validTimings[validTimings.length - 1].endSec) : totalSec;
  const progress = Math.max(0, Math.min(0.9999, (currentSec - spanStart) / Math.max(0.25, spanEnd - spanStart)));
  return Math.min(n - 1, Math.floor(progress * n));
}

/**
 * Museum Plaque Subtitle Caption Bar:
 * - Strips `[CLAIM:id]` metadata tags automatically.
 * - Uses exact Whisper `wordTimings` lookup for millsecond-tight active-word highlight.
 * - Emphasizes numbers/currency & preserves >= 260px bottom clear zone on 9:16 vertical Shorts.
 */
export const MuseumSubtitleBar: React.FC<MuseumSubtitleBarProps> = ({
  narration,
  accentColor,
  wordTimings,
  preset = "museum_bar",
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  const cleanText = narration.replace(CLAIM_TAG_STRIP_RE, "").replace(/\s{2,}/g, " ").trim();
  if (!cleanText) return null;

  const p = getCurveProgress(frame, fps, preset === "hormozi_pop" ? "POP_OVER" : "TACTILE_SNAP", 10, 0);
  const currentSec = frame / fps;

  // Use clean spelled words from beat narration paired with real Whisper word boundaries when present
  const cleanWords = cleanText.split(/\s+/).filter(Boolean);
  const validTimings = wordTimings && wordTimings.length > 0 ? wordTimings : null;
  const isHormozi = preset === "hormozi_pop";
  const isMinimalDoc = preset === "minimal_doc";

  let content: React.ReactNode;
  if (cleanWords.length > 0) {
    const activeIdx = resolveActiveWordIndex(cleanWords, validTimings, currentSec, durationInFrames / fps);

    const chunkSize = isHormozi ? (isVertical ? 3 : 4) : isVertical ? 6 : 9;
    const chunkIdx = Math.floor(Math.max(0, activeIdx) / chunkSize);
    const chunk = cleanWords.slice(chunkIdx * chunkSize, (chunkIdx + 1) * chunkSize);
    const hasDeva = chunk.some((w) => DEVANAGARI_TEST_RE.test(w));

    content = (
      <div
        style={{
          fontFamily: V9_FONTS.stackSans,
          fontSize: isHormozi ? (isVertical ? 54 : 40) : isVertical ? 40 : 28,
          fontWeight: isHormozi ? 900 : 800,
          lineHeight: 1.38,
          letterSpacing: hasDeva ? 0 : -0.2,
          textAlign: "center",
          fontVariantNumeric: "tabular-nums",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: isHormozi ? "8px 14px" : "6px 10px",
        }}
      >
        {chunk.map((wordStr, idx) => {
          const globalIdx = chunkIdx * chunkSize + idx;
          const isActive = globalIdx === activeIdx;
          const isDevaWord = DEVANAGARI_TEST_RE.test(wordStr);
          const isNumeric = !isDevaWord && NUMERIC_EMPHASIS_RE.test(wordStr.replace(/[,.;:!?]/g, ""));
          const wordBg = isHormozi
            ? isActive
              ? "#FACC15"
              : "transparent"
            : isMinimalDoc
              ? "transparent"
              : isActive
                ? "#C8321A"
                : "transparent";
          const wordFg = isHormozi
            ? isActive
              ? "#111215"
              : "#FFFFFF"
            : isMinimalDoc
              ? isActive
                ? "#FACC15"
                : "#F8FAFC"
              : isActive
                ? "#FBF8F0"
                : isNumeric
                  ? accentColor
                  : "#14110E";
          return (
            <span
              key={`${globalIdx}-${wordStr}`}
              style={{
                display: "inline-block",
                color: wordFg,
                backgroundColor: wordBg,
                padding: isActive ? "1px 8px" : "1px 2px",
                borderRadius: isHormozi ? 8 : 4,
                fontFamily: isDevaWord ? V9_FONTS.devanagari : V9_FONTS.sans,
                fontSize: isDevaWord ? "0.90em" : "1em",
                letterSpacing: 0,
                textShadow: isHormozi && !isActive ? "0 3px 0 #111215, 0 0 12px rgba(0,0,0,0.9)" : undefined,
                transform: isActive ? `scale(${isHormozi ? 1.14 : 1.05})` : "scale(1)",
              }}
            >
              {wordStr}
            </span>
          );
        })}
      </div>
    );
  } else {
    content = (
      <HinglishText
        text={cleanText}
        sizePx={isVertical ? 38 : 26}
        weight={700}
        variant="body"
        align="center"
        color={isHormozi || isMinimalDoc ? "#FFFFFF" : "#14110E"}
      />
    );
  }

  return (
    <div
      style={{
        position: "absolute",
        left: isVertical ? 72 : Math.round(width * 0.14),
        right: isVertical ? 72 : Math.round(width * 0.14),
        bottom: isVertical ? 268 : 42,
        display: "flex",
        justifyContent: "center",
        zIndex: 40,
        opacity: p,
        transform: `translate3d(0, ${Math.round((1 - p) * 14)}px, 0)`,
        pointerEvents: "none",
      }}
    >
      <div
        style={
          isHormozi
            ? {
                backgroundColor: "rgba(17, 18, 21, 0.82)",
                border: `2px solid ${accentColor}`,
                boxShadow: "0 10px 24px rgba(0,0,0,0.45)",
                borderRadius: 14,
                padding: isVertical ? "14px 26px" : "10px 22px",
                maxWidth: isVertical ? "100%" : Math.round(width * 0.72),
              }
            : isMinimalDoc
              ? {
                  backgroundColor: "rgba(11, 15, 23, 0.78)",
                  borderBottom: `3px solid ${accentColor}`,
                  padding: isVertical ? "12px 22px" : "10px 22px",
                  maxWidth: isVertical ? "100%" : Math.round(width * 0.74),
                }
              : {
                  backgroundColor: "#FBF8F0",
                  border: "2px solid #14110E",
                  borderLeft: `8px solid ${accentColor}`,
                  boxShadow: "5px 5px 0 #14110E",
                  padding: isVertical ? "16px 24px" : "12px 24px",
                  maxWidth: isVertical ? "100%" : Math.round(width * 0.74),
                }
        }
      >
        {content}
      </div>
    </div>
  );
};
