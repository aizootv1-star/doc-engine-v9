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
  allowLegacyBoxedCaptions?: boolean;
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
  allowLegacyBoxedCaptions = false,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  const cleanText = narration.replace(CLAIM_TAG_STRIP_RE, "").replace(/\s{2,}/g, " ").trim();
  if (!cleanText) return null;

  // Stage #07 anti-box policy guard: route banned boxed pill presets cleanly to bare_centered_devanagari unless explicitly opted in.
  const effectivePreset: CaptionPreset =
    !allowLegacyBoxedCaptions && (preset === "hormozi_pop" || preset === "high_contrast_pill")
      ? "bare_centered_devanagari"
      : preset;

  const p = getCurveProgress(frame, fps, effectivePreset === "hormozi_pop" ? "POP_OVER" : "TACTILE_SNAP", 10, 0);
  const currentSec = frame / fps;

  // Use clean spelled words from beat narration paired with real Whisper word boundaries when present
  const cleanWords = cleanText.split(/\s+/).filter(Boolean);
  const validTimings = wordTimings && wordTimings.length > 0 ? wordTimings : null;
  const isBareCentered = preset === "bare_centered_devanagari" || effectivePreset === "bare_centered_devanagari";
  const isHormozi = effectivePreset === "hormozi_pop";
  const isMinimalDoc = effectivePreset === "minimal_doc";
  const isHighContrastPill = effectivePreset === "high_contrast_pill";
  const isModernDark = isBareCentered || isHormozi || isMinimalDoc || isHighContrastPill;

  if (isBareCentered) {
    // L105: Zero-box, HarfBuzz letterSpacing=0px centered Devanagari/Hinglish caption (>=0.85 opacity across cuts).
    const bareFadeFrames = 2;
    const bareAlpha = Math.min(
      1,
      Math.max(0.85, (frame + 1) / bareFadeFrames),
      Math.max(0.85, (durationInFrames - frame) / bareFadeFrames),
    );
    const bareWords = cleanWords;
    const bareActiveIdx = resolveActiveWordIndex(bareWords, validTimings, currentSec, durationInFrames / fps);
    const bareChunks = buildClauseChunks(bareWords, isVertical ? 4 : 7);
    let bOff = 0;
    let bStart = 0;
    let bChunk = bareChunks[0] || bareWords;
    for (const c of bareChunks) {
      if (bareActiveIdx < bOff + c.length) {
        bChunk = c;
        bStart = bOff;
        break;
      }
      bOff += c.length;
      bChunk = c;
      bStart = bOff - c.length;
    }
    return (
      <div
        style={{
          position: "absolute",
          left: isVertical ? "8%" : "12%",
          right: isVertical ? "8%" : "12%",
          bottom: isVertical ? 290 : 84,
          display: "flex",
          justifyContent: "center",
          zIndex: 60,
          opacity: bareAlpha,
          backgroundColor: "transparent",
          border: "none",
          borderRadius: 0,
          boxShadow: "none",
          backdropFilter: "none",
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            alignItems: "center",
            gap: isVertical ? "4px 12px" : "4px 10px",
            textAlign: "center",
            fontFamily: `${V9_FONTS.devanagari}, ${V9_FONTS.sans}, sans-serif`,
            fontSize: isVertical ? 54 : 38,
            fontWeight: 800,
            lineHeight: 1.38,
            letterSpacing: 0,
            textTransform: "none",
            fontVariantNumeric: "tabular-nums",
            backgroundColor: "transparent",
          }}
        >
          {bChunk.map((wStr, idx) => {
            const gIdx = bStart + idx;
            const isAct = gIdx === bareActiveIdx;
            const isDeva = DEVANAGARI_TEST_RE.test(wStr);
            return (
              <span
                key={`${gIdx}-${wStr}`}
                style={{
                  display: "inline-block",
                  color: isAct ? "#FACC15" : "#F8FAFC",
                  backgroundColor: "transparent",
                  fontFamily: isDeva ? V9_FONTS.devanagari : V9_FONTS.sans,
                  fontSize: isDeva ? "0.90em" : "1em",
                  letterSpacing: 0,
                  textShadow: isAct
                    ? "0 4px 22px rgba(0,0,0,0.92), 0 1px 4px rgba(0,0,0,0.96), 0 0 16px rgba(250,204,21,0.28)"
                    : "0 4px 22px rgba(0,0,0,0.90), 0 1px 4px rgba(0,0,0,0.95)",
                }}
              >
                {wStr}
              </span>
            );
          })}
        </div>
      </div>
    );
  }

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
