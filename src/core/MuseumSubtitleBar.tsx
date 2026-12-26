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

const CLAUSE_BREAK_RE = /[।,;:!?—–]$/;

function buildClauseChunks(words: string[], maxWords: number): string[][] {
  const chunks: string[][] = [];
  let cur: string[] = [];
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    cur.push(w);
    const hitPunct = CLAUSE_BREAK_RE.test(w) && cur.length >= Math.max(2, Math.floor(maxWords * 0.45));
    const remaining = words.length - (i + 1);
    if (hitPunct || cur.length >= maxWords) {
      // Avoid stranding a single orphan word at the end of a beat
      if (remaining === 1 && cur.length < maxWords + 1 && !hitPunct) continue;
      chunks.push(cur);
      cur = [];
    }
  }
  if (cur.length > 0) chunks.push(cur);
  return chunks;
}

/**
 * Museum Plaque Subtitle Caption Bar:
 * - Strips `[CLAIM:id]` metadata tags automatically.
 * - Uses exact Whisper `wordTimings` lookup for millsecond-tight active-word highlight.
 * - Clause/punctuation-aware Hindi & Hinglish chunking (never chops mid-phrase blindly!).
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
  const isHighContrastPill = preset === "high_contrast_pill";
  const isModernDark = isHormozi || isMinimalDoc || isHighContrastPill;

  let content: React.ReactNode;
  if (cleanWords.length > 0) {
    const activeIdx = resolveActiveWordIndex(cleanWords, validTimings, currentSec, durationInFrames / fps);

    const maxChunkWords = isHormozi || isHighContrastPill ? (isVertical ? 5 : 7) : isVertical ? 6 : 9;
    const chunks = buildClauseChunks(cleanWords, maxChunkWords);
    let offset = 0;
    let chunkStart = 0;
    let chunk = chunks[0] || cleanWords;
    for (const c of chunks) {
      if (activeIdx < offset + c.length) {
        chunk = c;
        chunkStart = offset;
        break;
      }
      offset += c.length;
      chunk = c;
      chunkStart = offset - c.length;
    }
    const hasDeva = chunk.some((w) => DEVANAGARI_TEST_RE.test(w));

    content = (
      <div
        style={{
          fontFamily: V9_FONTS.stackSans,
          fontSize: isHighContrastPill ? (isVertical ? 54 : 40) : isHormozi ? (isVertical ? 54 : 40) : isVertical ? 42 : 28,
          fontWeight: isModernDark ? 800 : 800,
          lineHeight: isHighContrastPill ? 1.32 : 1.38,
          letterSpacing: hasDeva ? 0 : -0.2,
          textAlign: "center",
          fontVariantNumeric: "tabular-nums",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
          gap: isHighContrastPill ? "6px 14px" : isHormozi ? "8px 14px" : "6px 10px",
        }}
      >
        {chunk.map((wordStr, idx) => {
          const globalIdx = chunkStart + idx;
          const isActive = globalIdx === activeIdx;
          const isDevaWord = DEVANAGARI_TEST_RE.test(wordStr);
          const isNumeric = !isDevaWord && NUMERIC_EMPHASIS_RE.test(wordStr.replace(/[,.;:!?]/g, ""));
          const wordBg = isHighContrastPill
            ? "transparent"
            : isHormozi
              ? isActive
                ? "#FACC15"
                : "transparent"
              : isMinimalDoc
                ? "transparent"
                : isActive
                  ? "#C8321A"
                  : "transparent";
          const wordFg = isHighContrastPill
            ? isActive
              ? "#FACC15"
              : "#FFFFFF"
            : isHormozi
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
                padding: isHighContrastPill ? "2px 4px" : isActive ? "1px 8px" : "1px 2px",
                borderRadius: isHormozi ? 8 : 4,
                fontFamily: isDevaWord ? V9_FONTS.devanagari : V9_FONTS.sans,
                fontSize: isDevaWord ? (isHighContrastPill ? "0.98em" : "0.90em") : "1em",
                letterSpacing: 0,
                textShadow: isHighContrastPill
                  ? isActive
                    ? "0 4px 14px rgba(0,0,0,0.92), 0 0 18px rgba(250,204,21,0.38)"
                    : "0 3px 12px rgba(0,0,0,0.92), 0 1px 2px rgba(0,0,0,0.95)"
                  : isHormozi && !isActive
                    ? "0 3px 0 #111215, 0 0 12px rgba(0,0,0,0.9)"
                    : undefined,
                transform: isActive ? `scale(${isHormozi ? 1.14 : isHighContrastPill ? 1.09 : 1.05})` : "scale(1)",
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
        sizePx={isVertical ? 44 : 28}
        weight={800}
        variant="body"
        align="center"
        color={isModernDark ? "#FFFFFF" : "#14110E"}
      />
    );
  }

  return (
    <div
      style={{
        position: "absolute",
        left: isVertical ? 60 : Math.round(width * 0.14),
        right: isVertical ? 60 : Math.round(width * 0.14),
        bottom: isVertical ? 292 : 46,
        display: "flex",
        justifyContent: "center",
        zIndex: 60,
        opacity: p,
        transform: `translate3d(0, ${Math.round((1 - p) * 14)}px, 0)`,
        pointerEvents: "none",
      }}
    >
      <div
        style={
          isHighContrastPill
            ? {
                backgroundColor: "rgba(9, 11, 16, 0.72)",
                border: "1px solid rgba(255, 255, 255, 0.14)",
                boxShadow: "0 14px 36px rgba(0,0,0,0.55)",
                borderRadius: 20,
                padding: isVertical ? "14px 28px" : "10px 24px",
                maxWidth: isVertical ? "94%" : Math.round(width * 0.76),
              }
            : isHormozi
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
