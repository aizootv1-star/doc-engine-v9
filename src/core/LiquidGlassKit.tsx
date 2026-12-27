import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { mixOklch } from "./oklchColor";
import { GLASS_SETTLE, evaluateSpringAtTime } from "./liquidWaveTransition";

/**
 * Universal Zero-Dependency Liquid & Frosted Glass Remotion Kit (`LiquidGlassKit.tsx`).
 *
 * Synthesizes verified pure CSS/SVG recipes from:
 *   - `V01–V08` quantitative frame/FFT forensics + `config/LIQUID_GLASS_SYSTEM.json`
 *   - MIT `magicuidesign/magicui` (dual-layer masked border beam, counter-rotating conic rim)
 *   - MIT `nolly-studio/cult-ui` (5-layer machined bevel, 4-step progressive blur, micro-caustic filter)
 *   - MIT `shadcn-labs/snapcn` (tabular-nums monotonic counter, pure inline-style zero-Tailwind)
 *   - MIT `bilalgursen/liquid-glass` (squircle corner smoothing, metaball bridge, damped springs)
 *
 * HARD LAWS: Zero `Date.now()`, zero `Math.random()`, zero `requestAnimationFrame`, zero Tailwind,
 * zero `motion/react`, zero dirty 3-4% grain (uses subtle 0.4%-0.8% anti-banding TPDF dither).
 */

export type GlassSkinId =
  | "abyss_teal_prism"
  | "emerald_obsidian"
  | "midnight_ice_polarity"
  | "violet_flashbang_saas"
  | "noir_volt_product"
  | "lavender_mint_hardware";

export interface GlassSkin {
  id: GlassSkinId;
  bgBase: string;
  bgDeep: string;
  bgGlow: string;
  midTone: string;
  lightBgCenter: string;
  lightBgEdge: string;
  cardCavity: string;
  inkPrimary: string;
  inkOnLight: string;
  inkMuted: string;
  accentPrimary: string;
  accentSecondary: string;
  accentTertiary: string;
  interruptAccent: string;
  positiveBadge: string;
}

export const GLASS_SKINS: Record<GlassSkinId, GlassSkin> = {
  abyss_teal_prism: {
    id: "abyss_teal_prism",
    bgBase: "#000C0D",
    bgDeep: "#02171A",
    bgGlow: "#0B5B49",
    midTone: "#26887A",
    lightBgCenter: "#F3FBFC",
    lightBgEdge: "#DCEFF2",
    cardCavity: "#0F2239",
    inkPrimary: "#F8FAFC",
    inkOnLight: "#061A1E",
    inkMuted: "rgba(232, 248, 246, 0.72)",
    accentPrimary: "#75FEFF",
    accentSecondary: "#A559F7",
    accentTertiary: "#FE96FF",
    interruptAccent: "#FFBD3A",
    positiveBadge: "#34D399",
  },
  emerald_obsidian: {
    id: "emerald_obsidian",
    bgBase: "#05110B",
    bgDeep: "#010209",
    bgGlow: "#113B1E",
    midTone: "#1F854F",
    lightBgCenter: "#F2FBF5",
    lightBgEdge: "#D9F0E1",
    cardCavity: "#07170D",
    inkPrimary: "#EEFBF2",
    inkOnLight: "#081C11",
    inkMuted: "rgba(173, 216, 204, 0.70)",
    accentPrimary: "#64FF93",
    accentSecondary: "#6FFBFC",
    accentTertiary: "#FCD575",
    interruptAccent: "#FCD575",
    positiveBadge: "#64FF93",
  },
  midnight_ice_polarity: {
    id: "midnight_ice_polarity",
    bgBase: "#040810",
    bgDeep: "#0C192D",
    bgGlow: "#1C2243",
    midTone: "#25406B",
    lightBgCenter: "#F7F9FD",
    lightBgEdge: "#EDF3FA",
    cardCavity: "#141A26",
    inkPrimary: "#F2F6FC",
    inkOnLight: "#0D1321",
    inkMuted: "rgba(195, 206, 218, 0.72)",
    accentPrimary: "#0093FF",
    accentSecondary: "#00C5A2",
    accentTertiary: "#9E78FF",
    interruptAccent: "#FF6D9E",
    positiveBadge: "#00C5A2",
  },
  violet_flashbang_saas: {
    id: "violet_flashbang_saas",
    bgBase: "#020408",
    bgDeep: "#030C09",
    bgGlow: "#2F1B4E",
    midTone: "#523285",
    lightBgCenter: "#F8EFFD",
    lightBgEdge: "#DAADFC",
    cardCavity: "#161E2D",
    inkPrimary: "#FFFFFF",
    inkOnLight: "#1D0E2A",
    inkMuted: "rgba(220, 227, 232, 0.70)",
    accentPrimary: "#12FFB6",
    accentSecondary: "#46F6EF",
    accentTertiary: "#D022A4",
    interruptAccent: "#EAE90A",
    positiveBadge: "#1DB46A",
  },
  noir_volt_product: {
    id: "noir_volt_product",
    bgBase: "#05070A",
    bgDeep: "#030409",
    bgGlow: "#23262D",
    midTone: "#1A1D20",
    lightBgCenter: "#F7F9F4",
    lightBgEdge: "#E7EDDA",
    cardCavity: "#0E1113",
    inkPrimary: "#FAFBFA",
    inkOnLight: "#0C1008",
    inkMuted: "rgba(196, 198, 201, 0.72)",
    accentPrimary: "#B4E821",
    accentSecondary: "#8CD212",
    accentTertiary: "#C4E264",
    interruptAccent: "#B4E821",
    positiveBadge: "#8CD212",
  },
  lavender_mint_hardware: {
    id: "lavender_mint_hardware",
    bgBase: "#071920",
    bgDeep: "#050E17",
    bgGlow: "#15484E",
    midTone: "#7D7EB2",
    lightBgCenter: "#F4F5FC",
    lightBgEdge: "#E2E4F5",
    cardCavity: "#0B1B24",
    inkPrimary: "#FFFFFF",
    inkOnLight: "#0C1620",
    inkMuted: "rgba(185, 186, 221, 0.80)",
    accentPrimary: "#34D399",
    accentSecondary: "#B9BADD",
    accentTertiary: "#A79BFF",
    interruptAccent: "#34D399",
    positiveBadge: "#34D399",
  },
};

