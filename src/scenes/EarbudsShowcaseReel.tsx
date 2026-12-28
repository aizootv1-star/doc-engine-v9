import React from "react";
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CleanGlassText,
  GLASS_EASE,
  HollowNeonOrbitSVG,
  LiquidCrystalStar3D,
  LiquidSpecularSheen,
  SilkyV03Backdrop,
} from "../core/LiquidGlassKit";
import { evaluateSpringAtTime } from "../core/liquidWaveTransition";
import type { SceneModuleProps } from "./sceneTypes";

function resolveMediaRoot(visualData?: { mediaDir?: string; photoPath?: string; cutoutPath?: string }): string {
  if (visualData?.mediaDir) return visualData.mediaDir.replace(/\/+$/, "");
  const sample = visualData?.photoPath || visualData?.cutoutPath || "";
  if (sample.includes("/")) return sample.replace(/\/[^/]+$/, "");
  return "";
}

// Exact pixel-verified OLED pill window boxes [x, y, w, h] measured from generated cutouts.
const OLED_BOXES = {
  p1: [0.334, 0.5595, 0.119, 0.1421] as const,
  p4: [0.422, 0.5134, 0.1548, 0.16] as const,
  p5_lav: [0.3095, 0.6183, 0.0569, 0.0655] as const,
  p5_mint: [0.6323, 0.6183, 0.0569, 0.0655] as const,
};

