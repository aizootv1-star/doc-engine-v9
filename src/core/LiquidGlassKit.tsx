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
}> = ({ skin: _skin, lightMode = false, borderRadiusPx = 28, padding = 28, style, children }) => (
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

// =====================================================================
// V2 Volumetric Liquid & Frosted Glass Primitives (V03 / V04 / V07 / V08)
// =====================================================================

/** Clean Sentence-case geometric Sans (`Inter` via V9Inter, NEVER condensed ALL-CAPS Anton!). */
export const CleanGlassText: React.FC<{
  children: React.ReactNode;
  sizePx: number;
  weight?: 500 | 600 | 700 | 800 | 900;
  color?: string;
  gradient?: string;
  tracking?: string;
  lineHeight?: number;
  align?: "left" | "center" | "right";
  style?: React.CSSProperties;
}> = ({
  children,
  sizePx,
  weight = 700,
  color = "#FFFFFF",
  gradient,
  tracking = "-0.03em",
  lineHeight = 1.08,
  align = "center",
  style,
}) => (
  <div
    style={{
      fontFamily: "V9Inter, V9Deva, system-ui, -apple-system, sans-serif",
      fontSize: sizePx,
      fontWeight: weight,
      letterSpacing: tracking,
      lineHeight,
      textAlign: align,
      color: gradient ? "transparent" : color,
      backgroundImage: gradient,
      WebkitBackgroundClip: gradient ? "text" : undefined,
      backgroundClip: gradient ? "text" : undefined,
      ...style,
    }}
  >
    {children}
  </div>
);

/** Top-center volumetric emerald/cyan god-ray shafts (matched to V03 Frame 4–5). */
export const VolumetricGodRays: React.FC<{
  colorHex?: string;
  opacity?: number;
  frame: number;
  fps: number;
}> = ({ colorHex = "#1FFFB3", opacity = 0.24, frame, fps }) => {
  const t = frame / Math.max(1, fps);
  const rays = [-34, -22, -11, -3, 6, 16, 27, 37];
  return (
    <AbsoluteFill style={{ pointerEvents: "none", overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: -80,
          width: 720,
          height: 360,
          transform: "translateX(-50%)",
          background: `radial-gradient(ellipse at 50% 0%, ${colorHex}66 0%, ${colorHex}18 45%, transparent 75%)`,
          filter: "blur(26px)",
        }}
      />
      {rays.map((deg, idx) => {
        const sway = Math.sin(t * (0.45 + idx * 0.07) + idx * 1.1) * 3.5;
        const w = 64 + (idx % 3) * 36;
        const op = opacity * (0.55 + (idx % 2) * 0.45) * (0.85 + Math.sin(t * 1.2 + idx) * 0.15);
        return (
          <div
            key={deg}
            style={{
              position: "absolute",
              left: "50%",
              top: -60,
              width: w,
              height: "78%",
              transformOrigin: "50% 0%",
              transform: `translateX(-50%) rotate(${(deg + sway).toFixed(2)}deg)`,
              background: `linear-gradient(180deg, ${colorHex} 0%, ${colorHex}44 38%, transparent 92%)`,
              opacity: op,
              filter: "blur(18px)",
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

/**
 * Multi-layer extruded 3D beveled hollow 4-point liquid-glass star (matched to V03 / V08).
 * Sharp mid-plane or oversized soft-blurred foreground bokeh plane.
 */
export const GlassStar3D: React.FC<{
  sizePx: number;
  xPct: number;
  yPct: number;
  rotateDeg: number;
  blurPx?: number;
  opacity?: number;
  tintHex?: string;
  idSuffix: string;
}> = ({
  sizePx,
  xPct,
  yPct,
  rotateDeg,
  blurPx = 0,
  opacity = 0.96,
  tintHex = "#5DFFE0",
  idSuffix,
}) => {
  const outer =
    "M 50 3 C 56 35, 65 44, 97 50 C 65 56, 56 65, 50 97 C 44 65, 35 56, 3 50 C 35 44, 44 35, 50 3 Z";
  const inner =
    "M 50 25 C 53.5 41, 59 46.5, 75 50 C 59 53.5, 53.5 59, 50 75 C 46.5 59, 41 53.5, 25 50 C 41 46.5, 46.5 41, 50 25 Z";
  return (
    <div
      style={{
        position: "absolute",
        left: `${xPct.toFixed(2)}%`,
        top: `${yPct.toFixed(2)}%`,
        width: sizePx,
        height: sizePx,
        opacity,
        transform: `translate(-50%, -50%) rotate(${rotateDeg.toFixed(2)}deg)`,
        filter:
          blurPx > 0
            ? `blur(${blurPx}px)`
            : `drop-shadow(0 20px 34px rgba(0,0,0,0.72)) drop-shadow(0 0 28px ${tintHex}77)`,
        pointerEvents: "none",
      }}
    >
      <svg width={sizePx} height={sizePx} viewBox="0 0 100 100">
        <defs>
          <radialGradient id={`gs-core-${idSuffix}`} cx="36%" cy="30%" r="68%">
            <stop offset="0%" stopColor={tintHex} stopOpacity="0.48" />
            <stop offset="48%" stopColor="#074438" stopOpacity="0.78" />
            <stop offset="100%" stopColor="#021916" stopOpacity="0.92" />
          </radialGradient>
          <linearGradient id={`gs-body-${idSuffix}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F2FFFC" stopOpacity="0.96" />
            <stop offset="28%" stopColor={tintHex} stopOpacity="0.82" />
            <stop offset="68%" stopColor="#0A6A55" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#032822" stopOpacity="0.98" />
          </linearGradient>
          <linearGradient id={`gs-rim-${idSuffix}`} x1="8%" y1="0%" x2="92%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
            <stop offset="45%" stopColor={tintHex} stopOpacity="0.88" />
            <stop offset="100%" stopColor="#0F766E" stopOpacity="0.9" />
          </linearGradient>
        </defs>
        {/* 3D extruded dark crystal back wall */}
        <path d={outer} fill="#011612" transform="translate(3.4, 5.2)" />
        {/* Dark translucent teal refracting crystal interior (NO transparent hole!) */}
        <path d={outer} fill={`url(#gs-core-${idSuffix})`} />
        {/* Thick 3D beveled outer crystal ridge */}
        <path
          d={outer}
          fill="none"
          stroke={`url(#gs-body-${idSuffix})`}
          strokeWidth="6.2"
          strokeLinejoin="round"
        />
        {/* Crisp outer specular white-cyan rim */}
        <path
          d={outer}
          fill="none"
          stroke={`url(#gs-rim-${idSuffix})`}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        {/* Dark translucent inner facet valley */}
        <path d={inner} fill="rgba(2,22,19,0.58)" stroke="rgba(204,255,244,0.82)" strokeWidth="2.0" />
        {/* Top-left bright wet specular gleam */}
        <path
          d="M 50 7 C 52 24, 55 32, 62 39"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="3.0"
          strokeLinecap="round"
          opacity="0.92"
        />
        <path
          d="M 9 50 C 24 47, 34 44, 41 37"
          fill="none"
          stroke="#E0FFF9"
          strokeWidth="2.2"
          strokeLinecap="round"
          opacity="0.72"
        />
      </svg>
    </div>
  );
};

/** Glossy 3D spherical liquid-glass droplet bubble with specular crescent & bottom caustic. */
export const GlassBubble3D: React.FC<{
  sizePx: number;
  x: number;
  y: number;
  tintHex?: string;
  opacity?: number;
}> = ({ sizePx, x, y, tintHex = "#65FFE0", opacity = 0.92 }) => (
  <div
    style={{
      position: "absolute",
      left: x - sizePx / 2,
      top: y - sizePx / 2,
      width: sizePx,
      height: sizePx,
      borderRadius: "50%",
      opacity,
      background: `radial-gradient(circle at 32% 26%, rgba(255,255,255,0.68) 0%, ${tintHex}44 20%, rgba(7,46,38,0.66) 62%, rgba(2,18,16,0.92) 100%)`,
      border: `1.2px solid rgba(255,255,255,0.48)`,
      boxShadow: `inset 0 -8px 16px ${tintHex}55, inset 0 2px 6px rgba(255,255,255,0.65), 0 10px 24px rgba(0,0,0,0.52), 0 0 18px ${tintHex}33`,
      pointerEvents: "none",
    }}
  >
    <div
      style={{
        position: "absolute",
        left: "20%",
        top: "14%",
        width: "30%",
        height: "18%",
        borderRadius: "50%",
        transform: "rotate(-28deg)",
        background: "radial-gradient(ellipse at 50% 50%, rgba(255,255,255,0.95) 0%, transparent 80%)",
      }}
    />
  </div>
);

/** Glossy 3D obsidian circular icon badge with directional crescent rim-light (V03 Frame 1-2). */
export const BadgeOrb3D: React.FC<{
  kind: "play" | "heart" | "chart";
  sizePx: number;
  x: number;
  y: number;
  scale?: number;
  rimAngleDeg?: number;
}> = ({ kind, sizePx, x, y, scale = 1, rimAngleDeg = 0 }) => {
  const accent = kind === "heart" ? "#FF4769" : kind === "chart" ? "#FBBF24" : "#34FFD2";
  const rimBg = `conic-gradient(from ${(rimAngleDeg - 65).toFixed(1)}deg at 50% 50%, transparent 0deg, ${accent} 52deg, #FFFFFF 82deg, ${accent} 118deg, transparent 190deg, transparent 360deg)`;
  return (
    <div
      style={{
        position: "absolute",
        left: x - sizePx / 2,
        top: y - sizePx / 2,
        width: sizePx,
        height: sizePx,
        borderRadius: "50%",
        isolation: "isolate",
        transform: `scale(${scale.toFixed(4)})`,
        pointerEvents: "none",
      }}
    >
      {/* Soft unclipped colored halo behind obsidian sphere */}
      <div
        style={{
          position: "absolute",
          inset: -18,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${accent}66 0%, ${accent}1E 50%, transparent 74%)`,
          filter: "blur(16px)",
          zIndex: -1,
        }}
      />
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          borderRadius: "50%",
          background: "radial-gradient(circle at 38% 30%, #0E1F24 0%, #050C0F 56%, #010406 100%)",
          boxShadow: `inset 0 -8px 18px rgba(0,0,0,0.85), inset 0 2px 6px rgba(255,255,255,0.22), 0 18px 36px rgba(0,0,0,0.78), 0 0 26px ${accent}44`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        {/* Directional curved crescent rim-light facing hero disc */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: "50%",
            padding: 3.2,
            background: rimBg,
            WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
            WebkitMaskComposite: "xor",
            maskComposite: "exclude",
            opacity: 0.96,
          }}
        />
        {/* Tight specular jewel glint (zero muddy grey top wash!) */}
        <div
          style={{
            position: "absolute",
            left: "20%",
            top: "12%",
            width: "30%",
            height: "14%",
            borderRadius: "50%",
            transform: "rotate(-26deg)",
            background: "radial-gradient(ellipse at 50% 50%, rgba(255,255,255,0.68) 0%, transparent 78%)",
          }}
        />
        <div style={{ position: "relative", zIndex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          {kind === "play" && (
            <svg width={sizePx * 0.44} height={sizePx * 0.44} viewBox="0 0 40 40" style={{ filter: "drop-shadow(0 0 12px rgba(255,255,255,0.78))" }}>
              <polygon points="12,7 34,20 12,33" fill="#FFFFFF" />
            </svg>
          )}
          {kind === "heart" && (
            <svg width={sizePx * 0.52} height={sizePx * 0.52} viewBox="0 0 24 24" style={{ filter: "drop-shadow(0 0 12px #FF4769)" }}>
              <path
                d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
                fill="#FF4769"
              />
            </svg>
          )}
          {kind === "chart" && (
            <svg width={sizePx * 0.54} height={sizePx * 0.54} viewBox="0 0 24 24" style={{ filter: "drop-shadow(0 0 10px #FBBF24)" }}>
              <rect x="3" y="13" width="4" height="8" rx="1.2" fill="#22D3EE" />
              <rect x="10" y="9" width="4" height="12" rx="1.2" fill="#FBBF24" />
              <rect x="17" y="4" width="4" height="17" rx="1.2" fill="#34D399" />
              <path d="M3 10 L11 6 L19 2" fill="none" stroke="#FFFFFF" strokeWidth="2.0" strokeLinecap="round" />
            </svg>
          )}
        </div>
      </div>
    </div>
  );
};

/**
 * Animated curved top-left white specular highlight + sweeping diagonal wet glass sheen streak.
 * Sits cleanly inside any rounded/pill/card glass surface (`overflow: hidden`).
 */
export const LiquidSpecularSheen: React.FC<{
  tSec: number;
  speed?: number;
  intensity?: number;
  lightMode?: boolean;
}> = ({ tSec, speed = 0.36, intensity = 0.22, lightMode = false }) => {
  const sweep = -60 + ((tSec * speed) % 1) * 220;
  return (
    <div style={{ position: "absolute", inset: 0, borderRadius: "inherit", overflow: "hidden", pointerEvents: "none", zIndex: 2 }}>
      {/* Crisp top-left curved white specular rim glint */}
      <div
        style={{
          position: "absolute",
          left: "6%",
          top: 1,
          width: "58%",
          height: "36%",
          borderRadius: "50%",
          background: lightMode
            ? "linear-gradient(180deg, rgba(255,255,255,0.96) 0%, rgba(255,255,255,0.0) 100%)"
            : "linear-gradient(180deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.0) 100%)",
          opacity: lightMode ? 0.92 : 0.85,
        }}
      />
      {/* Moving diagonal wet reflection streak */}
      <div
        style={{
          position: "absolute",
          top: "-25%",
          bottom: "-25%",
          left: `${sweep.toFixed(1)}%`,
          width: "34%",
          transform: "rotate(22deg)",
          background: lightMode
            ? `linear-gradient(90deg, transparent 0%, rgba(255,255,255,${(intensity * 2.2).toFixed(2)}) 50%, transparent 100%)`
            : `linear-gradient(90deg, transparent 0%, rgba(255,255,255,${intensity.toFixed(2)}) 50%, transparent 100%)`,
        }}
      />
    </div>
  );
};

/**
 * 100% HOLLOW 3D white-hot core neon glass orbital ring (SVG strokes — ZERO interior fill!).
 * Fixes the v3 bug where `NeonConicBorder`'s unmasked `outerHalo` painted a solid blue oval inside s02.
 */
export const HollowNeonOrbitSVG: React.FC<{
  widthPx: number;
  heightPx: number;
  angleDeg: number;
  strokePx?: number;
  idSuffix: string;
  colors?: [string, string, string];
}> = ({ widthPx, heightPx, angleDeg, strokePx = 14, idSuffix, colors = ["#18FF85", "#43F5FF", "#8F5CFF"] }) => {
  const rx = widthPx * 0.44;
  const ry = heightPx * 0.42;
  const cx = widthPx / 2;
  const cy = heightPx / 2;
  const x1 = cx + Math.cos((angleDeg * Math.PI) / 180) * rx;
  const y1 = cy + Math.sin((angleDeg * Math.PI) / 180) * ry;
  const x2 = cx - Math.cos((angleDeg * Math.PI) / 180) * rx;
  const y2 = cy - Math.sin((angleDeg * Math.PI) / 180) * ry;
  const perim = 2 * Math.PI * Math.sqrt((rx * rx + ry * ry) * 0.5);
  return (
    <svg width={widthPx} height={heightPx} viewBox={`0 0 ${widthPx} ${heightPx}`} style={{ overflow: "visible", pointerEvents: "none" }}>
      <defs>
        <linearGradient id={`hno-${idSuffix}`} x1={x1} y1={y1} x2={x2} y2={y2} gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={colors[0]} />
          <stop offset="50%" stopColor={colors[1]} />
          <stop offset="100%" stopColor={colors[2]} />
        </linearGradient>
      </defs>
      {/* Layer 1: Wide ambient colored tube bloom (strictly hollow stroke!) */}
      <ellipse
        cx={cx}
        cy={cy}
        rx={rx}
        ry={ry}
        fill="none"
        stroke={`url(#hno-${idSuffix})`}
        strokeWidth={strokePx * 2.8}
        opacity={0.42}
        style={{ filter: "blur(20px)" }}
      />
      {/* Layer 2: Crisp neon glass body */}
      <ellipse
        cx={cx}
        cy={cy}
        rx={rx}
        ry={ry}
        fill="none"
        stroke={`url(#hno-${idSuffix})`}
        strokeWidth={strokePx}
        opacity={0.96}
        style={{ filter: "blur(2.5px)" }}
      />
      {/* Layer 3: Razor white-hot inner plasma core */}
      <ellipse
        cx={cx}
        cy={cy}
        rx={rx}
        ry={ry}
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={Math.max(2.2, strokePx * 0.24)}
        opacity={0.92}
      />
      {/* Layer 4: Racing bright specular glint bead along tube curvature */}
      <ellipse
        cx={cx}
        cy={cy}
        rx={rx}
        ry={ry}
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={Math.max(3.6, strokePx * 0.42)}
        strokeLinecap="round"
        strokeDasharray={`${(perim * 0.14).toFixed(1)} ${(perim * 0.86).toFixed(1)}`}
        strokeDashoffset={(-angleDeg * perim / 360).toFixed(1)}
        style={{ filter: "drop-shadow(0 0 10px #FFFFFF)" }}
      />
    </svg>
  );
};

/**
 * Unclipped 4-layer neon-bloom conic glass border (v4 SAFE):
 * `innerBleed` adds soft edge-hugging color spill INSIDE `overflow: hidden` parent walls;
 * `outerHalo` sits at `zIndex: -1` — ALWAYS place inside a container with `isolation: "isolate"`
 * and an opaque/deep-cavity background so halo NEVER washes muddy tint across card interiors!
 */
export const NeonConicBorder: React.FC<{
  angleDeg: number;
  borderPx?: number;
  colors?: [string, string, string];
  glowPx?: number;
  outerHalo?: boolean;
  innerBleed?: boolean;
}> = ({ angleDeg, borderPx = 4, colors = ["#18FF85", "#43F5FF", "#A855F7"], glowPx = 32, outerHalo = true, innerBleed = false }) => {
  const bg = `conic-gradient(from ${angleDeg.toFixed(1)}deg at 50% 50%, ${colors[0]} 0deg, ${colors[1]} 110deg, ${colors[2]} 230deg, #EC4899 300deg, ${colors[0]} 360deg)`;
  const maskStyle: React.CSSProperties = {
    position: "absolute",
    inset: 0,
    borderRadius: "inherit",
    padding: borderPx,
    pointerEvents: "none",
    WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
    WebkitMaskComposite: "xor",
    maskComposite: "exclude",
  };
  return (
    <>
      {outerHalo && (
        <div
          style={{
            position: "absolute",
            inset: -(borderPx + Math.round(glowPx * 0.44)),
            borderRadius: "inherit",
            background: bg,
            filter: `blur(${glowPx}px)`,
            opacity: 0.56,
            pointerEvents: "none",
            zIndex: -1,
          }}
        />
      )}
      {innerBleed && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: "inherit",
            padding: Math.max(8, borderPx * 3.5),
            background: bg,
            filter: "blur(10px)",
            opacity: 0.42,
            pointerEvents: "none",
            WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
            WebkitMaskComposite: "xor",
            maskComposite: "exclude",
          }}
        />
      )}
      <div
        style={{
          position: "absolute",
          inset: -Math.max(4, borderPx),
          borderRadius: "inherit",
          padding: borderPx * 2 + 4,
          background: bg,
          filter: "blur(9px)",
          opacity: 0.88,
          pointerEvents: "none",
          WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
          WebkitMaskComposite: "xor",
          maskComposite: "exclude",
        }}
      />
      <div style={{ ...maskStyle, background: bg, opacity: 1 }} />
      <div
        style={{
          ...maskStyle,
          padding: Math.max(1.5, borderPx * 0.42),
          background: "linear-gradient(135deg, rgba(255,255,255,0.96) 0%, transparent 45%, rgba(255,255,255,0.45) 100%)",
          opacity: 0.90,
        }}
      />
    </>
  );
};

// =====================================================================
// V03/V01 Verified Silky Ocean-Teal Backdrop & Rounded Hollow 3D Stars
// (Zero FBM fungus veins! Zero pow(0.56) diagonal seam artifacts!)
// =====================================================================

export const SilkyV03Backdrop: React.FC<{
  tSec: number;
  glowXPct?: number;
  glowYPct?: number;
  glowColor?: string;
  glowOpacity?: number;
  secondaryGlowXPct?: number;
  secondaryGlowYPct?: number;
  secondaryGlowColor?: string;
  secondaryGlowOpacity?: number;
  curtainRays?: boolean;
  dustCount?: number;
}> = ({
  tSec,
  glowXPct = 64,
  glowYPct = 46,
  glowColor = "#13B88D",
  glowOpacity = 0.56,
  secondaryGlowXPct = 22,
  secondaryGlowYPct = 66,
  secondaryGlowColor = "#0C5553",
  secondaryGlowOpacity = 0.34,
  curtainRays = false,
  dustCount = 34,
}) => {
  const gx = glowXPct + Math.sin(tSec * 0.52) * 3.5;
  const gy = glowYPct + Math.cos(tSec * 0.44) * 2.8;
  const sx = secondaryGlowXPct + Math.cos(tSec * 0.38) * 3.0;
  const sy = secondaryGlowYPct + Math.sin(tSec * 0.48) * 2.5;
  const dust = Array.from({ length: dustCount }, (_, i) => ({
    x: seededFloat(i * 29 + 5) * 100,
    y: (((seededFloat(i * 47 + 13) * 110 - tSec * (1.8 + seededFloat(i * 11) * 2.8)) % 110) + 110) % 110 - 5,
    s: 1.4 + seededFloat(i * 61) * 2.4,
    op: 0.14 + seededFloat(i * 73) * 0.36,
    warm: i % 5 === 0,
  }));
  const rays = [-38, -24, -12, -2, 8, 19, 31];

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#021214" }}>
      <AbsoluteFill
        style={{
          background: "linear-gradient(180deg, #021214 0%, #03191C 38%, #042224 68%, #021214 100%)",
        }}
      />
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 76% 48% at ${gx.toFixed(1)}% ${gy.toFixed(1)}%, ${glowColor} 0%, rgba(9,63,62,0.52) 44%, transparent 78%)`,
          opacity: glowOpacity,
        }}
      />
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 68% 44% at ${sx.toFixed(1)}% ${sy.toFixed(1)}%, ${secondaryGlowColor} 0%, transparent 74%)`,
          opacity: secondaryGlowOpacity,
        }}
      />
      {curtainRays && (
        <AbsoluteFill style={{ pointerEvents: "none", overflow: "hidden" }}>
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: -90,
              width: 820,
              height: 360,
              transform: "translateX(-50%)",
              background: "radial-gradient(ellipse at 50% 0%, rgba(34,240,185,0.44) 0%, rgba(16,160,130,0.14) 50%, transparent 78%)",
              filter: "blur(30px)",
            }}
          />
          {rays.map((deg, idx) => {
            const sway = Math.sin(tSec * (0.42 + idx * 0.06) + idx) * 2.5;
            const w = 96 + (idx % 3) * 42;
            const op = (0.14 + (idx % 2) * 0.08) * (0.88 + Math.sin(tSec * 1.1 + idx) * 0.12);
            return (
              <div
                key={deg}
                style={{
                  position: "absolute",
                  left: "50%",
                  top: -70,
                  width: w,
                  height: "66%",
                  transformOrigin: "50% 0%",
                  transform: `translateX(-50%) rotate(${(deg + sway).toFixed(2)}deg)`,
                  background: "linear-gradient(180deg, rgba(64,255,212,0.82) 0%, rgba(18,184,154,0.28) 42%, transparent 94%)",
                  opacity: op,
                  filter: "blur(24px)",
                }}
              />
            );
          })}
        </AbsoluteFill>
      )}
      <AbsoluteFill style={{ pointerEvents: "none" }}>
        {dust.map((m, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              left: `${m.x.toFixed(1)}%`,
              top: `${m.y.toFixed(1)}%`,
              width: m.s,
              height: m.s,
              borderRadius: "50%",
              backgroundColor: m.warm ? "#E6FFFA" : "#6FFFE2",
              opacity: m.op,
              boxShadow: m.s > 2.8 ? "0 0 6px rgba(111,255,226,0.5)" : undefined,
            }}
          />
        ))}
      </AbsoluteFill>
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          background: "radial-gradient(ellipse 92% 76% at 50% 50%, transparent 48%, rgba(1,8,10,0.68) 100%)",
        }}
      />
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          opacity: 0.004,
          backgroundImage:
            "repeating-radial-gradient(circle at 0 0, rgba(255,255,255,0.5) 0, rgba(0,0,0,0.5) 1px, transparent 2px)",
          backgroundSize: "6px 6px",
        }}
      />
    </AbsoluteFill>
  );
};

