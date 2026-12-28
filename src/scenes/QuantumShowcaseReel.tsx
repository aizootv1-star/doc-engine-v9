import React from "react";
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CleanGlassText,
  GLASS_EASE,
  LiquidCrystalStar3D,
  LiquidSpecularSheen,
  PlushGlassTorusRing,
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

// Exact pixel-verified blank black OLED pill screen box [x, y, w, h] measured on plate_04.png (1080x1920).
const OLED_BOX_P4 = [0.4272, 0.4926, 0.131, 0.2046] as const;

/** Crisp glowing monochrome cryo OLED readout locked inside plate_04's blank jet-black capsule screen. */
const CryoOledOverlay: React.FC<{
  box: readonly [number, number, number, number];
  tempC: number;
  progress: number;
}> = ({ box, tempC, progress }) => {
  const [bx, by, bw, bh] = box;
  const isCryo = progress > 0.84;
  const tintHex = isCryo ? "#5EFFD6" : progress > 0.45 ? "#9BE8FF" : "#FDE68A";
  const roundedC = Math.round(tempC);
  const mainVal = isCryo ? "15" : `${roundedC > 0 ? "+" : ""}${roundedC}`;
  const unitVal = isCryo ? "mK" : "°C";
  const subLabel = isCryo ? "0.015 K" : `${(tempC + 273.15).toFixed(0)} K`;
  const fillPct = Math.max(8, Math.min(96, Math.round((1 - progress) * 90 + 6)));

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
        gap: 8,
        pointerEvents: "none",
        boxSizing: "border-box",
        padding: "12% 6%",
        background: "radial-gradient(ellipse at 50% 45%, rgba(6,24,28,0.45) 0%, rgba(0,0,0,0.2) 72%, transparent 100%)",
      }}
    >
      <div
        style={{
          fontFamily: "V9Inter, sans-serif",
          fontSize: 13,
          fontWeight: 800,
          letterSpacing: "0.14em",
          color: `${tintHex}C8`,
          lineHeight: 1,
          whiteSpace: "nowrap",
          flexShrink: 0,
        }}
      >
        {isCryo ? "LOCKED" : "CRYO"}
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, flexShrink: 0 }}>
        <div
          style={{
            fontFamily: "V9Mono, JetBrains Mono, monospace",
            fontWeight: 800,
            fontVariantNumeric: "tabular-nums",
            fontSize: 38,
            lineHeight: 1,
            letterSpacing: "-0.04em",
            color: tintHex,
            whiteSpace: "nowrap",
            textShadow: isCryo
              ? "0 0 14px #34FFD2, 0 0 30px rgba(16,185,129,0.85)"
              : `0 0 12px ${tintHex}CC`,
          }}
        >
          {mainVal}
        </div>
        <div
          style={{
            fontFamily: "V9Mono, JetBrains Mono, monospace",
            fontWeight: 700,
            fontSize: 18,
            lineHeight: 1,
            color: `${tintHex}D8`,
            letterSpacing: "0.02em",
            whiteSpace: "nowrap",
          }}
        >
          {unitVal}
        </div>
      </div>
      {/* Vertical liquid cryo mercury gauge (flexShrink: 0 prevents squash!) */}
      <div
        style={{
          width: 18,
          height: 92,
          flexShrink: 0,
          borderRadius: 999,
          border: `1.8px solid ${tintHex}AA`,
          backgroundColor: "rgba(2,12,16,0.85)",
          padding: 2.5,
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            width: "100%",
            height: `${fillPct}%`,
            borderRadius: 999,
            background: isCryo
              ? "linear-gradient(180deg, #64FFE6 0%, #10B981 100%)"
              : "linear-gradient(180deg, #FBBF24 0%, #38BDF8 58%, #34FFD2 100%)",
            boxShadow: `0 0 10px ${tintHex}CC`,
          }}
        />
      </div>
      <div
        style={{
          fontFamily: "V9Mono, JetBrains Mono, monospace",
          fontWeight: 700,
          fontVariantNumeric: "tabular-nums",
          fontSize: 15,
          color: `${tintHex}CC`,
          lineHeight: 1,
          whiteSpace: "nowrap",
          flexShrink: 0,
        }}
      >
        {subLabel}
      </div>
    </div>
  );
};