export const GLASS_EASE = Easing.bezier(0.16, 1, 0.3, 1);

/** Deterministic PRNG (Mulberry32) so particle layouts never call Math.random(). */
export function seededFloat(seed: number): number {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** 5-layer machined specular bevel boxShadow (adapted from MIT cult-ui `texture-card.tsx`). */
export function machinedBevel5(accentHex = "#75FEFF", isLight = false): string {
  if (isLight) {
    return [
      "inset 0 1px 0 rgba(255,255,255,0.95)",
      "inset 0 -1px 1px rgba(15,23,42,0.08)",
      "0 0 0 1px rgba(15,23,42,0.07)",
      "0 12px 32px rgba(15,23,42,0.09)",
      "0 36px 80px rgba(15,23,42,0.08)",
    ].join(", ");
  }
  return [
    "inset 0 1.5px 0 rgba(255,255,255,0.48)",
    "inset 0 -1px 1px rgba(255,255,255,0.10)",
    `0 0 0 1px rgba(255,255,255,0.18)`,
    `0 0 12px ${accentHex}40`,
    `0 24px 60px rgba(0,0,0,0.52)`,
  ].join(", ");
}

/** Dual-layer masked conic border beam style (adapted from MIT magicui `border-beam.tsx`). */
export function dualLayerBorderBeam(
  angleDeg: number,
  colorA: string,
  colorB: string,
  borderPx = 1.5,
): React.CSSProperties {
  return {
    position: "absolute",
    inset: 0,
    borderRadius: "inherit",
    padding: borderPx,
    pointerEvents: "none",
    background: `conic-gradient(from ${angleDeg.toFixed(1)}deg at 50% 50%, transparent 0deg, ${colorA} 48deg, ${colorB} 92deg, transparent 150deg, transparent 360deg)`,
    WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
    WebkitMaskComposite: "xor",
    maskComposite: "exclude",
  };
}

/** Counter-rotating conic metallic rim style (adapted from MIT magicui `shine-border.tsx`). */
export function counterRotatingConicRim(
  phaseDeg: number,
  colorA: string,
  colorB: string,
): React.CSSProperties {
  return {
    position: "absolute",
    inset: -1.5,
    borderRadius: "inherit",
    padding: 1.5,
    pointerEvents: "none",
    opacity: 0.72,
    background: `conic-gradient(from ${(-phaseDeg * 0.7).toFixed(1)}deg at 50% 50%, rgba(255,255,255,0.55) 0deg, transparent 70deg, ${colorB}99 165deg, transparent 225deg, ${colorA}CC 305deg, rgba(255,255,255,0.55) 360deg)`,
    WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
    WebkitMaskComposite: "xor",
    maskComposite: "exclude",
  };
}

/** Smooth continuous squircle SVG path (superellipse n=3.26 approximating iOS 0.8125 smoothing). */
export function squirclePath(w: number, h: number, r: number): string {
  const cr = Math.min(r, w * 0.5, h * 0.5);
  const k = cr * 0.18;
  return [
    `M ${cr} 0`,
    `L ${w - cr} 0`,
    `C ${w - k} 0, ${w} ${k}, ${w} ${cr}`,
    `L ${w} ${h - cr}`,
    `C ${w} ${h - k}, ${w - k} ${h}, ${w - cr} ${h}`,
    `L ${cr} ${h}`,
    `C ${k} ${h}, 0 ${h - k}, 0 ${h - cr}`,
    `L 0 ${cr}`,
    `C 0 ${k}, ${k} 0, ${cr} 0 Z`,
  ].join(" ");
}

/** Dynamic SVG metaball bridge neck between two circles separated along X (radius r1, r2, dist d). */
export function metaballNeckPath(r1: number, r2: number, dist: number, pull = 0.52): string {
  if (dist <= 0 || dist > (r1 + r2) * 1.95) return "";
  const y1 = r1 * pull;
  const y2 = r2 * pull;
  const mx = dist * 0.5;
  const pinch = Math.max(2.0, Math.min(y1, y2) * (1 - Math.min(1, dist / ((r1 + r2) * 1.95)) * 0.72));
  return [
    `M 0 ${(-y1).toFixed(2)}`,
    `Q ${mx.toFixed(2)} ${(-pinch).toFixed(2)} ${dist.toFixed(2)} ${(-y2).toFixed(2)}`,
    `L ${dist.toFixed(2)} ${y2.toFixed(2)}`,
    `Q ${mx.toFixed(2)} ${pinch.toFixed(2)} 0 ${y1.toFixed(2)} Z`,
  ].join(" ");
}

/** Perpetual gentle idle drift so held glass cards never freeze dead (V01-V08 law). */
export function glassIdleMotion(frame: number, fps: number, seed = 0, ampPx = 6): React.CSSProperties {
  const t = frame / Math.max(1, fps);
  const dy = Math.sin(t * 1.55 + seed * 1.7) * ampPx;
  const dx = Math.cos(t * 0.92 + seed * 2.3) * (ampPx * 0.35);
  const rot = Math.sin(t * 0.75 + seed) * 0.45;
  return {
    transform: `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg)`,
  };
}

/** 4-step progressive backdrop blur edge strip (adapted from MIT cult-ui `progressive-blur.tsx`). */
export const ProgressiveBlur4: React.FC<{ edge?: "bottom" | "top"; heightPx?: number }> = ({
  edge = "bottom",
  heightPx = 120,
}) => {
  const layers = [2, 6, 12, 22];
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        [edge]: 0,
        height: heightPx,
        pointerEvents: "none",
      }}
    >
      {layers.map((blur, i) => {
        const start = i * 22;
        const grad =
          edge === "bottom"
            ? `linear-gradient(to bottom, transparent ${start}%, black ${start + 34}%)`
            : `linear-gradient(to top, transparent ${start}%, black ${start + 34}%)`;
        return (
          <div
            key={blur}
            style={{
              position: "absolute",
              inset: 0,
              backdropFilter: `blur(${blur}px)`,
              WebkitBackdropFilter: `blur(${blur}px)`,
              maskImage: grad,
              WebkitMaskImage: grad,
            }}
          />
        );
      })}
    </div>
  );
};