export const LiquidCrystalStar3D: React.FC<{
  idSuffix: string;
  sizePx: number;
  xPct: number;
  yPct: number;
  rotateDeg?: number;
  blurPx?: number;
  opacity?: number;
  tintHex?: string;
}> = ({
  idSuffix,
  sizePx,
  xPct,
  yPct,
  rotateDeg = -10,
  blurPx = 0,
  opacity = 0.94,
  tintHex = "#5FFFE0",
}) => {
  const starPath = [
    "M 50 7",
    "C 56 7, 57 32, 62 38",
    "C 68 43, 93 44, 93 50",
    "C 93 56, 68 57, 62 62",
    "C 57 68, 56 93, 50 93",
    "C 44 93, 43 68, 38 62",
    "C 32 57, 7 56, 7 50",
    "C 7 44, 32 43, 38 38",
    "C 43 32, 44 7, 50 7 Z",
  ].join(" ");
  const padSvg = blurPx > 0 ? Math.ceil(blurPx * 2.4) : 10;

  return (
    <div
      style={{
        position: "absolute",
        left: `${xPct.toFixed(2)}%`,
        top: `${yPct.toFixed(2)}%`,
        width: sizePx,
        height: sizePx,
        opacity,
        transform: `translate(-50%, -50%) rotate(${rotateDeg.toFixed(2)}deg)`,
        pointerEvents: "none",
        filter: blurPx > 0 ? `blur(${blurPx}px)` : `drop-shadow(0 16px 28px rgba(0,0,0,0.55)) drop-shadow(0 0 18px ${tintHex}44)`,
      }}
    >
      <svg
        width={sizePx}
        height={sizePx}
        viewBox={`${-padSvg * 0.2} ${-padSvg * 0.2} ${100 + padSvg * 0.4} ${100 + padSvg * 0.4}`}
        style={{ overflow: "visible" }}
      >
        <defs>
          <linearGradient id={`lcs-body-${idSuffix}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#E6FFF9" stopOpacity="0.95" />
            <stop offset="28%" stopColor={tintHex} stopOpacity="0.78" />
            <stop offset="68%" stopColor="#08594B" stopOpacity="0.62" />
            <stop offset="100%" stopColor="#2CDDB8" stopOpacity="0.88" />
          </linearGradient>
          <radialGradient id={`lcs-fill-${idSuffix}`} cx="38%" cy="32%" r="64%">
            <stop offset="0%" stopColor={tintHex} stopOpacity="0.16" />
            <stop offset="55%" stopColor="#042624" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#021414" stopOpacity="0.18" />
          </radialGradient>
        </defs>
        <path d={starPath} fill={`url(#lcs-fill-${idSuffix})`} />
        <path
          d={starPath}
          fill="none"
          stroke={`url(#lcs-body-${idSuffix})`}
          strokeWidth={7.8}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <path
          d={starPath}
          fill="none"
          stroke="rgba(3,32,30,0.68)"
          strokeWidth={4.0}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <path d="M 45 10 C 48 6, 54 7, 56 22" fill="none" stroke="#FFFFFF" strokeWidth={2.8} strokeLinecap="round" opacity={0.95} />
        <path d="M 11 47 C 8 50, 12 55, 25 56" fill="none" stroke="#D7FFF5" strokeWidth={2.3} strokeLinecap="round" opacity={0.78} />
        <path d="M 65 40 C 74 44, 86 45, 90 48" fill="none" stroke={tintHex} strokeWidth={2.0} strokeLinecap="round" opacity={0.82} />
        <path d="M 55 88 C 52 93, 47 92, 44 79" fill="none" stroke="#A7FFEC" strokeWidth={2.0} strokeLinecap="round" opacity={0.68} />
      </svg>
    </div>
  );
};

/**
 * Thick plush 3D glowing translucent glass torus ring (`V01` Shot 1/2/5 hero ring).
 * Strictly hollow inside (ZERO interior oval fill!) with outer ambient bloom, thick
 * translucent colored tube wall, dark inner refraction belly, and razor white specular arcs.
 */
export const PlushGlassTorusRing: React.FC<{
  sizePx: number;
  angleDeg: number;
  idSuffix: string;
  thicknessPx?: number;
  colors?: [string, string, string];
  opacity?: number;
}> = ({
  sizePx,
  angleDeg,
  idSuffix,
  thicknessPx = 42,
  colors = ["#0B8C70", "#38FFD6", "#0EA5E9"],
  opacity = 0.94,
}) => {
  const r = sizePx * 0.40;
  const cx = sizePx / 2;
  const cy = sizePx / 2;
  const rad = (angleDeg * Math.PI) / 180;
  const x1 = cx + Math.cos(rad) * r;
  const y1 = cy + Math.sin(rad) * r;
  const x2 = cx - Math.cos(rad) * r;
  const y2 = cy - Math.sin(rad) * r;
  const circ = 2 * Math.PI * r;
  return (
    <svg width={sizePx} height={sizePx} viewBox={`0 0 ${sizePx} ${sizePx}`} style={{ overflow: "visible", pointerEvents: "none", opacity }}>
      <defs>
        <linearGradient id={`pgt-${idSuffix}`} x1={x1} y1={y1} x2={x2} y2={y2} gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={colors[0]} />
          <stop offset="48%" stopColor={colors[1]} />
          <stop offset="100%" stopColor={colors[2]} />
        </linearGradient>
      </defs>
      {/* Layer 1: Wide plush ambient halo */}
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={`url(#pgt-${idSuffix})`} strokeWidth={thicknessPx * 2.1} opacity={0.34} style={{ filter: "blur(28px)" }} />
      {/* Layer 2: Thick molded glass torus wall */}
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={`url(#pgt-${idSuffix})`} strokeWidth={thicknessPx} opacity={0.78} style={{ filter: "blur(5px)" }} />
      {/* Layer 3: Subtle dark internal glass valley giving real donut depth */}
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(2,22,20,0.46)" strokeWidth={thicknessPx * 0.56} style={{ filter: "blur(3px)" }} />
      {/* Layer 4: Outer & inner crisp specular rim lines */}
      <circle cx={cx} cy={cy} r={r + thicknessPx * 0.44} fill="none" stroke="#E0FFF8" strokeWidth={2.4} opacity={0.62} />
      <circle cx={cx} cy={cy} r={r - thicknessPx * 0.44} fill="none" stroke={colors[1]} strokeWidth={2.0} opacity={0.48} />
      {/* Layer 5: Rotating razor white-hot curved specular glint arcs */}
      <circle
        cx={cx}
        cy={cy}
        r={r + thicknessPx * 0.16}
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={Math.max(4.5, thicknessPx * 0.18)}
        strokeLinecap="round"
        strokeDasharray={`${(circ * 0.18).toFixed(1)} ${(circ * 0.32).toFixed(1)} ${(circ * 0.11).toFixed(1)} ${(circ * 0.39).toFixed(1)}`}
        strokeDashoffset={(-angleDeg * circ / 360).toFixed(1)}
        style={{ filter: "blur(1.2px) drop-shadow(0 0 12px #FFFFFF)" }}
        opacity={0.92}
      />
    </svg>
  );
};
