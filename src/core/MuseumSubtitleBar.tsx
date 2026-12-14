import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { V9_FONTS } from "./fonts";
import { HinglishText } from "./HinglishTypography";
import { getCurveProgress } from "./motionCurves.v9";
import type { WordTiming } from "../types/episode.v9";

export interface MuseumSubtitleBarProps {
  narration: string;
  accentColor: string;
  wordTimings?: WordTiming[];
}

const CLAIM_TAG_STRIP_RE = /\[CLAIM:[A-Za-z0-9_-]+\]/g;
const DEVANAGARI_TEST_RE = /[\u0900-\u097F]/;

/**
 * Museum Plaque Subtitle Caption Bar:
 * - Strips `[CLAIM:id]` metadata tags automatically.
 * - Uses deterministic Whisper `wordTimings` for crisp active-word highlight (chunks of <= 9 words).
 * - Reserves >= 260px bottom clear margin on 9:16 vertical Shorts.
 */
export const MuseumSubtitleBar: React.FC<MuseumSubtitleBarProps> = ({
  narration,
  accentColor,
  wordTimings,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const cleanText = narration.replace(CLAIM_TAG_STRIP_RE, "").replace(/\s{2,}/g, " ").trim();
  if (!cleanText) return null;

  const p = getCurveProgress(frame, fps, "TACTILE_SNAP", 10, 0);
  const currentSec = frame / fps;

  // Render crisp chunked word-synced karaoke strip when Whisper timings exist
  const validWords = wordTimings && wordTimings.length > 0 ? wordTimings : null;
  let content: React.ReactNode;

  if (validWords) {
    const activeIdxRaw = validWords.findIndex(
      (w) => currentSec >= w.startSec - 0.04 && currentSec <= w.endSec + 0.08,
    );
    const activeIdx =
      activeIdxRaw >= 0
        ? activeIdxRaw
        : validWords.reduce((acc, w, i) => (w.startSec <= currentSec ? i : acc), 0);

    const chunkSize = isVertical ? 6 : 9;
    const chunkIdx = Math.floor(Math.max(0, activeIdx) / chunkSize);
    const chunk = validWords.slice(chunkIdx * chunkSize, (chunkIdx + 1) * chunkSize);
    const hasDeva = chunk.some((w) => DEVANAGARI_TEST_RE.test(w.word));

    content = (
      <div
        style={{
          fontFamily: V9_FONTS.stackSans,
          fontSize: isVertical ? 40 : 28,
          fontWeight: 800,
          lineHeight: 1.38,
          letterSpacing: hasDeva ? 0 : -0.2,
          textAlign: "center",
          fontVariantNumeric: "tabular-nums",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: "6px 10px",
        }}
      >
        {chunk.map((w, idx) => {
          const globalIdx = chunkIdx * chunkSize + idx;
          const isActive = globalIdx === activeIdx;
          const isDevaWord = DEVANAGARI_TEST_RE.test(w.word);
          return (
            <span
              key={`${globalIdx}-${w.word}`}
              style={{
                color: isActive ? "#FBF8F0" : "#14110E",
                backgroundColor: isActive ? "#C8321A" : "transparent",
                padding: isActive ? "1px 8px" : "1px 2px",
                borderRadius: 4,
                fontFamily: isDevaWord ? V9_FONTS.devanagari : V9_FONTS.sans,
                fontSize: isDevaWord ? "0.90em" : "1em",
                letterSpacing: 0,
              }}
            >
              {w.word}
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
        color="#14110E"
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
        style={{
          backgroundColor: "#FBF8F0",
          border: "2px solid #14110E",
          borderLeft: `8px solid ${accentColor}`,
          boxShadow: "5px 5px 0 #14110E",
          padding: isVertical ? "16px 24px" : "12px 24px",
          maxWidth: isVertical ? "100%" : Math.round(width * 0.74),
        }}
      >
        {content}
      </div>
    </div>
  );
};