/** Optional micro-caustic SVG filter definition (adapted from MIT cult-ui `liquid-button.tsx`). */
export const MicroCausticFilterDefs: React.FC<{ id?: string; scale?: number }> = ({
  id = "v9-micro-caustic",
  scale = 14,
}) => (
  <svg width={0} height={0} style={{ position: "absolute", pointerEvents: "none" }} aria-hidden>
    <defs>
      <filter id={id} x="-15%" y="-15%" width="130%" height="130%">
        <feTurbulence type="fractalNoise" baseFrequency="0.018 0.028" numOctaves={2} seed={7} result="noise" />
        <feDisplacementMap in="SourceGraphic" in2="noise" scale={scale} xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </defs>
  </svg>
);

/** Dual-plane 4-point concave hollow glass star bokeh (sharp TL mid-plane + blurred BR FG plane). */
export const LiquidStarBokeh: React.FC<{ accentHex: string; secondaryHex: string; lightMode?: boolean }> = ({
  accentHex,
  secondaryHex,
  lightMode = false,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / Math.max(1, fps);
  const starPath = "M 50 0 C 56 36, 64 44, 100 50 C 64 56, 56 64, 50 100 C 44 64, 36 56, 0 50 C 36 44, 44 36, 50 0 Z";
  const tlSize = Math.round(Math.min(width, height) * 0.085);
  const brSize = Math.round(Math.min(width, height) * 0.22);
  const driftA = Math.sin(t * 0.85) * 10;
  const driftB = Math.cos(t * 0.6) * 14;
  const strokeOpacity = lightMode ? 0.22 : 0.62;
  return (
    <AbsoluteFill style={{ pointerEvents: "none", overflow: "hidden" }}>
      <svg
        width={tlSize}
        height={tlSize}
        viewBox="0 0 100 100"
        style={{
          position: "absolute",
          left: "7%",
          top: "14%",
          opacity: strokeOpacity,
          transform: `translate3d(0, ${driftA.toFixed(1)}px, 0) rotate(${(t * 8).toFixed(1)}deg)`,
          filter: `drop-shadow(0 0 10px ${accentHex}66)`,
        }}
      >
        <path d={starPath} fill={`${accentHex}14`} stroke={accentHex} strokeWidth={2.2} />
      </svg>
      <svg
        width={brSize}
        height={brSize}
        viewBox="0 0 100 100"
        style={{
          position: "absolute",
          right: "-4%",
          bottom: "10%",
          opacity: lightMode ? 0.14 : 0.34,
          transform: `translate3d(${driftB.toFixed(1)}px, ${(-driftA * 0.8).toFixed(1)}px, 0) rotate(${(-t * 5).toFixed(1)}deg)`,
          filter: "blur(16px)",
        }}
      >
        <path d={starPath} fill={`${secondaryHex}28`} stroke={secondaryHex} strokeWidth={3.5} />
      </svg>
    </AbsoluteFill>
  );
};

/** 4-Layer Background Depth Stack (cool gradient -> radial backlight -> grid/motes -> star bokeh). */
export const GlassDepthCanvas: React.FC<{
  skin: GlassSkin;
  lightMode?: boolean;
  showGrid?: boolean;
  children: React.ReactNode;
}> = ({ skin, lightMode = false, showGrid = true, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / Math.max(1, fps);
  const pulseX = 50 + Math.sin(t * 0.42) * 10;
  const pulseY = 34 + Math.cos(t * 0.33) * 6;
  const motes = Array.from({ length: 14 }, (_, i) => ({
    x: seededFloat(i * 19 + 3) * 100,
    y: ((seededFloat(i * 31 + 7) * 100 + t * (1.2 + seededFloat(i * 5) * 2.0)) % 110) - 5,
    s: 2 + seededFloat(i * 43 + 11) * 4,
    op: 0.12 + seededFloat(i * 59 + 13) * 0.28,
  }));

  return (
    <AbsoluteFill
      style={{
        overflow: "hidden",
        background: lightMode
          ? `radial-gradient(circle at ${pulseX.toFixed(1)}% ${pulseY.toFixed(1)}%, ${skin.lightBgCenter} 0%, ${skin.lightBgEdge} 100%)`
          : `linear-gradient(160deg, ${skin.bgDeep} 0%, ${skin.bgBase} 58%, ${mixOklch(skin.bgBase, skin.bgGlow, 0.42)} 100%)`,
      }}
    >
      {/* Layer 2: Asymmetric radial backlight (25-40% opacity) */}
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          background: lightMode
            ? `radial-gradient(62% 52% at ${pulseX.toFixed(1)}% ${pulseY.toFixed(1)}%, ${skin.accentPrimary}22 0%, transparent 72%)`
            : `radial-gradient(66% 52% at ${pulseX.toFixed(1)}% ${pulseY.toFixed(1)}%, ${skin.bgGlow}7A 0%, ${skin.accentSecondary}24 44%, transparent 74%)`,
        }}
      />

      {/* Layer 3: 64px architectural grid or subtle drifting dust motes (<20 count) */}
      {showGrid && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            opacity: lightMode ? 0.55 : 0.22,
            backgroundImage: lightMode
              ? "linear-gradient(to right, rgba(13,19,33,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(13,19,33,0.06) 1px, transparent 1px)"
              : "linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)",
            backgroundSize: "64px 64px",
          }}
        />
      )}
      {!lightMode && (
        <AbsoluteFill style={{ pointerEvents: "none" }}>
          {motes.map((m, i) => (
            <div
              key={i}
              style={{
                position: "absolute",
                left: `${m.x.toFixed(1)}%`,
                top: `${m.y.toFixed(1)}%`,
                width: m.s,
                height: m.s,
                borderRadius: "50%",
                backgroundColor: i % 2 === 0 ? skin.accentPrimary : skin.accentTertiary,
                opacity: m.op,
              }}
            />
          ))}
        </AbsoluteFill>
      )}

      {/* Layer 4: Dual-plane optical star bokeh */}
      <LiquidStarBokeh accentHex={skin.accentPrimary} secondaryHex={skin.accentSecondary} lightMode={lightMode} />

      {/* Anti-banding micro-dither (0.4% SVG noise, zero dirty 3-4% grain!) */}
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          opacity: 0.006,
          backgroundImage:
            "repeating-radial-gradient(circle at 0 0, rgba(255,255,255,0.6) 0, rgba(0,0,0,0.6) 1px, transparent 2px)",
          backgroundSize: "6px 6px",
        }}
      />

      {children}
    </AbsoluteFill>
  );
};