/** Crisp glowing monochrome OLED readout positioned EXACTLY inside the blank jet-black pill screen. */
const OledDisplayOverlay: React.FC<{
  box: readonly [number, number, number, number];
  pct: number;
  charging?: boolean;
  tintHex?: string;
  compact?: boolean;
}> = ({ box, pct, charging = false, tintHex = "#E6FFFA", compact = false }) => {
  const [bx, by, bw, bh] = box;
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  return (
    <div
      style={{
        position: "absolute",
        left: `${(bx * 100).toFixed(2)}%`,
        top: `${(by * 100).toFixed(2)}%`,
        width: `${(bw * 100).toFixed(2)}%`,
        height: `${(bh * 100).toFixed(2)}%`,
        borderRadius: 999,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: compact ? 3 : 8,
        pointerEvents: "none",
        boxSizing: "border-box",
        padding: compact ? "6% 10%" : "10% 10%",
      }}
    >
      <div
        style={{
          fontFamily: "V9Mono, JetBrains Mono, monospace",
          fontWeight: 700,
          fontVariantNumeric: "tabular-nums",
          fontSize: compact ? 22 : 42,
          lineHeight: 1,
          letterSpacing: "-0.04em",
          whiteSpace: "nowrap",
          flexShrink: 0,
          color: charging && clamped >= 99 ? "#5EFFCC" : tintHex,
          textShadow: charging && clamped >= 99 ? "0 0 14px #34FFD2, 0 0 28px #10B981" : `0 0 10px ${tintHex}CC`,
        }}
      >
        {clamped}
      </div>
      {/* Twin L / R earbud mini charge bars */}
      <div style={{ display: "flex", gap: compact ? 4 : 10, alignItems: "flex-end", flexShrink: 0 }}>
        {["L", "R"].map((side) => (
          <div key={side} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: compact ? 2 : 4 }}>
            <div
              style={{
                width: compact ? 8 : 16,
                height: compact ? 14 : 26,
                borderRadius: compact ? 2 : 4,
                border: `${compact ? 1.2 : 1.8}px solid ${tintHex}CC`,
                padding: compact ? 1.5 : 2.5,
                display: "flex",
                flexDirection: "column",
                justifyContent: "flex-end",
              }}
            >
              <div
                style={{
                  width: "100%",
                  height: `${Math.max(25, Math.min(100, clamped))}%`,
                  borderRadius: 1.5,
                  backgroundColor: charging && clamped >= 99 ? "#34FFD2" : tintHex,
                  boxShadow: charging ? "0 0 6px #34FFD2" : undefined,
                }}
              />
            </div>
            {!compact && (
              <div style={{ fontFamily: "V9Inter, sans-serif", fontSize: 12, fontWeight: 700, color: `${tintHex}B0`, lineHeight: 1 }}>
                {side}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

/** Flowing 3D emerald/violet glowing sound-wave ribbons for Shot 3 (`Deep bass. Clear voice.`). */
const NeonSoundWaveRibbons: React.FC<{ tSec: number; w: number; h: number }> = ({ tSec, w, h }) => {
  const waves = [
    { yBase: h * 0.34, amp: 52, freq: 2.2, speed: 2.2, colA: "#10B981", colB: "#34FFD2", sw: 14, op: 0.78 },
    { yBase: h * 0.42, amp: 68, freq: 1.7, speed: 1.7, colA: "#7C3AED", colB: "#C084FC", sw: 16, op: 0.72 },
    { yBase: h * 0.50, amp: 44, freq: 2.7, speed: 2.8, colA: "#06B6D4", colB: "#64FFE6", sw: 10, op: 0.85 },
    { yBase: h * 0.58, amp: 62, freq: 1.9, speed: 1.9, colA: "#A855F7", colB: "#34FFD2", sw: 12, op: 0.68 },
  ];
  const makePath = (yBase: number, amp: number, freq: number, speed: number, phase: number) => {
    const pts: string[] = [];
    for (let i = 0; i <= 18; i++) {
      const fx = i / 18;
      const x = -80 + fx * (w + 160);
      const y = yBase + Math.sin(fx * Math.PI * freq + tSec * speed + phase) * amp;
      pts.push(`${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    return pts.join(" ");
  };
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      <defs>
        {waves.map((wv, idx) => (
          <linearGradient key={idx} id={`sw-grad-${idx}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={wv.colA} stopOpacity="0" />
            <stop offset="22%" stopColor={wv.colA} stopOpacity="1" />
            <stop offset="72%" stopColor={wv.colB} stopOpacity="1" />
            <stop offset="100%" stopColor={wv.colB} stopOpacity="0" />
          </linearGradient>
        ))}
      </defs>
      {waves.map((wv, idx) => {
        const d = makePath(wv.yBase, wv.amp, wv.freq, wv.speed, idx * 1.4);
        return (
          <g key={idx} opacity={wv.op}>
            <path d={d} fill="none" stroke={`url(#sw-grad-${idx})`} strokeWidth={wv.sw * 2.6} style={{ filter: "blur(20px)" }} opacity={0.55} />
            <path d={d} fill="none" stroke={`url(#sw-grad-${idx})`} strokeWidth={wv.sw} style={{ filter: "blur(4px)" }} />
            <path d={d} fill="none" stroke="#FFFFFF" strokeWidth={Math.max(2, wv.sw * 0.22)} opacity={0.82} />
          </g>
        );
      })}
    </svg>
  );
};

/**
 * 5-Shot Photoreal Hybrid TWS Earbuds Commercial (`VID_20261227_003145_923.mp4` V01 clone).
 * Combines 5 brand-free Nano Banana RGBA studio cutouts + exact pixel-mapped live OLED displays
 * + silky `V03`-matched ocean-teal backdrop (ZERO fungus veins!) + rounded-tip 3D hollow glass stars
 * + pure-code hollow neon torus rings, sound-wave ribbons, charging ribbon & liquid battery bar.
 */
export const EarbudsShowcaseReel: React.FC<SceneModuleProps> = ({ beat }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / Math.max(1, fps);
  const dur = Math.max(1, beat.durationSec);
  const prog = Math.min(1, t / dur);
  const preset = beat.visualData?.gsapPreset || "glass_v01_earbuds_open_case";
  const mediaRoot = resolveMediaRoot(beat.visualData);

  // SHOT 1: Open Lavender Case + Smoked Lid + Emerald Torus + OLED 76 + "Sound jo sabko rok de"
  if (preset === "glass_v01_earbuds_open_case") {
    const enter = evaluateSpringAtTime(0, 1, { omega: 11, zeta: 0.72 }, t);
    const scale = 0.90 + enter * 0.10 + prog * 0.05;
    const floatY = Math.sin(t * 1.65) * 14;
    const rotDeg = Math.sin(t * 0.95) * 1.8;
    const txtOp = interpolate(t, [0.18, 0.55], [0, 1], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });

    return (
      <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#021214" }}>
        <SilkyV03Backdrop
          tSec={t}
          glowXPct={54}
          glowYPct={48}
          glowColor="#13B88D"
          glowOpacity={0.58}
          secondaryGlowXPct={24}
          secondaryGlowYPct={28}
          secondaryGlowColor="#5B21B6"
          secondaryGlowOpacity={0.22}
        />
        {/* Rotating emerald hollow glass torus halo framing the open case */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "44%",
            transform: `translate(-50%, -50%) scale(${(0.92 + enter * 0.08).toFixed(4)}) rotate(${(t * 10).toFixed(1)}deg)`,
          }}
        >
          <HollowNeonOrbitSVG widthPx={900} heightPx={900} angleDeg={t * 68} strokePx={12} idSuffix="eb1-ring" colors={["#13B88D", "#64FFE6", "#0EA5E9"]} />
        </div>
        {/* Exact V03/V01 rounded-tip hollow 3D glass stars */}
        <LiquidCrystalStar3D idSuffix="eb1-tl" sizePx={152} xPct={16} yPct={19 + Math.sin(t * 1.2) * 1.8} rotateDeg={-14 + t * 12} tintHex="#64FFE6" />
        <LiquidCrystalStar3D idSuffix="eb1-br" sizePx={330} xPct={86} yPct={85 - Math.cos(t * 0.9) * 1.6} rotateDeg={16 - t * 6} blurPx={9} opacity={0.86} tintHex="#34D399" />
        {/* Ground violet/mint soft bounce shadow under case */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "74%",
            width: 560,
            height: 110,
            transform: "translateX(-50%)",
            background: "radial-gradient(ellipse, rgba(139,92,246,0.34) 0%, rgba(16,185,129,0.22) 52%, transparent 78%)",
            filter: "blur(32px)",
          }}
        />
        {/* Product cutout + EXACT pixel-locked OLED overlay inside same transform group! */}
        <AbsoluteFill
          style={{
            transform: `translate3d(0, ${(floatY - 22).toFixed(1)}px, 0) scale(${scale.toFixed(4)}) rotate(${rotDeg.toFixed(2)}deg)`,
            transformOrigin: "50% 52%",
          }}
        >
          <Img src={staticFile(`${mediaRoot}/plate_01.png`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          <OledDisplayOverlay box={OLED_BOXES.p1} pct={76} tintHex="#ECFEFF" />
        </AbsoluteFill>
        {/* Crisp V01 bottom headline */}
        <div
          style={{
            position: "absolute",
            left: 56,
            right: 56,
            bottom: "11.5%",
            opacity: txtOp,
            transform: `translate3d(0, ${((1 - txtOp) * 28).toFixed(1)}px, 0)`,
            textAlign: "center",
          }}
        >
          <CleanGlassText sizePx={78} weight={800} lineHeight={1.08} style={{ textShadow: "0 10px 36px rgba(0,0,0,0.82)" }}>
            Sound jo sabko
          </CleanGlassText>
          <CleanGlassText sizePx={82} weight={800} color="#4FFFD4" lineHeight={1.08} style={{ textShadow: "0 0 34px rgba(52,255,210,0.48), 0 10px 34px rgba(0,0,0,0.85)" }}>
            rok de
          </CleanGlassText>
        </div>
      </AbsoluteFill>
    );
  }

  // SHOT 2: Dual Floating Earbuds + Curtain Rays (ONLY on Shot 2!) + Twin Emerald Torus + "Ergonomic Design"
  if (preset === "glass_v01_earbuds_dual_float") {
    const enter = evaluateSpringAtTime(0, 1, { omega: 12, zeta: 0.68 }, t);
    const lFloatY = Math.sin(t * 1.9) * 22;
    const rFloatY = Math.cos(t * 1.7 + 0.6) * 22;
    const lRot = -3.5 + Math.sin(t * 1.3) * 4.2;
    const rRot = 3.5 + Math.cos(t * 1.2) * 4.2;
    const txtOp = interpolate(t, [0.16, 0.50], [0, 1], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });

    return (
      <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#021214" }}>
        <SilkyV03Backdrop
          tSec={t}
          curtainRays
          glowXPct={50}
          glowYPct={38}
          glowColor="#13B88D"
          glowOpacity={0.62}
          secondaryGlowXPct={50}
          secondaryGlowYPct={72}
          secondaryGlowColor="#0E4A48"
          secondaryGlowOpacity={0.32}
        />
        {/* Twin counter-rotating hollow emerald glass torus rings */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "44%",
            transform: `translate(-50%, -50%) scale(${(0.92 + prog * 0.08).toFixed(4)})`,
            perspective: 1100,
          }}
        >
          <div style={{ transform: `rotateX(${(26 + Math.sin(t * 0.9) * 6).toFixed(1)}deg) rotateZ(${(t * 14).toFixed(1)}deg)` }}>
            <HollowNeonOrbitSVG widthPx={920} heightPx={920} angleDeg={t * 78} strokePx={16} idSuffix="eb2-outer" colors={["#10B981", "#64FFE6", "#0D9488"]} />
          </div>
          <div style={{ position: "absolute", left: "50%", top: "50%", transform: `translate(-50%, -50%) rotateX(${(22 - Math.cos(t * 0.8) * 5).toFixed(1)}deg) rotateZ(${(-t * 18).toFixed(1)}deg)` }}>
            <HollowNeonOrbitSVG widthPx={640} heightPx={640} angleDeg={-t * 90 + 80} strokePx={10} idSuffix="eb2-inner" colors={["#34FFD2", "#A855F7", "#22D3EE"]} />
          </div>
        </div>
        <LiquidCrystalStar3D idSuffix="eb2-tr" sizePx={136} xPct={86} yPct={16 + Math.cos(t * 1.3) * 1.5} rotateDeg={t * 12} tintHex="#64FFE6" />
        <LiquidCrystalStar3D idSuffix="eb2-bl" sizePx={280} xPct={12} yPct={82} rotateDeg={-18 + t * 6} blurPx={8} opacity={0.78} tintHex="#34D399" />
        {/* Independent counter-floating Left & Right earbuds */}
        <AbsoluteFill
          style={{
            transform: `translate3d(${((1 - enter) * -60).toFixed(1)}px, ${(lFloatY - 40).toFixed(1)}px, 0) scale(${(0.95 + prog * 0.08).toFixed(4)}) rotate(${lRot.toFixed(2)}deg)`,
            transformOrigin: "34% 48%",
          }}
        >
          <Img src={staticFile(`${mediaRoot}/plate_02_left.png`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </AbsoluteFill>
        <AbsoluteFill
          style={{
            transform: `translate3d(${((1 - enter) * 60).toFixed(1)}px, ${(rFloatY - 40).toFixed(1)}px, 0) scale(${(0.95 + prog * 0.08).toFixed(4)}) rotate(${rRot.toFixed(2)}deg)`,
            transformOrigin: "66% 48%",
          }}
        >
          <Img src={staticFile(`${mediaRoot}/plate_02_right.png`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </AbsoluteFill>
        <div
          style={{
            position: "absolute",
            left: 56,
            right: 56,
            bottom: "11.5%",
            opacity: txtOp,
            transform: `translate3d(0, ${((1 - txtOp) * 26).toFixed(1)}px, 0)`,
            textAlign: "center",
          }}
        >
          <CleanGlassText sizePx={76} weight={800} lineHeight={1.08} style={{ textShadow: "0 10px 36px rgba(0,0,0,0.85)" }}>
            Ergonomic Design
          </CleanGlassText>
          <CleanGlassText sizePx={50} weight={600} color="#64FFE6" lineHeight={1.2} style={{ marginTop: 10, textShadow: "0 0 26px rgba(100,255,230,0.45), 0 8px 28px rgba(0,0,0,0.85)" }}>
            Dual-Tone Metallic
          </CleanGlassText>
        </div>
      </AbsoluteFill>
    );
  }

  // SHOT 3: Extreme Macro Hero Earbud + Flowing Neon Sound-Wave Ribbons + "Deep bass. Clear voice."
  if (preset === "glass_v01_earbuds_macro_bass") {
    // Subtle 139.7 BPM (~2.33 Hz) bass pulse breath on macro earbud!
    const bassBeat = Math.pow(Math.max(0, Math.sin(t * 2.33 * Math.PI)), 8);
    const scale = 1.0 + prog * 0.13 + bassBeat * 0.022;
    const driftX = Math.sin(t * 0.8) * 16;
    const driftY = Math.cos(t * 1.1) * 12;
    const txtOp = interpolate(t, [0.16, 0.50], [0, 1], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });

    return (
      <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#021214" }}>
        <SilkyV03Backdrop
          tSec={t}
          glowXPct={68}
          glowYPct={48}
          glowColor="#10B981"
          glowOpacity={0.44}
          secondaryGlowXPct={26}
          secondaryGlowYPct={44}
          secondaryGlowColor="#7C3AED"
          secondaryGlowOpacity={0.48}
          dustCount={28}
        />
        <NeonSoundWaveRibbons tSec={t} w={width} h={height} />
        <LiquidCrystalStar3D idSuffix="eb3-tl" sizePx={124} xPct={14} yPct={16 + Math.sin(t * 1.4) * 1.4} rotateDeg={-18 + t * 14} tintHex="#C4B5FD" />
        {/* Bass-reactive halo behind macro earbud */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "46%",
            width: 720,
            height: 720,
            borderRadius: "50%",
            transform: `translate(-50%, -50%) scale(${(0.95 + bassBeat * 0.14).toFixed(4)})`,
            background: "radial-gradient(circle, rgba(168,85,247,0.34) 0%, rgba(52,255,210,0.22) 48%, transparent 72%)",
            filter: "blur(38px)",
          }}
        />
        <AbsoluteFill
          style={{
            transform: `translate3d(${driftX.toFixed(1)}px, ${(driftY - 24).toFixed(1)}px, 0) scale(${scale.toFixed(4)}) rotate(${(-2 + prog * 4.5).toFixed(2)}deg)`,
            transformOrigin: "50% 48%",
          }}
        >
          <Img src={staticFile(`${mediaRoot}/plate_03.png`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </AbsoluteFill>
        <div
          style={{
            position: "absolute",
            left: 56,
            right: 56,
            bottom: "11.5%",
            opacity: txtOp,
            transform: `translate3d(0, ${((1 - txtOp) * 24).toFixed(1)}px, 0)`,
            textAlign: "center",
          }}
        >
          <CleanGlassText sizePx={82} weight={800} lineHeight={1.06} style={{ textShadow: "0 10px 38px rgba(0,0,0,0.9)" }}>
            Deep bass.
          </CleanGlassText>
          <CleanGlassText sizePx={78} weight={700} color="#4FFFD4" lineHeight={1.08} style={{ textShadow: "0 0 34px rgba(52,255,210,0.52), 0 10px 34px rgba(0,0,0,0.9)" }}>
            Clear voice.
          </CleanGlassText>
        </div>
      </AbsoluteFill>
    );
  }

  // SHOT 4: Straight-on Charging Case + Swirling Neon Ribbon + OLED 76->98->100 + Liquid Battery Bar
  if (preset === "glass_v01_earbuds_charge_case") {
    const drop = evaluateSpringAtTime(0, 1, { omega: 13, zeta: 0.66 }, t);
    const chargePct = interpolate(t, [0.35, dur - 0.85], [76, 100], {
      easing: GLASS_EASE,
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const ribbonShift = t * 180;
    const floatY = Math.sin(t * 1.8) * 10;
    const txtOp = interpolate(t, [0.12, 0.45], [0, 1], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });

    return (
      <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#021214" }}>
        <SilkyV03Backdrop
          tSec={t}
          glowXPct={30}
          glowYPct={56}
          glowColor="#9333EA"
          glowOpacity={0.44}
          secondaryGlowXPct={74}
          secondaryGlowYPct={48}
          secondaryGlowColor="#10B981"
          secondaryGlowOpacity={0.46}
        />
        <LiquidCrystalStar3D idSuffix="eb4-tr" sizePx={126} xPct={86} yPct={26 + Math.cos(t * 1.3) * 1.4} rotateDeg={t * 14} tintHex="#C4B5FD" />
        <LiquidCrystalStar3D idSuffix="eb4-bl" sizePx={240} xPct={12} yPct={84} rotateDeg={-16 + t * 5} blurPx={8} opacity={0.72} tintHex="#64FFE6" />
        {/* Back arc of swirling neon charging ribbon */}
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
          <defs>
            <linearGradient id="chg-rib-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#64FFE6" stopOpacity="0" />
              <stop offset="30%" stopColor="#A855F7" />
              <stop offset="68%" stopColor="#EC4899" />
              <stop offset="100%" stopColor="#22D3EE" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d={`M -80 ${(height * 0.64).toFixed(0)} C ${width * 0.22} ${(height * 0.44).toFixed(0)}, ${width * 0.78} ${(height * 0.72).toFixed(0)}, ${width + 80} ${(height * 0.48).toFixed(0)}`}
            fill="none"
            stroke="url(#chg-rib-grad)"
            strokeWidth={38}
            strokeLinecap="round"
            style={{ filter: "blur(24px)" }}
            opacity={0.72}
          />
          <path
            d={`M -80 ${(height * 0.64).toFixed(0)} C ${width * 0.22} ${(height * 0.44).toFixed(0)}, ${width * 0.78} ${(height * 0.72).toFixed(0)}, ${width + 80} ${(height * 0.48).toFixed(0)}`}
            fill="none"
            stroke="url(#chg-rib-grad)"
            strokeWidth={14}
            strokeLinecap="round"
            strokeDasharray="340 160"
            strokeDashoffset={-ribbonShift}
          />
          <path
            d={`M -80 ${(height * 0.64).toFixed(0)} C ${width * 0.22} ${(height * 0.44).toFixed(0)}, ${width * 0.78} ${(height * 0.72).toFixed(0)}, ${width + 80} ${(height * 0.48).toFixed(0)}`}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={3.5}
            strokeLinecap="round"
            strokeDasharray="190 310"
            strokeDashoffset={-ribbonShift}
          />
        </svg>
        {/* Top headline */}
        <div
          style={{
            position: "absolute",
            left: 56,
            right: 56,
            top: "12.5%",
            opacity: txtOp,
            transform: `translate3d(0, ${((1 - txtOp) * -22).toFixed(1)}px, 0)`,
            textAlign: "center",
          }}
        >
          <CleanGlassText sizePx={78} weight={800} lineHeight={1.08} style={{ textShadow: "0 10px 36px rgba(0,0,0,0.85)" }}>
            5 mins charge
          </CleanGlassText>
          <CleanGlassText sizePx={54} weight={700} color="#4FFFD4" lineHeight={1.18} style={{ marginTop: 8, textShadow: "0 0 28px rgba(52,255,210,0.48), 0 8px 28px rgba(0,0,0,0.85)" }}>
            100 mins playtime
          </CleanGlassText>
        </div>
        {/* Product cutout + EXACT pixel-locked live ticking OLED (76 -> 100) */}
        <AbsoluteFill
          style={{
            transform: `translate3d(0, ${((1 - drop) * -120 + floatY).toFixed(1)}px, 0) scale(${(0.92 + drop * 0.08).toFixed(4)})`,
            transformOrigin: "50% 54%",
          }}
        >
          <Img src={staticFile(`${mediaRoot}/plate_04.png`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          <OledDisplayOverlay box={OLED_BOXES.p4} pct={chargePct} charging tintHex="#ECFEFF" />
        </AbsoluteFill>
        {/* Liquid glowing battery charging progress bar */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            bottom: "15.5%",
            width: 680,
            transform: "translateX(-50%)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 18,
          }}
        >
          <div
            style={{
              position: "relative",
              width: "100%",
              height: 36,
              borderRadius: 999,
              padding: 5,
              background: "linear-gradient(180deg, rgba(16,32,40,0.88) 0%, rgba(4,12,16,0.96) 100%)",
              border: "2px solid rgba(255,255,255,0.34)",
              boxShadow: "inset 0 2px 6px rgba(0,0,0,0.75), 0 12px 34px rgba(0,0,0,0.65), 0 0 28px rgba(52,255,210,0.28)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${chargePct.toFixed(1)}%`,
                borderRadius: 999,
                background: "linear-gradient(90deg, #A855F7 0%, #22D3EE 52%, #34FFD2 100%)",
                boxShadow: "0 0 28px rgba(52,255,210,0.85), inset 0 2px 4px rgba(255,255,255,0.72)",
                position: "relative",
                overflow: "hidden",
              }}
            >
              <LiquidSpecularSheen tSec={t} speed={0.85} intensity={0.42} />
            </div>
          </div>
          <CleanGlassText sizePx={30} weight={700} color="#A7FFEC" tracking="0.08em" style={{ fontVariantNumeric: "tabular-nums" }}>
            {Math.round(chargePct)}% CHARGED
          </CleanGlassText>
        </div>
      </AbsoluteFill>
    );
  }

  // SHOT 5: Dual Lavender + Mint Variants + Emerald Glass Ring + Both Live OLEDs + "Apna colour chuno / Order Now"
  const enter = evaluateSpringAtTime(0, 1, { omega: 12, zeta: 0.70 }, t);
  const scale = 0.90 + enter * 0.10 + prog * 0.04;
  const floatY = Math.sin(t * 1.45) * 10;
  const btnPulse = 1 + Math.sin(t * 3.8) * 0.025;
  const txtOp = interpolate(t, [0.14, 0.48], [0, 1], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#021214" }}>
      <SilkyV03Backdrop
        tSec={t}
        glowXPct={62}
        glowYPct={52}
        glowColor="#13B88D"
        glowOpacity={0.60}
        secondaryGlowXPct={28}
        secondaryGlowYPct={50}
        secondaryGlowColor="#7C3AED"
        secondaryGlowOpacity={0.34}
      />
      {/* Framing emerald-cyan hollow glass ring behind both cases */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "52%",
          transform: `translate(-50%, -50%) scale(${(0.94 + enter * 0.06).toFixed(4)})`,
        }}
      >
        <HollowNeonOrbitSVG widthPx={940} heightPx={940} angleDeg={t * 62} strokePx={14} idSuffix="eb5-ring" colors={["#10B981", "#64FFE6", "#8B5CF6"]} />
      </div>
      <LiquidCrystalStar3D idSuffix="eb5-tl" sizePx={146} xPct={12} yPct={28 + Math.sin(t * 1.1) * 1.5} rotateDeg={-12 + t * 10} tintHex="#64FFE6" />
      <LiquidCrystalStar3D idSuffix="eb5-tr" sizePx={190} xPct={89} yPct={30 + Math.cos(t * 1.0) * 1.5} rotateDeg={14 - t * 8} blurPx={4} opacity={0.86} tintHex="#34FFD2" />
      {/* Soft tinted ground contact shadows under Lavender (left) & Mint (right) cases */}
      <div style={{ position: "absolute", left: "16%", top: "71%", width: 320, height: 76, borderRadius: "50%", background: "radial-gradient(ellipse, rgba(167,139,250,0.42) 0%, transparent 72%)", filter: "blur(24px)" }} />
      <div style={{ position: "absolute", right: "16%", top: "71%", width: 320, height: 76, borderRadius: "50%", background: "radial-gradient(ellipse, rgba(52,255,210,0.44) 0%, transparent 72%)", filter: "blur(24px)" }} />
      {/* Top headline + glossy emerald Order Now CTA pill */}
      <div
        style={{
          position: "absolute",
          left: 48,
          right: 48,
          top: "12.5%",
          opacity: txtOp,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 34,
        }}
      >
        <CleanGlassText sizePx={78} weight={800} lineHeight={1.08} style={{ textShadow: "0 10px 36px rgba(0,0,0,0.85)" }}>
          Apna colour chuno
        </CleanGlassText>
        <div
          style={{
            position: "relative",
            padding: "22px 76px",
            borderRadius: 999,
            background: "linear-gradient(180deg, #34FFD2 0%, #10B981 62%, #047857 100%)",
            border: "2.5px solid rgba(230,255,248,0.92)",
            boxShadow: "inset 0 4px 10px rgba(255,255,255,0.72), 0 0 44px rgba(16,185,129,0.68), 0 20px 44px rgba(0,0,0,0.65)",
            transform: `scale(${btnPulse.toFixed(4)})`,
            overflow: "hidden",
          }}
        >
          <LiquidSpecularSheen tSec={t} speed={0.55} intensity={0.34} />
          <CleanGlassText sizePx={44} weight={800} color="#022019" style={{ position: "relative", zIndex: 3 }}>
            Order Now
          </CleanGlassText>
        </div>
      </div>
      {/* Dual Lavender + Mint variants + BOTH exact pixel-locked live OLED displays */}
      <AbsoluteFill
        style={{
          transform: `translate3d(0, ${(floatY + 6).toFixed(1)}px, 0) scale(${scale.toFixed(4)})`,
          transformOrigin: "50% 56%",
        }}
      >
        <Img src={staticFile(`${mediaRoot}/plate_05.png`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        <OledDisplayOverlay box={OLED_BOXES.p5_lav} pct={76} tintHex="#EDE9FE" compact />
        <OledDisplayOverlay box={OLED_BOXES.p5_mint} pct={76} tintHex="#CCFBF1" compact />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