/** Flowing animated neon microwave pulse ribbons for Shot 3 (`Microwave pulses. Atomic precision.`). */
const MicrowavePulseRibbons: React.FC<{ tSec: number; w: number; h: number }> = ({ tSec, w, h }) => {
  const waves = [
    { yBase: h * 0.34, amp: 54, freq: 2.4, speed: 2.5, colA: "#F59E0B", colB: "#34FFD2", sw: 14, op: 0.72 },
    { yBase: h * 0.42, amp: 70, freq: 1.8, speed: 1.9, colA: "#7C3AED", colB: "#38BDF8", sw: 16, op: 0.74 },
    { yBase: h * 0.50, amp: 46, freq: 2.9, speed: 3.1, colA: "#06B6D4", colB: "#64FFE6", sw: 11, op: 0.88 },
    { yBase: h * 0.58, amp: 64, freq: 2.0, speed: 2.1, colA: "#A855F7", colB: "#34FFD2", sw: 13, op: 0.68 },
  ];
  const makePath = (yBase: number, amp: number, freq: number, speed: number, phase: number) => {
    const pts: string[] = [];
    for (let i = 0; i <= 22; i++) {
      const fx = i / 22;
      const x = -80 + fx * (w + 160);
      const y = yBase + Math.sin(fx * Math.PI * freq + tSec * speed + phase) * amp;
      pts.push(`${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    return pts.join(" ");
  };
  const pulseOffset = -tSec * 240;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      <defs>
        {waves.map((wv, idx) => (
          <linearGradient key={idx} id={`mw-grad-${idx}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={wv.colA} stopOpacity="0" />
            <stop offset="22%" stopColor={wv.colA} stopOpacity="1" />
            <stop offset="72%" stopColor={wv.colB} stopOpacity="1" />
            <stop offset="100%" stopColor={wv.colB} stopOpacity="0" />
          </linearGradient>
        ))}
      </defs>
      {waves.map((wv, idx) => {
        const d = makePath(wv.yBase, wv.amp, wv.freq, wv.speed, idx * 1.45);
        return (
          <g key={idx} opacity={wv.op}>
            <path d={d} fill="none" stroke={`url(#mw-grad-${idx})`} strokeWidth={wv.sw * 2.5} style={{ filter: "blur(20px)" }} opacity={0.58} />
            <path d={d} fill="none" stroke={`url(#mw-grad-${idx})`} strokeWidth={wv.sw} style={{ filter: "blur(3.5px)" }} />
            <path
              d={d}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth={Math.max(2.6, wv.sw * 0.28)}
              strokeLinecap="round"
              strokeDasharray="120 260"
              strokeDashoffset={pulseOffset + idx * 90}
              opacity={0.92}
            />
          </g>
        );
      })}
    </svg>
  );
};

/** Sleek obsidian liquid-glass comparison pill badge (fixed padding, zero clipping, specular top sheen). */
const CryoMetricPill: React.FC<{
  label: string;
  value: string;
  accentHex: string;
  tSec: number;
  subText?: string;
  compact?: boolean;
}> = ({ label, value, accentHex, tSec, subText, compact = false }) => (
  <div
    style={{
      position: "relative",
      padding: compact ? "14px 26px" : "18px 34px",
      borderRadius: 999,
      background: "linear-gradient(155deg, rgba(10,24,30,0.92) 0%, rgba(2,8,12,0.96) 100%)",
      border: `2.2px solid ${accentHex}BB`,
      boxShadow: `inset 0 2px 1px rgba(255,255,255,0.42), inset 0 -8px 20px ${accentHex}24, 0 0 34px ${accentHex}44, 0 18px 42px rgba(0,0,0,0.82)`,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      gap: 4,
      overflow: "hidden",
      minWidth: compact ? 220 : 250,
    }}
  >
    <LiquidSpecularSheen tSec={tSec} speed={0.44} intensity={0.22} />
    <CleanGlassText sizePx={compact ? 18 : 20} weight={700} color={accentHex} tracking="0.14em" style={{ position: "relative", zIndex: 3 }}>
      {label}
    </CleanGlassText>
    <CleanGlassText
      sizePx={compact ? 38 : 44}
      weight={800}
      color="#F8FFFD"
      style={{
        position: "relative",
        zIndex: 3,
        fontVariantNumeric: "tabular-nums",
        textShadow: `0 0 18px ${accentHex}88`,
      }}
    >
      {value}
    </CleanGlassText>
    {subText && (
      <CleanGlassText sizePx={16} weight={600} color="rgba(226,232,240,0.82)" style={{ position: "relative", zIndex: 3 }}>
        {subText}
      </CleanGlassText>
    )}
  </div>
);