/** Frosted Glass Surface: 24-40px blur, 135% saturate, 8% white veil, 135deg directional rim. */
export const FrostedGlassCard: React.FC<{
  skin: GlassSkin;
  lightMode?: boolean;
  borderRadiusPx?: number;
  padding?: string | number;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ skin, lightMode = false, borderRadiusPx = 28, padding = 28, style, children }) => (
  <div
    style={{
      position: "relative",
      borderRadius: borderRadiusPx,
      padding,
      background: lightMode
        ? "rgba(255,255,255,0.72)"
        : "linear-gradient(135deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.05) 100%)",
      backdropFilter: "blur(30px) saturate(135%)",
      WebkitBackdropFilter: "blur(30px) saturate(135%)",
      border: lightMode ? "1.2px solid rgba(13,19,33,0.10)" : "1.2px solid rgba(255,255,255,0.22)",
      boxShadow: lightMode
        ? "inset 0 1px 0 rgba(255,255,255,0.92), 0 18px 46px rgba(13,19,33,0.09)"
        : `inset 0 1px 0 rgba(255,255,255,0.34), 0 22px 54px rgba(0,0,0,0.44)`,
      overflow: "hidden",
      ...style,
    }}
  >
    {children}
  </div>
);

/** Liquid Glass Surface: thick dark cavity, high contrast >=10:1, dual-layer border beam + machined bevel. */
export const LiquidGlassSurface: React.FC<{
  skin: GlassSkin;
  lightMode?: boolean;
  borderRadiusPx?: number;
  padding?: string | number;
  beamSpeedDegPerSec?: number;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({
  skin,
  lightMode = false,
  borderRadiusPx = 36,
  padding = 28,
  beamSpeedDegPerSec = 54,
  style,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const angle = (frame / Math.max(1, fps)) * beamSpeedDegPerSec;
  return (
    <div
      style={{
        position: "relative",
        borderRadius: borderRadiusPx,
        padding,
        background: lightMode
          ? "linear-gradient(145deg, rgba(255,255,255,0.88) 0%, rgba(237,243,250,0.72) 100%)"
          : "linear-gradient(155deg, rgba(16,40,52,0.82) 0%, rgba(6,22,30,0.86) 100%)",
        backdropFilter: "blur(14px) saturate(150%)",
        WebkitBackdropFilter: "blur(14px) saturate(150%)",
        boxShadow: machinedBevel5(skin.accentPrimary, lightMode),
        overflow: "hidden",
        ...style,
      }}
    >
      {/* Top glossy lens crescent arc */}
      <div
        style={{
          position: "absolute",
          left: "10%",
          right: "10%",
          top: 0,
          height: "36%",
          borderRadius: "0 0 50% 50%",
          background: lightMode
            ? "linear-gradient(180deg, rgba(255,255,255,0.92) 0%, transparent 100%)"
            : "linear-gradient(180deg, rgba(255,255,255,0.22) 0%, transparent 100%)",
          pointerEvents: "none",
        }}
      />
      <div style={counterRotatingConicRim(angle, skin.accentPrimary, skin.accentSecondary)} />
      <div style={dualLayerBorderBeam(angle, skin.accentPrimary, skin.accentTertiary, 2)} />
      <div style={{ position: "relative", zIndex: 1 }}>{children}</div>
    </div>
  );
};

/** Dynamic reflow stack: existing items slide smoothly upward when a new pill enters. */
export const DynamicReflowStack: React.FC<{
  items: React.ReactNode[];
  staggerFrames?: number;
  gapPx?: number;
}> = ({ items, staggerFrames = 14, gapPx = 18 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: gapPx }}>
      {items.map((node, idx) => {
        const startF = idx * staggerFrames;
        const tSec = Math.max(0, (frame - startF) / Math.max(1, fps));
        const p = evaluateSpringAtTime(0, 1, GLASS_SETTLE, tSec);
        const op = interpolate(frame, [startF, startF + 10], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
        return (
          <div
            key={idx}
            style={{
              opacity: op,
              transform: `translate3d(0, ${((1 - p) * 34).toFixed(1)}px, 0) scale(${(0.92 + p * 0.08).toFixed(4)})`,
              maxHeight: op > 0.01 ? 260 : 0,
              overflow: "hidden",
            }}
          >
            {node}
          </div>
        );
      })}
    </div>
  );
};

/** Guaranteed monotonic tabular-nums animated counter (zero AI digit glitches/drops). */
export const MonotonicCounter: React.FC<{
  target: number;
  startFrame?: number;
  durationFrames?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  color: string;
  fontSizePx: number;
  fontWeight?: number;
}> = ({
  target,
  startFrame = 4,
  durationFrames = 42,
  decimals = 0,
  prefix = "",
  suffix = "",
  color,
  fontSizePx,
  fontWeight = 900,
}) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [startFrame, startFrame + Math.max(6, durationFrames)], [0, 1], {
    easing: GLASS_EASE,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const val = target * p;
  const formatted = decimals > 0 ? val.toFixed(decimals) : Math.round(val).toLocaleString("en-US");
  return (
    <span
      style={{
        fontVariantNumeric: "tabular-nums",
        fontWeight,
        fontSize: fontSizePx,
        lineHeight: 1.02,
        color,
        letterSpacing: "-0.02em",
      }}
    >
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
};

/** Pure vector cursor + metaball trailing thread clicking target coordinates deterministically. */
export const GlassCursorThread: React.FC<{
  from: { x: number; y: number };
  to: { x: number; y: number };
  accentHex: string;
  clickFrame?: number;
}> = ({ from, to, accentHex, clickFrame = 34 }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [8, clickFrame], [0, 1], {
    easing: GLASS_EASE,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const x = from.x + (to.x - from.x) * p;
  const y = from.y + (to.y - from.y) * p;
  const rippleP = interpolate(frame, [clickFrame, clickFrame + 18], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const clickScale = frame >= clickFrame && frame < clickFrame + 7 ? 0.84 : 1.0;

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 10 }}>
      {rippleP > 0 && rippleP < 1 && (
        <div
          style={{
            position: "absolute",
            left: to.x - 42 * rippleP,
            top: to.y - 42 * rippleP,
            width: 84 * rippleP,
            height: 84 * rippleP,
            borderRadius: "50%",
            border: `2px solid ${accentHex}`,
            opacity: 1 - rippleP,
          }}
        />
      )}
      <svg
        width={38}
        height={38}
        viewBox="0 0 24 24"
        style={{
          position: "absolute",
          left: x,
          top: y,
          transform: `scale(${clickScale})`,
          filter: `drop-shadow(0 4px 12px rgba(0,0,0,0.55)) drop-shadow(0 0 8px ${accentHex}66)`,
        }}
      >
        <path
          d="M4 3 L20 11 L12 13.5 L9.5 21 Z"
          fill="#FFFFFF"
          stroke="#06121A"
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};
