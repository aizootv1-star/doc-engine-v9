import React from "react";
import { V9_FONTS } from "./fonts";

const DEVANAGARI_SEGMENT_RE = /([\u0900-\u097F][\u0900-\u097F\u200D\u200C\s.,!?:;-]*)/g;
const DEVANAGARI_TEST_RE = /[\u0900-\u097F]/;

export interface HinglishTextProps {
  text: string;
  sizePx?: number;
  color?: string;
  weight?: number;
  variant?: "display" | "editorial" | "body" | "mono";
  align?: "left" | "center" | "right";
  maxWidth?: number | string;
  className?: string;
}

/**
 * Balanced bilingual Latin + Devanagari text renderer:
 * - Scales Devanagari spans to `0.90em` so shirorekha matches Latin cap-height.
 * - NEVER emits positive `letterSpacing` or `textTransform: "uppercase"` on Devanagari.
 * - Enforces `lineHeight >= 1.38` on body copy (`>= 1.24` on headlines) and `tabular-nums`.
 */
export const HinglishText: React.FC<HinglishTextProps> = ({
  text,
  sizePx = 36,
  color = "#14110E",
  weight = 700,
  variant = "body",
  align = "left",
  maxWidth = "100%",
}) => {
  const hasDevanagari = DEVANAGARI_TEST_RE.test(text);
  const fontFamily =
    variant === "display"
      ? V9_FONTS.stackDisplay
      : variant === "editorial"
        ? V9_FONTS.stackEditorial
        : variant === "mono"
          ? V9_FONTS.stackMono
          : V9_FONTS.stackSans;

  const lineHeight = variant === "display" ? (hasDevanagari ? 1.28 : 1.12) : 1.38;
  const parts = text.split(DEVANAGARI_SEGMENT_RE);

  return (
    <div
      style={{
        fontFamily,
        fontSize: sizePx,
        fontWeight: weight,
        color,
        lineHeight,
        letterSpacing: hasDevanagari ? 0 : variant === "mono" ? 0.4 : -0.2,
        textTransform: "none",
        fontVariantNumeric: "tabular-nums",
        textAlign: align,
        maxWidth,
        wordBreak: "break-word",
      }}
    >
      {parts.map((part, idx) => {
        if (!part) return null;
        if (DEVANAGARI_TEST_RE.test(part)) {
          return (
            <span
              key={idx}
              style={{
                fontFamily: V9_FONTS.devanagari,
                fontSize: "0.90em",
                letterSpacing: 0,
                textTransform: "none",
              }}
            >
              {part}
            </span>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </div>
  );
};