/**
 * 5-Shot Photoreal Hybrid Quantum Computer Short (`quantum-colder-than-space`, 20.00s, 1080×1920, 60fps).
 * Uses the verified silky `V03`/`V01` ocean-teal liquid-glass system (ZERO fungus veins!):
 * `SilkyV03Backdrop` + `PlushGlassTorusRing` + `LiquidCrystalStar3D` + 5 unbranded Nano Banana studio cutouts
 * + pixel-locked live cryo OLED readout + split back/front swirling cooling ribbon + deep sub-bass pulse.
 */
export const QuantumShowcaseReel: React.FC<SceneModuleProps> = ({ beat }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / Math.max(1, fps);
  const dur = Math.max(1, beat.durationSec);
  const prog = Math.min(1, t / dur);
  const preset = beat.visualData?.gsapPreset || "glass_v01_quantum_chandelier";
  const mediaBase = resolveMediaRoot(beat.visualData);

  // SHOT 1: Gold/Copper Cryostat Chandelier + PlushGlassTorusRing + `-273°C` pill + "Space se bhi / zyada thanda?"
  if (preset === "glass_v01_quantum_chandelier") {
    const enter = evaluateSpringAtTime(0, 1, { omega: 11, zeta: 0.72 }, t);
    const scale = 0.88 + enter * 0.08 + prog * 0.07;
    const floatY = Math.sin(t * 1.55) * 14;
    const rotDeg = Math.sin(t * 0.85) * 1.4;
    const txtOp = interpolate(t, [0.16, 0.52], [0, 1], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    const badgePop = evaluateSpringAtTime(0, 1, { omega: 15, zeta: 0.62 }, Math.max(0, t - 0.34));

    return (
      <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#021214" }}>
        <SilkyV03Backdrop
          tSec={t}
          glowXPct={54}
          glowYPct={46}
          glowColor="#13B88D"
          glowOpacity={0.56}
          secondaryGlowXPct={24}
          secondaryGlowYPct={28}
          secondaryGlowColor="#B45309"
          secondaryGlowOpacity={0.20}
        />
        {/* Thick plush hollow glowing glass torus framing the gold chandelier */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "44%",
            transform: `translate(-50%, -50%) scale(${(0.92 + enter * 0.08).toFixed(4)}) rotate(${(t * 11).toFixed(1)}deg)`,
          }}
        >
          <PlushGlassTorusRing sizePx={920} angleDeg={t * 62} thicknessPx={44} idSuffix="q1-ring" colors={["#0D9488", "#38FFD6", "#F59E0B"]} />
        </div>
        <LiquidCrystalStar3D idSuffix="q1-tl" sizePx={152} xPct={16} yPct={19 + Math.sin(t * 1.2) * 1.8} rotateDeg={-14 + t * 12} tintHex="#64FFE6" />
        <LiquidCrystalStar3D idSuffix="q1-br" sizePx={320} xPct={86} yPct={85 - Math.cos(t * 0.9) * 1.5} rotateDeg={16 - t * 6} blurPx={9} opacity={0.84} tintHex="#34D399" />
        {/* Warm gold + emerald soft bounce shadow under cryostat */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "74%",
            width: 540,
            height: 110,
            transform: "translateX(-50%)",
            background: "radial-gradient(ellipse, rgba(245,158,11,0.28) 0%, rgba(16,185,129,0.26) 52%, transparent 78%)",
            filter: "blur(34px)",
          }}
        />
        {/* Photoreal gold dilution refrigerator cutout */}
        <AbsoluteFill
          style={{
            transform: `translate3d(0, ${(floatY - 30).toFixed(1)}px, 0) scale(${scale.toFixed(4)}) rotate(${rotDeg.toFixed(2)}deg)`,
            transformOrigin: "50% 48%",
          }}
        >
          <Img src={staticFile(`${mediaBase}/plate_01.png`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </AbsoluteFill>
        {/* Floating obsidian temperature badge (top-right inside safe zone) */}
        <div
          style={{
            position: "absolute",
            right: 54,
            top: "14%",
            transform: `translate3d(0, ${(Math.sin(t * 2.1) * 8).toFixed(1)}px, 0) scale(${(0.75 + badgePop * 0.25).toFixed(4)})`,
            opacity: badgePop,
          }}
        >
          <CryoMetricPill label="STAGE TEMP" value="-273°C" subText="≈ 15 mK" accentHex="#4FFFD4" tSec={t} compact />
        </div>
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
          <CleanGlassText sizePx={78} weight={800} lineHeight={1.08} style={{ textShadow: "0 10px 36px rgba(0,0,0,0.86)" }}>
            Space se bhi
          </CleanGlassText>
          <CleanGlassText sizePx={82} weight={800} color="#4FFFD4" lineHeight={1.08} style={{ textShadow: "0 0 34px rgba(52,255,210,0.52), 0 10px 34px rgba(0,0,0,0.88)" }}>
            zyada thanda?
          </CleanGlassText>
        </div>
      </AbsoluteFill>
    );
  }

  // SHOT 2: Twin Gold Quantum Chips + Curtain Rays (ONLY Shot 2!) + Twin Counter-Rotating Plush Torus Rings
  if (preset === "glass_v01_quantum_dual_chips") {
    const enter = evaluateSpringAtTime(0, 1, { omega: 12, zeta: 0.68 }, t);
    const lFloatY = Math.sin(t * 1.9) * 22;
    const rFloatY = Math.cos(t * 1.7 + 0.6) * 22;
    const lRot = -4 + Math.sin(t * 1.3) * 4.2;
    const rRot = 4 + Math.cos(t * 1.2) * 4.2;
    const txtOp = interpolate(t, [0.16, 0.50], [0, 1], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });

    return (
      <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#021214" }}>
        <SilkyV03Backdrop
          tSec={t}
          curtainRays
          glowXPct={50}
          glowYPct={38}
          glowColor="#13B88D"
          glowOpacity={0.60}
          secondaryGlowXPct={50}
          secondaryGlowYPct={72}
          secondaryGlowColor="#0E4A48"
          secondaryGlowOpacity={0.30}
        />
        {/* Twin counter-rotating 3D-tilted plush hollow glass torus rings */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "44%",
            transform: `translate(-50%, -50%) scale(${(0.92 + prog * 0.08).toFixed(4)})`,
            perspective: 1100,
          }}
        >
          <div style={{ transform: `rotateX(${(28 + Math.sin(t * 0.9) * 6).toFixed(1)}deg) rotateZ(${(t * 14).toFixed(1)}deg)` }}>
            <PlushGlassTorusRing sizePx={940} angleDeg={t * 76} thicknessPx={42} idSuffix="q2-outer" colors={["#10B981", "#64FFE6", "#0D9488"]} />
          </div>
          <div style={{ position: "absolute", left: "50%", top: "50%", transform: `translate(-50%, -50%) rotateX(${(22 - Math.cos(t * 0.8) * 5).toFixed(1)}deg) rotateZ(${(-t * 18).toFixed(1)}deg)` }}>
            <PlushGlassTorusRing sizePx={650} angleDeg={-t * 88 + 80} thicknessPx={26} idSuffix="q2-inner" colors={["#34FFD2", "#A855F7", "#22D3EE"]} opacity={0.86} />
          </div>
        </div>
        <LiquidCrystalStar3D idSuffix="q2-tr" sizePx={136} xPct={86} yPct={16 + Math.cos(t * 1.3) * 1.5} rotateDeg={t * 12} tintHex="#64FFE6" />
        <LiquidCrystalStar3D idSuffix="q2-bl" sizePx={270} xPct={12} yPct={82} rotateDeg={-18 + t * 6} blurPx={8} opacity={0.76} tintHex="#34D399" />
        {/* Independent counter-floating Left & Right qubit modules */}
        <AbsoluteFill
          style={{
            transform: `translate3d(${((1 - enter) * -68).toFixed(1)}px, ${(lFloatY - 40).toFixed(1)}px, 0) scale(${(0.95 + prog * 0.08).toFixed(4)}) rotate(${lRot.toFixed(2)}deg)`,
            transformOrigin: "30% 48%",
          }}
        >
          <Img src={staticFile(`${mediaBase}/plate_02_left.png`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </AbsoluteFill>
        <AbsoluteFill
          style={{
            transform: `translate3d(${((1 - enter) * 68).toFixed(1)}px, ${(rFloatY - 40).toFixed(1)}px, 0) scale(${(0.95 + prog * 0.08).toFixed(4)}) rotate(${rRot.toFixed(2)}deg)`,
            transformOrigin: "70% 48%",
          }}
        >
          <Img src={staticFile(`${mediaBase}/plate_02_right.png`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </AbsoluteFill>
        {/* Crisp quantum superposition caption */}
        <div
          style={{
            position: "absolute",
            left: 48,
            right: 48,
            bottom: "11.5%",
            opacity: txtOp,
            transform: `translate3d(0, ${((1 - txtOp) * 26).toFixed(1)}px, 0)`,
            textAlign: "center",
          }}
        >
          <CleanGlassText sizePx={70} weight={800} lineHeight={1.08} style={{ textShadow: "0 10px 36px rgba(0,0,0,0.88)" }}>
            Superconducting Qubit
          </CleanGlassText>
          <CleanGlassText sizePx={52} weight={600} color="#64FFE6" lineHeight={1.2} style={{ marginTop: 10, textShadow: "0 0 26px rgba(100,255,230,0.48), 0 8px 28px rgba(0,0,0,0.88)" }}>
            0 aur 1, ek saath
          </CleanGlassText>
        </div>
      </AbsoluteFill>
    );
  }

  // SHOT 3: Extreme Macro Copper/Silicon Chip + Flowing Microwave Pulse Ribbons + 139.7 BPM sub-bass pulse
  if (preset === "glass_v01_quantum_macro_chip") {
    const bassBeat = Math.pow(Math.max(0, Math.sin(t * 2.33 * Math.PI)), 8);
    const scale = 1.0 + prog * 0.14 + bassBeat * 0.022;
    const driftX = Math.sin(t * 0.85) * 16;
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
          dustCount={30}
        />
        <MicrowavePulseRibbons tSec={t} w={width} h={height} />
        <LiquidCrystalStar3D idSuffix="q3-tl" sizePx={124} xPct={14} yPct={16 + Math.sin(t * 1.4) * 1.4} rotateDeg={-18 + t * 14} tintHex="#C4B5FD" />
        {/* Bass-reactive microwave aura behind macro chip */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "46%",
            width: 740,
            height: 740,
            borderRadius: "50%",
            transform: `translate(-50%, -50%) scale(${(0.95 + bassBeat * 0.14).toFixed(4)})`,
            background: "radial-gradient(circle, rgba(168,85,247,0.34) 0%, rgba(52,255,210,0.24) 48%, transparent 72%)",
            filter: "blur(38px)",
          }}
        />
        <AbsoluteFill
          style={{
            transform: `translate3d(${driftX.toFixed(1)}px, ${(driftY - 24).toFixed(1)}px, 0) scale(${scale.toFixed(4)}) rotate(${(-2 + prog * 4.5).toFixed(2)}deg)`,
            transformOrigin: "50% 48%",
          }}
        >
          <Img src={staticFile(`${mediaBase}/plate_03.png`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </AbsoluteFill>
        <div
          style={{
            position: "absolute",
            left: 52,
            right: 52,
            bottom: "11.5%",
            opacity: txtOp,
            transform: `translate3d(0, ${((1 - txtOp) * 24).toFixed(1)}px, 0)`,
            textAlign: "center",
          }}
        >
          <CleanGlassText sizePx={78} weight={800} lineHeight={1.06} style={{ textShadow: "0 10px 38px rgba(0,0,0,0.92)" }}>
            Microwave pulses.
          </CleanGlassText>
          <CleanGlassText sizePx={76} weight={700} color="#4FFFD4" lineHeight={1.08} style={{ textShadow: "0 0 34px rgba(52,255,210,0.52), 0 10px 34px rgba(0,0,0,0.92)" }}>
            Atomic precision.
          </CleanGlassText>
        </div>
      </AbsoluteFill>
    );
  }

  // SHOT 4: Cryogenic Capsule (0.78× scaled!) + Split Back/Front Swirling Ribbon + Live `+25°C -> -273°C / 15 mK` OLED
  if (preset === "glass_v01_quantum_cryo_capsule") {
    const drop = evaluateSpringAtTime(0, 1, { omega: 13, zeta: 0.66 }, t);
    const coolProg = interpolate(t, [0.28, dur - 0.85], [0, 1], {
      easing: GLASS_EASE,
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const tempC = interpolate(coolProg, [0, 1], [25, -273]);
    const ribbonShift = t * 210;
    const floatY = Math.sin(t * 1.75) * 10;
    const txtOp = interpolate(t, [0.12, 0.45], [0, 1], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });

    return (
      <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#021214" }}>
        <SilkyV03Backdrop
          tSec={t}
          glowXPct={30}
          glowYPct={56}
          glowColor="#9333EA"
          glowOpacity={0.42}
          secondaryGlowXPct={74}
          secondaryGlowYPct={48}
          secondaryGlowColor="#10B981"
          secondaryGlowOpacity={0.48}
        />
        <LiquidCrystalStar3D idSuffix="q4-tr" sizePx={126} xPct={86} yPct={25 + Math.cos(t * 1.3) * 1.4} rotateDeg={t * 14} tintHex="#C4B5FD" />
        <LiquidCrystalStar3D idSuffix="q4-bl" sizePx={240} xPct={12} yPct={84} rotateDeg={-16 + t * 5} blurPx={8} opacity={0.72} tintHex="#64FFE6" />
        {/* BACK ARC of swirling neon cryo ribbon passing behind capsule */}
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
          <defs>
            <linearGradient id="cryo-rib-back" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#A855F7" stopOpacity="0" />
              <stop offset="28%" stopColor="#A855F7" />
              <stop offset="68%" stopColor="#22D3EE" />
              <stop offset="100%" stopColor="#34FFD2" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d={`M -90 ${(height * 0.40).toFixed(0)} C ${width * 0.25} ${(height * 0.29).toFixed(0)}, ${width * 0.78} ${(height * 0.48).toFixed(0)}, ${width + 90} ${(height * 0.36).toFixed(0)}`}
            fill="none"
            stroke="url(#cryo-rib-back)"
            strokeWidth={42}
            strokeLinecap="round"
            style={{ filter: "blur(26px)" }}
            opacity={0.76}
          />
          <path
            d={`M -90 ${(height * 0.40).toFixed(0)} C ${width * 0.25} ${(height * 0.29).toFixed(0)}, ${width * 0.78} ${(height * 0.48).toFixed(0)}, ${width + 90} ${(height * 0.36).toFixed(0)}`}
            fill="none"
            stroke="url(#cryo-rib-back)"
            strokeWidth={14}
            strokeLinecap="round"
            strokeDasharray="340 150"
            strokeDashoffset={-ribbonShift}
          />
        </svg>
        {/* Top headline */}
        <div
          style={{
            position: "absolute",
            left: 52,
            right: 52,
            top: "11.5%",
            opacity: txtOp,
            transform: `translate3d(0, ${((1 - txtOp) * -22).toFixed(1)}px, 0)`,
            textAlign: "center",
          }}
        >
          <CleanGlassText sizePx={82} weight={800} lineHeight={1.06} style={{ textShadow: "0 10px 36px rgba(0,0,0,0.88)" }}>
            15 millikelvin
          </CleanGlassText>
          <CleanGlassText sizePx={48} weight={700} color="#4FFFD4" lineHeight={1.18} style={{ marginTop: 10, textShadow: "0 0 28px rgba(52,255,210,0.50), 0 8px 28px rgba(0,0,0,0.88)" }}>
            Absolute zero ke kareeb
          </CleanGlassText>
        </div>
        {/* Product cutout scaled 0.78× + pixel-locked live ticking cryo OLED INSIDE the exact same transform container! */}
        <AbsoluteFill
          style={{
            transform: `translate3d(0, ${((1 - drop) * -100 + floatY + 12).toFixed(1)}px, 0) scale(${(0.78 * (0.93 + drop * 0.07)).toFixed(4)})`,
            transformOrigin: "50% 50%",
          }}
        >
          <Img src={staticFile(`${mediaBase}/plate_04.png`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          <CryoOledOverlay box={OLED_BOX_P4} tempC={tempC} progress={coolProg} />
        </AbsoluteFill>
        {/* FRONT ARC of swirling cryo ribbon wrapping cleanly in front of lower capsule collar for true 3D occlusion */}
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
          <defs>
            <linearGradient id="cryo-rib-front" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#34FFD2" stopOpacity="0" />
              <stop offset="28%" stopColor="#22D3EE" />
              <stop offset="70%" stopColor="#34FFD2" />
              <stop offset="100%" stopColor="#A855F7" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d={`M -90 ${(height * 0.65).toFixed(0)} C ${width * 0.28} ${(height * 0.73).toFixed(0)}, ${width * 0.72} ${(height * 0.60).toFixed(0)}, ${width + 90} ${(height * 0.67).toFixed(0)}`}
            fill="none"
            stroke="url(#cryo-rib-front)"
            strokeWidth={34}
            strokeLinecap="round"
            style={{ filter: "blur(20px)" }}
            opacity={0.72}
          />
          <path
            d={`M -90 ${(height * 0.65).toFixed(0)} C ${width * 0.28} ${(height * 0.73).toFixed(0)}, ${width * 0.72} ${(height * 0.60).toFixed(0)}, ${width + 90} ${(height * 0.67).toFixed(0)}`}
            fill="none"
            stroke="url(#cryo-rib-front)"
            strokeWidth={11}
            strokeLinecap="round"
            strokeDasharray="300 150"
            strokeDashoffset={ribbonShift * 1.1}
          />
          <path
            d={`M -90 ${(height * 0.65).toFixed(0)} C ${width * 0.28} ${(height * 0.73).toFixed(0)}, ${width * 0.72} ${(height * 0.60).toFixed(0)}, ${width + 90} ${(height * 0.67).toFixed(0)}`}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={3.2}
            strokeLinecap="round"
            strokeDasharray="170 280"
            strokeDashoffset={ribbonShift * 1.1}
            opacity={0.92}
          />
        </svg>
        {/* Bottom glowing liquid cryo cooldown bar */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            bottom: "13.5%",
            width: 700,
            transform: "translateX(-50%)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 16,
          }}
        >
          <div
            style={{
              position: "relative",
              width: "100%",
              height: 36,
              borderRadius: 999,
              padding: 5,
              background: "linear-gradient(180deg, rgba(16,32,40,0.90) 0%, rgba(4,12,16,0.98) 100%)",
              border: "2px solid rgba(255,255,255,0.34)",
              boxShadow: "inset 0 2px 6px rgba(0,0,0,0.75), 0 12px 34px rgba(0,0,0,0.68), 0 0 28px rgba(52,255,210,0.30)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${(100 - coolProg * 86).toFixed(1)}%`,
                minWidth: "14%",
                borderRadius: 999,
                background: coolProg > 0.78
                  ? "linear-gradient(90deg, #0EA5E9 0%, #34FFD2 100%)"
                  : "linear-gradient(90deg, #F59E0B 0%, #A855F7 48%, #22D3EE 100%)",
                boxShadow: "0 0 28px rgba(52,255,210,0.85), inset 0 2px 4px rgba(255,255,255,0.74)",
                position: "relative",
                overflow: "hidden",
              }}
            >
              <LiquidSpecularSheen tSec={t} speed={0.85} intensity={0.40} />
            </div>
          </div>
          <CleanGlassText sizePx={28} weight={700} color="#A7FFEC" tracking="0.08em" style={{ fontVariantNumeric: "tabular-nums" }}>
            {coolProg > 0.84 ? "15 mK · -273.14°C · CRYO LOCK" : `${Math.round(tempC)}°C → -273°C COOLING`}
          </CleanGlassText>
        </div>
      </AbsoluteFill>
    );
  }

  // SHOT 5: Space (2.7 K icy sphere) vs Core (0.015 K gold/emerald cube) + `~180× colder` + "Follow for more"
  const enter = evaluateSpringAtTime(0, 1, { omega: 12, zeta: 0.70 }, t);
  const scale = 0.90 + enter * 0.10 + prog * 0.04;
  const floatLeft = Math.sin(t * 1.55) * 14;
  const floatRight = Math.cos(t * 1.45 + 0.4) * 14;
  const btnPulse = 1 + Math.sin(t * 3.8) * 0.026;
  const txtOp = interpolate(t, [0.14, 0.48], [0, 1], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const badgeOp = interpolate(t, [0.28, 0.62], [0, 1], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#021214" }}>
      <SilkyV03Backdrop
        tSec={t}
        glowXPct={66}
        glowYPct={52}
        glowColor="#13B88D"
        glowOpacity={0.60}
        secondaryGlowXPct={26}
        secondaryGlowYPct={50}
        secondaryGlowColor="#0284C7"
        secondaryGlowOpacity={0.44}
      />
      {/* Framing thick plush hollow emerald-cyan glass ring behind both spheres/cores */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "51%",
          transform: `translate(-50%, -50%) scale(${(0.94 + enter * 0.06).toFixed(4)})`,
        }}
      >
        <PlushGlassTorusRing sizePx={950} angleDeg={t * 58} thicknessPx={46} idSuffix="q5-ring" colors={["#0EA5E9", "#64FFE6", "#10B981"]} />
      </div>
      <LiquidCrystalStar3D idSuffix="q5-tl" sizePx={146} xPct={12} yPct={27 + Math.sin(t * 1.1) * 1.5} rotateDeg={-12 + t * 10} tintHex="#93C5FD" />
      <LiquidCrystalStar3D idSuffix="q5-tr" sizePx={190} xPct={89} yPct={29 + Math.cos(t * 1.0) * 1.5} rotateDeg={14 - t * 8} blurPx={4} opacity={0.86} tintHex="#34FFD2" />
      {/* Cool blue & emerald ground contact shadows */}
      <div style={{ position: "absolute", left: "14%", top: "64%", width: 320, height: 80, borderRadius: "50%", background: "radial-gradient(ellipse, rgba(56,189,248,0.46) 0%, transparent 72%)", filter: "blur(26px)" }} />
      <div style={{ position: "absolute", right: "14%", top: "64%", width: 320, height: 80, borderRadius: "50%", background: "radial-gradient(ellipse, rgba(52,255,210,0.46) 0%, transparent 72%)", filter: "blur(26px)" }} />
      {/* Top headline + glossy emerald Follow CTA pill */}
      <div
        style={{
          position: "absolute",
          left: 48,
          right: 48,
          top: "11.5%",
          opacity: txtOp,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 30,
        }}
      >
        <CleanGlassText sizePx={78} weight={800} lineHeight={1.08} style={{ textShadow: "0 10px 36px rgba(0,0,0,0.88)" }}>
          Quantum vs Space
        </CleanGlassText>
        <div
          style={{
            position: "relative",
            padding: "20px 66px",
            borderRadius: 999,
            background: "linear-gradient(180deg, #34FFD2 0%, #10B981 62%, #047857 100%)",
            border: "2.5px solid rgba(230,255,248,0.92)",
            boxShadow: "inset 0 4px 10px rgba(255,255,255,0.72), 0 0 44px rgba(16,185,129,0.68), 0 20px 44px rgba(0,0,0,0.68)",
            transform: `scale(${btnPulse.toFixed(4)})`,
            overflow: "hidden",
          }}
        >
          <LiquidSpecularSheen tSec={t} speed={0.55} intensity={0.34} />
          <CleanGlassText sizePx={40} weight={800} color="#022019" style={{ position: "relative", zIndex: 3 }}>
            Follow for more
          </CleanGlassText>
        </div>
      </div>
      {/* Independent left icy space sphere + right gold/emerald quantum core */}
      <AbsoluteFill
        style={{
          transform: `translate3d(0, ${(floatLeft + 8).toFixed(1)}px, 0) scale(${scale.toFixed(4)})`,
          transformOrigin: "28% 52%",
        }}
      >
        <Img src={staticFile(`${mediaBase}/plate_05_left.png`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </AbsoluteFill>
      <AbsoluteFill
        style={{
          transform: `translate3d(0, ${(floatRight + 8).toFixed(1)}px, 0) scale(${scale.toFixed(4)})`,
          transformOrigin: "72% 52%",
        }}
      >
        <Img src={staticFile(`${mediaBase}/plate_05_right.png`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </AbsoluteFill>
      {/* Crisp side-by-side comparison obsidian liquid-glass pills */}
      <div
        style={{
          position: "absolute",
          left: 44,
          right: 44,
          bottom: "12.5%",
          opacity: badgeOp,
          transform: `translate3d(0, ${((1 - badgeOp) * 28).toFixed(1)}px, 0)`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 24,
        }}
      >
        <div style={{ width: "100%", display: "flex", justifyContent: "space-around", alignItems: "center", gap: 20 }}>
          <CryoMetricPill label="SPACE" value="2.7 K" subText="-270.45°C" accentHex="#38BDF8" tSec={t} />
          <CryoMetricPill label="CORE" value="0.015 K" subText="15 mK · -273.14°C" accentHex="#4FFFD4" tSec={t + 0.6} />
        </div>
        <div
          style={{
            padding: "10px 30px",
            borderRadius: 999,
            background: "rgba(4,24,22,0.88)",
            border: "1.8px solid rgba(79,255,212,0.58)",
            boxShadow: "0 0 28px rgba(52,255,210,0.34)",
          }}
        >
          <CleanGlassText sizePx={28} weight={800} color="#64FFE6" tracking="0.06em">
            ≈ 180× COLDER THAN SPACE
          </CleanGlassText>
        </div>
      </div>
    </AbsoluteFill>
  );
};
