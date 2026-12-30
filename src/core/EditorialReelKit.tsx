import React from "react";
import { AbsoluteFill } from "remotion";
import { V9_FONTS } from "./fonts";

function detRand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Reusable Editorial Film-Edge Overlay (distilled from REF_6/REF_8 Meanwhile Mayank):
 * vertical paper-fold crease at 59%, faint left sprocket holes, and drifting dust motes.
 */
export const EditorialPaperSprocketOverlay: React.FC<{
  globalT: number;
  dustCount?: number;
  vignetteAlpha?: number;
}> = ({ globalT, dustCount = 16, vignetteAlpha = 0.34 }) => (
  <AbsoluteFill style={{ pointerEvents: "none", zIndex: 40 }}>
    <div
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        left: "59%",
        width: 4,
        background:
          "linear-gradient(90deg, rgba(0,0,0,0.28) 0%, rgba(255,255,255,0.22) 55%, rgba(0,0,0,0.0) 100%)",
      }}
    />
    {Array.from({ length: 12 }).map((_, i) => (
      <div
        key={i}
        style={{
          position: "absolute",
          left: 16,
          top: 90 + i * 155 + Math.sin(globalT * 0.4 + i) * 1.5,
          width: 14,
          height: 22,
          borderRadius: 6,
          backgroundColor: "rgba(0,0,0,0.22)",
          boxShadow: "inset 0 1px 2px rgba(0,0,0,0.45), 0 1px 0 rgba(255,255,255,0.12)",
        }}
      />
    ))}
    {Array.from({ length: dustCount }).map((_, i) => {
      const bx = detRand(i * 3.1) * 1080;
      const by = ((detRand(i * 7.7) * 1920 - globalT * (28 + (i % 4) * 16)) % 1920 + 1920) % 1920;
      const sz = 4 + (i % 5) * 3;
      return (
        <div
          key={i}
          style={{
            position: "absolute",
            left: bx + Math.sin(globalT * 0.9 + i) * 18,
            top: by,
            width: sz,
            height: sz,
            borderRadius: "50%",
            backgroundColor: i % 2 === 0 ? "rgba(255,248,220,0.26)" : "rgba(255,255,255,0.16)",
          }}
        />
      );
    })}
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 78% 72% at 50% 50%, rgba(0,0,0,0) 48%, rgba(0,0,0,${vignetteAlpha}) 100%)`,
      }}
    />
  </AbsoluteFill>
);

/**
 * Top-left 2-line condensed display hook (REF_6/REF_8 hierarchy — ZERO card/box clutter).
 */
export const MayankPunchTitle: React.FC<{
  kicker: string;
  headline: string;
  accentColor: string;
  enter: number;
}> = ({ kicker, headline, accentColor, enter }) => (
  <div
    style={{
      position: "absolute",
      top: 126,
      left: 62,
      right: 62,
      zIndex: 35,
      display: "flex",
      flexDirection: "column",
      gap: 2,
      opacity: Math.min(1, enter * 1.3),
      transform: `translate3d(${((1 - enter) * -38).toFixed(1)}px, 0, 0)`,
      pointerEvents: "none",
    }}
  >
    <div
      style={{
        fontFamily: V9_FONTS.stackDisplay,
        fontSize: 64,
        lineHeight: 0.98,
        letterSpacing: 1.5,
        color: "#FFFFFF",
        textShadow: "0 6px 20px rgba(0,0,0,0.58)",
      }}
    >
      {kicker}
    </div>
    <div
      style={{
        fontFamily: V9_FONTS.stackDisplay,
        fontSize: 124,
        lineHeight: 0.92,
        letterSpacing: 2,
        color: accentColor,
        textShadow: "0 10px 30px rgba(0,0,0,0.55)",
      }}
    >
      {headline}
    </div>
  </div>
);

/**
 * Figma-Blue Keyword Selection Caption (distilled from REF_3 Banana Tree & REF_5 nutrivae.co):
 * upcoming words stay soft translucent grey, spoken words lock crisp white, and the single
 * highlighted power word wears a #2563EB selection border with 4 white corner handles.
 */
export const FigmaKeywordCaption: React.FC<{
  words: string[];
  activeWordIdx: number;
  highlightIdx: number;
  bottomPx?: number;
}> = ({ words, activeWordIdx, highlightIdx, bottomPx = 310 }) => (
  <div
    style={{
      position: "absolute",
      left: 64,
      right: 64,
      bottom: bottomPx,
      display: "flex",
      flexWrap: "wrap",
      justifyContent: "center",
      alignItems: "center",
      gap: "8px 16px",
      zIndex: 45,
      pointerEvents: "none",
    }}
  >
    {words.map((word, idx) => {
      const isSpoken = idx <= activeWordIdx;
      const isSelected = idx === highlightIdx;
      return (
        <span
          key={`${idx}-${word}`}
          style={{
            position: "relative",
            display: "inline-block",
            padding: isSelected ? "4px 12px" : "2px 4px",
            fontFamily: V9_FONTS.stackSans,
            fontSize: 52,
            fontWeight: 900,
            lineHeight: 1.2,
            color: isSelected ? "#FFFFFF" : isSpoken ? "#FFFFFF" : "rgba(255,255,255,0.42)",
            backgroundColor: isSelected ? "rgba(37,99,235,0.88)" : "transparent",
            border: isSelected ? "3px solid #60A5FA" : "none",
            textShadow: "0 4px 14px rgba(0,0,0,0.68)",
            whiteSpace: "nowrap",
            flexShrink: 0,
          }}
        >
          {word}
          {isSelected && (
            <>
              {[
                { left: -6, top: -6 },
                { right: -6, top: -6 },
                { left: -6, bottom: -6 },
                { right: -6, bottom: -6 },
              ].map((pos, c) => (
                <span
                  key={c}
                  style={{
                    position: "absolute",
                    width: 10,
                    height: 10,
                    backgroundColor: "#FFFFFF",
                    border: "2px solid #2563EB",
                    ...pos,
                  }}
                />
              ))}
            </>
          )}
        </span>
      );
    })}
  </div>
);

/**
 * Curved yellow pointer arrow (distilled from REF_1 Anmol Pandey — zero boxed badges).
 */
export const AnmolPointerArrow: React.FC<{
  x: number;
  y: number;
  rotateDeg?: number;
  scale?: number;
  progress: number;
}> = ({ x, y, rotateDeg = -18, scale = 1, progress }) => (
  <svg
    width={140}
    height={96}
    viewBox="0 0 140 96"
    style={{
      position: "absolute",
      left: x,
      top: y,
      transform: `rotate(${rotateDeg}deg) scale(${(scale * (0.75 + Math.min(1, progress) * 0.25)).toFixed(3)})`,
      opacity: Math.min(1, progress * 1.4),
      filter: "drop-shadow(0 8px 16px rgba(0,0,0,0.55))",
      zIndex: 34,
      pointerEvents: "none",
    }}
  >
    <path
      d="M12,68 Q56,14 114,42 L106,24 L134,52 L96,62 L106,50 Q58,34 22,76 Z"
      fill="#FACC15"
      stroke="#18120B"
      strokeWidth="4"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * Bare 1-3 word centered floating caption (distilled from Zack D. R3D_1/R3D_2/REF_4):
 * crisp bold white display text with soft drop shadow ONLY — ZERO boxed card/pill clutter.
 */
export const ZackMinimalCaption: React.FC<{
  text: string;
  bottomPx?: number;
  fontSize?: number;
  color?: string;
}> = ({ text, bottomPx = 300, fontSize = 54, color = "#FFFFFF" }) => (
  <div
    style={{
      position: "absolute",
      left: 56,
      right: 56,
      bottom: bottomPx,
      textAlign: "center",
      fontFamily: V9_FONTS.stackSans,
      fontSize,
      fontWeight: 900,
      lineHeight: 1.12,
      letterSpacing: 0.4,
      color,
      textShadow: "0 4px 16px rgba(0,0,0,0.82), 0 1px 4px rgba(0,0,0,0.9)",
      zIndex: 44,
      pointerEvents: "none",
    }}
  >
    {text}
  </div>
);

/**
 * Subtle corner honesty disclosure tag (distilled from nutrivae.co R3D_3/R3D_5/R3D_7):
 * tiny unobtrusive 'illustration' watermark on stylized 3D anatomical/cosmic cutaways.
 */
export const IllustrationBadge: React.FC<{
  label?: string;
  leftPx?: number;
  bottomPx?: number;
}> = ({ label = "illustration", leftPx = 36, bottomPx = 128 }) => (
  <div
    style={{
      position: "absolute",
      left: leftPx,
      bottom: bottomPx,
      fontFamily: V9_FONTS.stackMono,
      fontSize: 18,
      fontWeight: 500,
      letterSpacing: 0.6,
      color: "rgba(248, 250, 252, 0.56)",
      textShadow: "0 1px 4px rgba(0,0,0,0.75)",
      zIndex: 42,
      pointerEvents: "none",
    }}
  >
    {label}
  </div>
);

/**
 * Bare hairline callout label (distilled from nutrivae.co R3D_5 '1 clove' — ZERO box):
 * clean thin leader stroke pointing at the anatomical/macro prop with plain white label.
 */
export const HairlineCallout: React.FC<{
  label: string;
  anchorX: number;
  anchorY: number;
  labelX: number;
  labelY: number;
}> = ({ label, anchorX, anchorY, labelX, labelY }) => (
  <svg
    style={{
      position: "absolute",
      inset: 0,
      width: "100%",
      height: "100%",
      pointerEvents: "none",
      zIndex: 41,
    }}
  >
    <line
      x1={anchorX}
      y1={anchorY}
      x2={labelX}
      y2={labelY}
      stroke="rgba(255,255,255,0.78)"
      strokeWidth="2"
    />
    <circle cx={anchorX} cy={anchorY} r="4" fill="#FFFFFF" />
    <text
      x={labelX + (labelX >= anchorX ? 10 : -10)}
      y={labelY + 6}
      textAnchor={labelX >= anchorX ? "start" : "end"}
      fill="#FFFFFF"
      fontFamily={V9_FONTS.stackSans}
      fontSize="26"
      fontWeight="700"
      style={{ filter: "drop-shadow(0 2px 6px rgba(0,0,0,0.85))" }}
    >
      {label}
    </text>
  </svg>
);
