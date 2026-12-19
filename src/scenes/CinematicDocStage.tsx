import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, random, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import type { SceneModuleProps } from "./sceneTypes";

export type CinematicVariantId =
  | "plate_hud"
  | "hidden_bill_alert"
  | "psp_glass_chat"
  | "empty_vault_stamp"
  | "dual_green_tick"
  | "timer_15s"
  | "laser_reversal_10s"
  | "upi_lite_bypass"
  | "question_gold"
  | "server_corridor_314"
  | "donut_96_4"
  | "mdr_fund_river"
  | "green_tick_vault_hall"
  | "rbi_finale_title";

const CYAN = "#22D3EE";
const GOLD = "#F59E0B";
const EMERALD = "#10B981";
const CRIMSON = "#EF4444";
const VERMILION = "#C8321A";
const INK = "#14110E";
const DARK = "#060B16";
const CREAM = "#F6F1E6";

const clampOpt = { extrapolateLeft: "clamp" as const, extrapolateRight: "clamp" as const };

const TopBadge: React.FC<{ label: string; tone?: "cyan" | "gold" | "emerald" | "red" | "cream"; frame: number; fps: number }> = ({
  label,
  tone = "cyan",
  frame,
  fps,
}) => {
  const s = spring({ frame, fps, config: { damping: 16, stiffness: 160 } });
  const accent =
    tone === "gold" ? GOLD : tone === "emerald" ? EMERALD : tone === "red" ? CRIMSON : tone === "cream" ? CREAM : CYAN;
  const darkBg = tone === "cream" ? INK : "rgba(6,11,22,0.78)";
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        padding: "9px 18px",
        borderRadius: 999,
        backgroundColor: darkBg,
        border: `1.5px solid ${accent}`,
        boxShadow: `0 0 24px ${accent}33`,
        transform: `translate3d(0, ${((1 - s) * -18).toFixed(1)}px, 0) scale(${(0.92 + s * 0.08).toFixed(3)})`,
        opacity: Math.min(1, s * 1.4),
      }}
    >
      <div style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: accent, boxShadow: `0 0 10px ${accent}` }} />
      <HinglishText text={label} sizePx={20} variant="mono" weight={800} color={tone === "cream" ? CREAM : "#F8FAFC"} />
    </div>
  );
};

const SubtleGridBg: React.FC<{ frame: number; tone?: string; dark?: boolean }> = ({ frame, tone = CYAN, dark = true }) => {
  const drift = (frame * 0.6) % 64;
  return (
    <AbsoluteFill
      style={{
        background: dark
          ? `radial-gradient(circle at 50% 38%, ${tone}1D 0%, #091122 52%, ${DARK} 100%)`
          : `radial-gradient(circle at 50% 30%, #FFFFFF 0%, #F2EDE2 58%, #E3DAC8 100%)`,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: -64,
          backgroundImage: dark
            ? `linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)`
            : `linear-gradient(rgba(20,17,14,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(20,17,14,0.06) 1px, transparent 1px)`,
          backgroundSize: "64px 64px",
          transform: `translate3d(0, ${drift.toFixed(1)}px, 0)`,
        }}
      />
    </AbsoluteFill>
  );
};

const ParticleField: React.FC<{ frame: number; seed: string; color: string; count?: number; rise?: number }> = ({
  frame,
  seed,
  color,
  count = 20,
  rise = 2.4,
}) => (
  <AbsoluteFill style={{ pointerEvents: "none", overflow: "hidden" }}>
    {Array.from({ length: count }).map((_, i) => {
      const x = random(`${seed}-x-${i}`) * 100;
      const y0 = random(`${seed}-y-${i}`) * 100;
      const sz = 3 + random(`${seed}-s-${i}`) * 6;
      const spd = 0.5 + random(`${seed}-v-${i}`) * 1.1;
      const y = (y0 - frame * rise * spd * 0.14 + 200) % 110 - 5;
      const op = 0.25 + 0.55 * Math.sin(frame * 0.08 + i * 1.7) ** 2;
      return (
        <div
          key={i}
          style={{
            position: "absolute",
            left: `${x.toFixed(2)}%`,
            top: `${y.toFixed(2)}%`,
            width: sz,
            height: sz,
            borderRadius: i % 3 === 0 ? 2 : 999,
            backgroundColor: color,
            boxShadow: `0 0 ${sz * 2}px ${color}`,
            opacity: op,
            transform: `rotate(${(frame * spd * 2 + i * 33).toFixed(1)}deg)`,
          }}
        />
      );
    })}
  </AbsoluteFill>
);

const BottomScrim: React.FC = () => (
  <AbsoluteFill
    style={{
      pointerEvents: "none",
      background:
        "linear-gradient(180deg, rgba(6,11,22,0.0) 0%, rgba(6,11,22,0.0) 63%, rgba(6,11,22,0.52) 82%, rgba(6,11,22,0.84) 100%)",
    }}
  />
);

export const CinematicDocStage: React.FC<SceneModuleProps> = ({ beat }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const beatFrames = Math.max(20, Math.round(beat.durationSec * fps));
  const p = Math.min(1, Math.max(0, frame / beatFrames));
  const vd = beat.visualData || {};
  const variant = (vd.cinematicVariant as CinematicVariantId) || "plate_hud";
  const headline = beat.typography?.headline || "UPI";
  const statVal = vd.statValue || "";
  const statLabel = vd.statLabel || "";

  // ── 1. Hybrid Plate + Live 2.5D/3D Perspective & Telemetry HUD ────────────────
  if (variant === "plate_hud" && vd.bgImagePath) {
    const mot = vd.plateMotion || "zoom_in";
    const scale =
      mot === "zoom_out"
        ? interpolate(p, [0, 1], [1.14, 1.02], clampOpt)
        : mot === "macro_top" || mot === "macro_mid"
          ? interpolate(p, [0, 1], [1.2, 1.3], clampOpt)
          : interpolate(p, [0, 1], [1.03, 1.13], clampOpt);
    const tx = mot === "pan_up" ? interpolate(p, [0, 1], [-10, 10], clampOpt) : interpolate(p, [0, 1], [-14, 14], clampOpt);
    const ty =
      mot === "pan_up"
        ? interpolate(p, [0, 1], [48, -24], clampOpt)
        : mot === "macro_top"
          ? interpolate(p, [0, 1], [115, 76], clampOpt)
          : mot === "macro_mid"
            ? interpolate(p, [0, 1], [-20, 26], clampOpt)
            : interpolate(p, [0, 1], [12, -16], clampOpt);
    const ry = interpolate(p, [0, 1], [-1.6, 1.6], clampOpt);
    const tone = (vd.accentTone as "cyan" | "gold" | "emerald" | "red" | "cream") || "cyan";
    const accentHex = tone === "gold" ? GOLD : tone === "emerald" ? EMERALD : tone === "red" ? CRIMSON : CYAN;
    const enter = spring({ frame, fps, config: { damping: 16, stiffness: 150 } });
    const countOdo = vd.odometerTarget ? (Number(vd.odometerTarget) * interpolate(frame, [4, Math.min(34, beatFrames * 0.65)], [0, 1], { ...clampOpt, easing: Easing.out(Easing.cubic) })) : null;
    const hudMode = String(vd.hudMode || "minimal");

    return (
      <AbsoluteFill style={{ backgroundColor: DARK, overflow: "hidden", perspective: 1400 }}>
        <Img
          src={staticFile(vd.bgImagePath)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transformOrigin: "center 42%",
            transform: `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${scale.toFixed(4)}) rotateY(${ry.toFixed(2)}deg)`,
          }}
        />
        {hudMode === "sonar" && (
          <AbsoluteFill style={{ pointerEvents: "none", display: "flex", alignItems: "center", justifyContent: "center", paddingBottom: 190 }}>
            {[0, 18, 36].map((off) => {
              const rp = ((frame + off) % 54) / 54;
              return (
                <div
                  key={off}
                  style={{
                    position: "absolute",
                    width: 240 + rp * 560,
                    height: 240 + rp * 560,
                    borderRadius: 999,
                    border: `2px solid ${CYAN}`,
                    opacity: (1 - rp) * 0.6,
                  }}
                />
              );
            })}
          </AbsoluteFill>
        )}
        {hudMode === "particles" && <ParticleField frame={frame} seed={beat.id} color={accentHex} count={24} rise={3.2} />}
        {hudMode === "mapper_arc" && (
          <AbsoluteFill style={{ pointerEvents: "none" }}>
            <svg width="1080" height="1920" viewBox="0 0 1080 1920">
              <defs>
                <filter id="glowC"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
              </defs>
              <path
                d="M 160 660 Q 540 420 920 690"
                fill="none"
                stroke={CYAN}
                strokeWidth="4"
                strokeDasharray="16 14"
                strokeDashoffset={-frame * 7}
                filter="url(#glowC)"
              />
              <circle cx={interpolate((frame % 48) / 48, [0, 1], [160, 920], clampOpt)} cy={interpolate(Math.sin(((frame % 48) / 48) * Math.PI), [0, 1], [675, 535], clampOpt)} r="12" fill={GOLD} filter="url(#glowC)" />
            </svg>
            <div style={{ position: "absolute", top: 685, left: 66, padding: "10px 18px", borderRadius: 12, backgroundColor: "rgba(6,11,22,0.86)", border: `1.5px solid ${CYAN}` }}>
              <HinglishText text="user@upi" sizePx={24} variant="mono" weight={800} color={CYAN} />
            </div>
            <div style={{ position: "absolute", top: 715, right: 64, padding: "10px 18px", borderRadius: 12, backgroundColor: "rgba(6,11,22,0.86)", border: `1.5px solid ${GOLD}` }}>
              <HinglishText text="BANK CODE" sizePx={24} variant="mono" weight={800} color={GOLD} />
            </div>
          </AbsoluteFill>
        )}
        {hudMode === "gold_split" && (
          <AbsoluteFill style={{ pointerEvents: "none" }}>
            <svg width="1080" height="1920" viewBox="0 0 1080 1920">
              <path
                d="M 540 760 C 660 790, 770 860, 860 980"
                fill="none"
                stroke={GOLD}
                strokeWidth="8"
                strokeDasharray="24 16"
                strokeDashoffset={-frame * 8}
              />
            </svg>
          </AbsoluteFill>
        )}
        <BottomScrim />
        {!vd.hideTopBadge && (
          <div style={{ position: "absolute", top: 96, left: 56, right: 56, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 12 }}>
            <TopBadge label={statLabel || headline} tone={tone} frame={frame} fps={fps} />
            {statVal && (
              <div
                style={{
                  padding: "14px 24px",
                  borderRadius: 16,
                  backgroundColor: "rgba(6,11,22,0.84)",
                  border: `2px solid ${accentHex}`,
                  boxShadow: `0 12px 36px rgba(0,0,0,0.45), 0 0 28px ${accentHex}28`,
                  transform: `translate3d(0, ${((1 - enter) * 24).toFixed(1)}px, 0)`,
                  opacity: Math.min(1, enter * 1.4),
                }}
              >
                <HinglishText
                  text={
                    countOdo !== null
                      ? `${vd.odometerPrefix || ""}${countOdo.toFixed(Number(vd.odometerDecimals ?? 2))}${vd.odometerSuffix || ""}`
                      : statVal
                  }
                  sizePx={58}
                  variant="display"
                  weight={900}
                  color={accentHex}
                />
              </div>
            )}
          </div>
        )}
      </AbsoluteFill>
    );
  }

  // ── 2. Hidden Bill Alert (b004) ───────────────────────────────────────────────
  if (variant === "hidden_bill_alert") {
    const enter = spring({ frame, fps, config: { damping: 14, stiffness: 150 } });
    const stamp = spring({ frame: Math.max(0, frame - 14), fps, config: { damping: 11, stiffness: 220 } });
    return (
      <AbsoluteFill style={{ overflow: "hidden", perspective: 1200 }}>
        <SubtleGridBg frame={frame} tone={VERMILION} />
        <ParticleField frame={frame} seed={beat.id} color={GOLD} count={18} rise={2.0} />
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            paddingBottom: 240,
            gap: 28,
          }}
        >
          <TopBadge label="POLICY SHIFT // 2026" tone="gold" frame={frame} fps={fps} />
          <div
            style={{
              width: 720,
              padding: "46px 42px",
              borderRadius: 22,
              backgroundColor: "#FAF5E8",
              border: `3px solid ${INK}`,
              boxShadow: "0 30px 70px rgba(0,0,0,0.65)",
              transform: `rotateX(${((1 - enter) * 18 + 3).toFixed(2)}deg) rotateZ(-2.5deg) translate3d(0, ${((1 - enter) * 120).toFixed(1)}px, 0)`,
              display: "flex",
              flexDirection: "column",
              gap: 18,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", borderBottom: `2px dashed ${INK}55`, paddingBottom: 14 }}>
              <HinglishText text="OCT 2026 PEAK" sizePx={24} variant="mono" weight={800} color={INK} />
              <HinglishText text="₹31.53L Cr" sizePx={24} variant="mono" weight={900} color={VERMILION} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <HinglishText text="MONTHLY TXNS" sizePx={26} variant="body" weight={700} color={INK} />
              <HinglishText text="25.47B" sizePx={30} variant="mono" weight={900} color={INK} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <HinglishText text="LIVE BANKS" sizePx={26} variant="body" weight={700} color={INK} />
              <HinglishText text="758" sizePx={30} variant="mono" weight={900} color={INK} />
            </div>
            <div
              style={{
                marginTop: 14,
                alignSelf: "center",
                padding: "14px 30px",
                border: `5px solid ${VERMILION}`,
                borderRadius: 12,
                transform: `scale(${(1.6 - Math.min(1, stamp) * 0.6).toFixed(3)}) rotate(-6deg)`,
                opacity: Math.min(1, stamp * 2),
              }}
            >
              <HinglishText text="HIDDEN BILL" sizePx={48} variant="display" weight={900} color={VERMILION} />
            </div>
          </div>
        </div>
        <BottomScrim />
      </AbsoluteFill>
    );
  }

  // ── 3. Frosted-Glass PSP Messaging Window (b005) ──────────────────────────────
  if (variant === "psp_glass_chat") {
    const enter = spring({ frame, fps, config: { damping: 16, stiffness: 130 } });
    const msg1 = spring({ frame: Math.max(0, frame - 6), fps, config: { damping: 14, stiffness: 160 } });
    const msg2 = spring({ frame: Math.max(0, frame - 20), fps, config: { damping: 14, stiffness: 160 } });
    const msg3 = spring({ frame: Math.max(0, frame - 34), fps, config: { damping: 14, stiffness: 160 } });
    return (
      <AbsoluteFill style={{ overflow: "hidden", perspective: 1300 }}>
        <SubtleGridBg frame={frame} tone={CYAN} />
        <ParticleField frame={frame} seed={beat.id} color={CYAN} count={18} rise={2.8} />
        <div style={{ position: "absolute", top: 96, left: 56 }}>
          <TopBadge label="PSP APP // MESSAGING LAYER" tone="cyan" frame={frame} fps={fps} />
        </div>
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", paddingBottom: 200 }}>
          <div
            style={{
              width: 470,
              height: 820,
              borderRadius: 54,
              background: "linear-gradient(155deg, rgba(255,255,255,0.16) 0%, rgba(15,23,42,0.58) 100%)",
              border: `2.5px solid rgba(34,211,238,0.65)`,
              boxShadow: "0 40px 100px rgba(0,0,0,0.65), inset 0 0 40px rgba(34,211,238,0.16)",
              transform: `rotateY(${interpolate(p, [0, 1], [-18, -6], clampOpt).toFixed(2)}deg) rotateX(6deg) scale(${(0.9 + enter * 0.1).toFixed(3)})`,
              padding: "46px 28px",
              display: "flex",
              flexDirection: "column",
              gap: 24,
            }}
          >
            <div style={{ width: 120, height: 12, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.22)", alignSelf: "center" }} />
            <div
              style={{
                padding: "20px 24px",
                borderRadius: 20,
                backgroundColor: "rgba(34,211,238,0.18)",
                border: `1.5px solid ${CYAN}`,
                transform: `translate3d(${((1 - msg1) * -60).toFixed(1)}px, 0, 0)`,
                opacity: Math.min(1, msg1 * 1.5),
              }}
            >
              <HinglishText text="INTENT: PAY ₹200" sizePx={26} variant="mono" weight={800} color="#F8FAFC" />
            </div>
            <div
              style={{
                alignSelf: "flex-end",
                padding: "20px 24px",
                borderRadius: 20,
                backgroundColor: "rgba(245,158,11,0.2)",
                border: `1.5px solid ${GOLD}`,
                transform: `translate3d(${((1 - msg2) * 80).toFixed(1)}px, 0, 0)`,
                opacity: Math.min(1, msg2 * 1.5),
              }}
            >
              <HinglishText text="ReqPay → NPCI SWITCH" sizePx={24} variant="mono" weight={800} color={GOLD} />
            </div>
            <div
              style={{
                padding: "24px",
                borderRadius: 20,
                backgroundColor: "rgba(16,185,129,0.2)",
                border: `1.5px solid ${EMERALD}`,
                transform: `translate3d(0, ${((1 - msg3) * 40).toFixed(1)}px, 0)`,
                opacity: Math.min(1, msg3 * 1.5),
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <HinglishText text="APP CASH HELD" sizePx={24} variant="mono" weight={800} color="#F8FAFC" />
              <HinglishText text="₹0" sizePx={36} variant="display" weight={900} color={EMERALD} />
            </div>
          </div>
        </div>
        <BottomScrim />
      </AbsoluteFill>
    );
  }

  // ── 4. Daylight Empty Vault Stamp (b006) ──────────────────────────────────────
  if (variant === "empty_vault_stamp") {
    const enter = spring({ frame, fps, config: { damping: 14, stiffness: 150 } });
    const slam = spring({ frame: Math.max(0, frame - 12), fps, config: { damping: 10, stiffness: 250 } });
    return (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <SubtleGridBg frame={frame} dark={false} />
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingBottom: 230, gap: 36 }}>
          <TopBadge label="PSP STORAGE AUDIT" tone="cream" frame={frame} fps={fps} />
          <div
            style={{
              width: 680,
              height: 400,
              borderRadius: 28,
              background: "linear-gradient(145deg, #E2E8F0 0%, #94A3B8 100%)",
              border: `4px solid ${INK}`,
              boxShadow: `14px 14px 0 ${INK}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transform: `scale(${(0.88 + enter * 0.12).toFixed(3)})`,
            }}
          >
            <div style={{ width: 580, height: 300, borderRadius: 18, backgroundColor: "#CBD5E1", boxShadow: "inset 0 18px 40px rgba(15,23,42,0.28)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12 }}>
              <HinglishText text="BALANCE IN APP VAULT" sizePx={24} variant="mono" weight={800} color="#334155" />
              <HinglishText text="₹0.00" sizePx={92} variant="display" weight={900} color={INK} />
            </div>
          </div>
          <div
            style={{
              padding: "16px 38px",
              border: `7px solid ${VERMILION}`,
              borderRadius: 14,
              backgroundColor: "rgba(255,255,255,0.86)",
              transform: `scale(${(1.7 - Math.min(1, slam) * 0.7).toFixed(3)}) rotate(-5deg)`,
              opacity: Math.min(1, slam * 2.2),
            }}
          >
            <HinglishText text="NO CASH HELD" sizePx={56} variant="display" weight={900} color={VERMILION} />
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  // ── 5. Dual Green-Tick Phones (b009) ──────────────────────────────────────────
  if (variant === "dual_green_tick") {
    const enter = spring({ frame, fps, config: { damping: 14, stiffness: 150 } });
    const tick = spring({ frame: Math.max(0, frame - 10), fps, config: { damping: 12, stiffness: 180 } });
    return (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <SubtleGridBg frame={frame} tone={EMERALD} />
        <div style={{ position: "absolute", top: 96, left: 56 }}>
          <TopBadge label="ILLUSION VS REALITY" tone="emerald" frame={frame} fps={fps} />
        </div>
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", gap: 54, paddingBottom: 220 }}>
          {["SENDER", "RECEIVER"].map((who, idx) => (
            <div
              key={who}
              style={{
                width: 340,
                height: 600,
                borderRadius: 42,
                backgroundColor: "#0F172A",
                border: `3px solid ${EMERALD}`,
                boxShadow: `0 24px 60px rgba(0,0,0,0.6), 0 0 36px ${EMERALD}30`,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 24,
                transform: `translate3d(${((1 - enter) * (idx === 0 ? -90 : 90)).toFixed(1)}px, 0, 0)`,
              }}
            >
              <div
                style={{
                  width: 118,
                  height: 118,
                  borderRadius: 999,
                  backgroundColor: EMERALD,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  transform: `scale(${Math.min(1.08, tick * 1.1).toFixed(3)})`,
                  boxShadow: `0 0 40px ${EMERALD}88`,
                }}
              >
                <svg width="64" height="64" viewBox="0 0 64 64">
                  <path d="M14 33 L27 46 L50 18" fill="none" stroke="#FFFFFF" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <HinglishText text={who} sizePx={24} variant="mono" weight={800} color="#94A3B8" />
              <HinglishText text={idx === 0 ? "SENT ✓" : "CREDITED ✓"} sizePx={34} variant="display" weight={900} color="#F8FAFC" />
            </div>
          ))}
        </div>
        <BottomScrim />
      </AbsoluteFill>
    );
  }

  // ── 6. 15.0s Precision Digital Countdown Clock (b012) ─────────────────────────
  if (variant === "timer_15s") {
    const secs = Math.max(0, 15.0 - p * 12.6);
    const circ = 2 * Math.PI * 240;
    const strokeOff = circ * (1 - secs / 15);
    const urgent = secs < 6 ? CRIMSON : CYAN;
    return (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <SubtleGridBg frame={frame} tone={urgent} />
        <ParticleField frame={frame} seed={beat.id} color={urgent} count={16} rise={1.8} />
        <div style={{ position: "absolute", top: 96, left: 56 }}>
          <TopBadge label="NPCI REQPAY TIMEOUT SLA" tone={secs < 6 ? "red" : "cyan"} frame={frame} fps={fps} />
        </div>
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", paddingBottom: 210 }}>
          <svg width="640" height="640" viewBox="0 0 640 640">
            <circle cx="320" cy="320" r="240" fill="rgba(6,11,22,0.7)" stroke="rgba(255,255,255,0.1)" strokeWidth="20" />
            <circle
              cx="320"
              cy="320"
              r="240"
              fill="none"
              stroke={urgent}
              strokeWidth="22"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={strokeOff}
              transform="rotate(-90 320 320)"
            />
            {Array.from({ length: 60 }).map((_, i) => {
              const a = (i / 60) * Math.PI * 2;
              const r1 = i % 5 === 0 ? 196 : 208;
              return (
                <line
                  key={i}
                  x1={320 + Math.cos(a) * r1}
                  y1={320 + Math.sin(a) * r1}
                  x2={320 + Math.cos(a) * 218}
                  y2={320 + Math.sin(a) * 218}
                  stroke={i % 5 === 0 ? "#F8FAFC" : "rgba(255,255,255,0.3)"}
                  strokeWidth={i % 5 === 0 ? 3.5 : 1.5}
                />
              );
            })}
          </svg>
          <div style={{ position: "absolute", display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
            <HinglishText text={`${secs.toFixed(1)}s`} sizePx={116} variant="mono" weight={900} color={urgent} />
            <HinglishText text="MAX DEBIT / CREDIT" sizePx={22} variant="mono" weight={700} color="#CBD5E1" />
          </div>
        </div>
        <BottomScrim />
      </AbsoluteFill>
    );
  }

  // ── 7. 10s Laser Barrier Reversal (b013) ──────────────────────────────────────
  if (variant === "laser_reversal_10s") {
    // Orb travels right 0->0.45, hits red wall, rebounds left 0.45->1.0
    const hit = 0.45;
    const xPos = p < hit ? interpolate(p, [0, hit], [150, 725], clampOpt) : interpolate(p, [hit, 1], [725, 160], clampOpt);
    const orbCol = p < hit ? CYAN : GOLD;
    const flash = p >= hit && p < hit + 0.14 ? 1 - (p - hit) / 0.14 : 0;
    return (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <SubtleGridBg frame={frame} tone={p < hit ? CYAN : CRIMSON} />
        <div style={{ position: "absolute", top: 96, left: 56 }}>
          <TopBadge label="AUTOMATED REVERSAL // 10s" tone="red" frame={frame} fps={fps} />
        </div>
        <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: "absolute", inset: 0 }}>
          <line x1="120" y1="860" x2="740" y2="860" stroke="rgba(255,255,255,0.16)" strokeWidth="6" strokeDasharray="16 14" />
          {/* Glowing vertical red laser barrier wall */}
          <rect x="740" y="540" width="22" height="640" rx="11" fill={CRIMSON} opacity={0.9 + flash * 0.1} />
          <rect x="720" y="540" width="62" height="640" rx="31" fill={CRIMSON} opacity={0.22 + flash * 0.4} />
          {/* Moving laser packet orb */}
          <circle cx={xPos} cy="860" r={42 + flash * 28} fill={orbCol} opacity={0.25 + flash * 0.35} />
          <circle cx={xPos} cy="860" r="24" fill="#FFFFFF" stroke={orbCol} strokeWidth="8" />
        </svg>
        <div style={{ position: "absolute", top: 1020, width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
          <HinglishText text={p < hit ? "SIGNAL BLOCKED" : "AUTO-REVERSED ←"} sizePx={54} variant="display" weight={900} color={p < hit ? CYAN : GOLD} />
          <HinglishText text="MAX 10 SECONDS REFUND TRIGGER" sizePx={24} variant="mono" weight={800} color="#CBD5E1" />
        </div>
        <BottomScrim />
      </AbsoluteFill>
    );
  }

  // ── 8. UPI Lite Elevated Bypass Flyover (b015) ────────────────────────────────
  if (variant === "upi_lite_bypass") {
    const enter = spring({ frame, fps, config: { damping: 16, stiffness: 130 } });
    return (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <SubtleGridBg frame={frame} tone={CYAN} />
        <div style={{ position: "absolute", top: 96, left: 56 }}>
          <TopBadge label="UPI LITE // ON-DEVICE WALLET" tone="cyan" frame={frame} fps={fps} />
        </div>
        <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: "absolute", inset: 0 }}>
          {/* Towering Core Bank skyscraper in background */}
          <rect x="640" y="420" width="290" height="780" rx="18" fill="#1E293B" stroke="rgba(255,255,255,0.2)" strokeWidth="3" />
          {Array.from({ length: 12 }).map((_, r) =>
            Array.from({ length: 4 }).map((__, c) => (
              <rect key={`${r}-${c}`} x={678 + c * 58} y={470 + r * 54} width="34" height="22" rx="4" fill={r % 3 === 0 ? `${GOLD}55` : "rgba(148,163,184,0.2)"} />
            )),
          )}
          {/* Glowing elevated bypass arc */}
          <path d="M 60 1060 C 260 680, 560 610, 1020 820" fill="none" stroke={CYAN} strokeWidth="26" strokeLinecap="round" opacity="0.22" />
          <path
            d="M 60 1060 C 260 680, 560 610, 1020 820"
            fill="none"
            stroke={CYAN}
            strokeWidth="8"
            strokeDasharray="34 22"
            strokeDashoffset={-frame * 11}
          />
          {/* Three fast micro-payment glowing orbs */}
          {[0, 0.33, 0.66].map((off, idx) => {
            const t = (p * 1.4 + off) % 1;
            const cx = 60 + 960 * t;
            const cy = 1060 - Math.sin(t * Math.PI) * 340 - 120 * t;
            return <circle key={idx} cx={cx} cy={cy} r="24" fill={idx === 1 ? GOLD : EMERALD} stroke="#FFFFFF" strokeWidth="5" />;
          })}
        </svg>
        <div style={{ position: "absolute", top: 530, left: 60, display: "flex", gap: 16, opacity: Math.min(1, enter * 1.4) }}>
          {["CHAI ₹15", "METRO ₹40", "SNACK ₹25"].map((tag) => (
            <div key={tag} style={{ padding: "12px 22px", borderRadius: 999, backgroundColor: "rgba(6,11,22,0.86)", border: `2px solid ${CYAN}` }}>
              <HinglishText text={tag} sizePx={24} variant="mono" weight={800} color="#F8FAFC" />
            </div>
          ))}
        </div>
        <div style={{ position: "absolute", top: 1090, right: 90, padding: "12px 24px", borderRadius: 12, backgroundColor: "rgba(239,68,68,0.2)", border: `2px solid ${CRIMSON}` }}>
          <HinglishText text="CORE BANK BYPASSED" sizePx={24} variant="mono" weight={800} color="#FCA5A5" />
        </div>
        <BottomScrim />
      </AbsoluteFill>
    );
  }

  // ── 9. Sculpted Gold Question Spotlight (b017) ────────────────────────────────
  if (variant === "question_gold") {
    const enter = spring({ frame, fps, config: { damping: 12, stiffness: 140 } });
    return (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <SubtleGridBg frame={frame} tone={GOLD} />
        <ParticleField frame={frame} seed={beat.id} color={GOLD} count={20} rise={1.6} />
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingBottom: 240, gap: 12 }}>
          <div
            style={{
              fontSize: 380,
              fontWeight: 900,
              lineHeight: 0.9,
              color: GOLD,
              textShadow: `0 0 80px ${GOLD}77, 0 20px 60px rgba(0,0,0,0.8)`,
              transform: `scale(${(0.75 + enter * 0.25).toFixed(3)}) rotate(${interpolate(p, [0, 1], [-4, 3], clampOpt).toFixed(2)}deg)`,
            }}
          >
            ?
          </div>
          <HinglishText text="SAWAL YEH HAI" sizePx={68} variant="display" weight={900} color="#F8FAFC" />
          <HinglishText text="ZERO-FEE INFRASTRUCTURE KA BILL?" sizePx={26} variant="mono" weight={700} color={GOLD} />
        </div>
        <BottomScrim />
      </AbsoluteFill>
    );
  }

  // ── 10. 3D Perspective Server Corridor ₹314 LAKH CR (b018) ───────────────────
  if (variant === "server_corridor_314") {
    const zoom = interpolate(p, [0, 1], [0.84, 1.18], { ...clampOpt, easing: Easing.out(Easing.cubic) });
    return (
      <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#050912" }}>
        <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: "absolute", inset: 0 }}>
          {Array.from({ length: 12 }).map((_, i) => {
            const z = ((i / 12) + p * 0.25) % 1;
            const spread = z * 540;
            const h = z * 1100;
            const yTop = 760 - h * 0.5;
            return (
              <g key={i} opacity={0.25 + z * 0.75}>
                <line x1={540 - spread} y1={yTop} x2={540 - spread} y2={yTop + h} stroke={CYAN} strokeWidth={1 + z * 4} />
                <line x1={540 + spread} y1={yTop} x2={540 + spread} y2={yTop + h} stroke={CYAN} strokeWidth={1 + z * 4} />
                <line x1={540 - spread} y1={yTop + h} x2={540 + spread} y2={yTop + h} stroke={GOLD} strokeWidth={0.8 + z * 2.5} opacity={0.45} />
              </g>
            );
          })}
        </svg>
        <ParticleField frame={frame} seed={beat.id} color={GOLD} count={18} rise={2.4} />
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingBottom: 220, gap: 16, transform: `scale(${zoom.toFixed(3)})` }}>
          <TopBadge label="FY 2025-26 TOTAL VOLUME" tone="gold" frame={frame} fps={fps} />
          <div style={{ textShadow: `0 0 60px ${GOLD}99, 0 10px 40px rgba(0,0,0,0.9)`, textAlign: "center" }}>
            <HinglishText text="₹314" sizePx={164} variant="display" weight={900} color={GOLD} />
            <div style={{ marginTop: -8 }}>
              <HinglishText text="LAKH CRORE" sizePx={64} variant="display" weight={900} color="#F8FAFC" />
            </div>
          </div>
          <HinglishText text="241.62 BILLION TRANSACTIONS" sizePx={26} variant="mono" weight={800} color={CYAN} />
        </div>
        <BottomScrim />
      </AbsoluteFill>
    );
  }

  // ── 11. Glowing 96% vs 4% 3D-Shaded Donut Chart (b021) ────────────────────────
  if (variant === "donut_96_4") {
    const r = 215;
    const c = 2 * Math.PI * r;
    const drawP = interpolate(frame, [2, Math.min(34, beatFrames * 0.6)], [0, 1], { ...clampOpt, easing: Easing.out(Easing.cubic) });
    const freeLen = c * 0.96 * drawP;
    const mdrLen = c * 0.04 * drawP;
    return (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <SubtleGridBg frame={frame} tone={EMERALD} />
        <div style={{ position: "absolute", top: 96, left: 56 }}>
          <TopBadge label="THE 2026 REALITY CHECK" tone="emerald" frame={frame} fps={fps} />
        </div>
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingBottom: 230, gap: 38 }}>
          <div style={{ position: "relative", width: 580, height: 580, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="580" height="580" viewBox="0 0 580 580">
              <defs>
                <filter id="gGreen"><feGaussianBlur stdDeviation="10" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
              </defs>
              {/* Depth shadow ring */}
              <circle cx="290" cy="306" r={r} fill="none" stroke="rgba(0,0,0,0.6)" strokeWidth="76" />
              <circle cx="290" cy="290" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="74" />
              <circle
                cx="290"
                cy="290"
                r={r}
                fill="none"
                stroke={EMERALD}
                strokeWidth="74"
                strokeDasharray={`${freeLen} ${c}`}
                transform="rotate(-90 290 290)"
                filter="url(#gGreen)"
              />
              <circle
                cx="290"
                cy="290"
                r={r + 8}
                fill="none"
                stroke={GOLD}
                strokeWidth="78"
                strokeDasharray={`${mdrLen} ${c}`}
                strokeDashoffset={-freeLen}
                transform="rotate(-90 290 290)"
              />
            </svg>
            <div style={{ position: "absolute", display: "flex", flexDirection: "column", alignItems: "center" }}>
              <HinglishText text="96%" sizePx={116} variant="display" weight={900} color={EMERALD} />
              <HinglishText text="₹0 FEE" sizePx={36} variant="mono" weight={900} color="#F8FAFC" />
            </div>
          </div>
          <div style={{ display: "flex", gap: 22 }}>
            <div style={{ padding: "14px 24px", borderRadius: 14, backgroundColor: "rgba(16,185,129,0.16)", border: `2px solid ${EMERALD}` }}>
              <HinglishText text="P2P + ≤₹2K: FREE" sizePx={24} variant="mono" weight={800} color={EMERALD} />
            </div>
            <div style={{ padding: "14px 24px", borderRadius: 14, backgroundColor: "rgba(245,158,11,0.16)", border: `2px solid ${GOLD}` }}>
              <HinglishText text="4%: 0.4% MDR" sizePx={24} variant="mono" weight={800} color={GOLD} />
            </div>
          </div>
        </div>
        <BottomScrim />
      </AbsoluteFill>
    );
  }

  // ── 12. Golden 5% MDR Fund Splitting River (b022) ─────────────────────────────
  if (variant === "mdr_fund_river") {
    const enter = spring({ frame, fps, config: { damping: 14, stiffness: 150 } });
    return (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <SubtleGridBg frame={frame} tone={GOLD} />
        <ParticleField frame={frame} seed={beat.id} color={GOLD} count={22} rise={-2.5} />
        <div style={{ position: "absolute", top: 96, left: 56 }}>
          <TopBadge label="UPI VYAPAAR SAKSHAM SCHEME" tone="gold" frame={frame} fps={fps} />
        </div>
        <div style={{ position: "absolute", top: 240, width: "100%", display: "flex", justifyContent: "center" }}>
          <div style={{ padding: "22px 44px", borderRadius: 20, backgroundColor: "rgba(245,158,11,0.18)", border: `3px solid ${GOLD}`, boxShadow: `0 0 46px ${GOLD}44` }}>
            <HinglishText text="5% MDR POOL" sizePx={64} variant="display" weight={900} color={GOLD} />
          </div>
        </div>
        <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: "absolute", inset: 0 }}>
          <path d="M 540 390 C 540 620, 290 620, 290 830" fill="none" stroke={GOLD} strokeWidth="20" opacity="0.25" />
          <path d="M 540 390 C 540 620, 790 620, 790 830" fill="none" stroke={GOLD} strokeWidth="20" opacity="0.25" />
          <path d="M 540 390 C 540 620, 290 620, 290 830" fill="none" stroke={GOLD} strokeWidth="8" strokeDasharray="24 18" strokeDashoffset={-frame * 9} />
          <path d="M 540 390 C 540 620, 790 620, 790 830" fill="none" stroke={CYAN} strokeWidth="8" strokeDasharray="24 18" strokeDashoffset={-frame * 9} />
        </svg>
        <div style={{ position: "absolute", top: 830, left: 70, right: 70, display: "flex", gap: 36, justifyContent: "center", transform: `translate3d(0, ${((1 - enter) * 60).toFixed(1)}px, 0)` }}>
          {[
            { title: "TIER-3 QR", price: "₹300", sub: "PHYSICAL STAND", col: GOLD },
            { title: "SOUNDBOX", price: "₹750", sub: "MERCHANT ALERT", col: CYAN },
          ].map((c) => (
            <div
              key={c.title}
              style={{
                flex: 1,
                padding: "44px 24px",
                borderRadius: 26,
                backgroundColor: "rgba(15,23,42,0.92)",
                border: `3px solid ${c.col}`,
                boxShadow: `0 24px 60px rgba(0,0,0,0.6), 0 0 36px ${c.col}33`,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 14,
              }}
            >
              <HinglishText text={c.title} sizePx={30} variant="mono" weight={800} color="#F8FAFC" />
              <HinglishText text={c.price} sizePx={86} variant="display" weight={900} color={c.col} />
              <HinglishText text={c.sub} sizePx={20} variant="mono" weight={700} color="#94A3B8" />
            </div>
          ))}
        </div>
        <BottomScrim />
      </AbsoluteFill>
    );
  }

  // ── 13. Phone Green Checkmark Facing Vault Hall (b023) ────────────────────────
  if (variant === "green_tick_vault_hall") {
    const push = interpolate(p, [0, 1], [0.94, 1.08], clampOpt);
    return (
      <AbsoluteFill style={{ overflow: "hidden", background: "radial-gradient(circle at 50% 24%, #3B2F12 0%, #0D1526 48%, #04070D 100%)" }}>
        {/* Pillars & glowing golden vault doorway in distance */}
        <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: "absolute", inset: 0, transform: `scale(${push.toFixed(3)})` }}>
          <polygon points="410,330 670,330 780,1080 300,1080" fill={GOLD} opacity="0.16" />
          <rect x="380" y="340" width="320" height="440" rx="18" fill="#1E293B" stroke={GOLD} strokeWidth="6" />
          <rect x="420" y="390" width="240" height="340" rx="10" fill={GOLD} opacity="0.28" />
          {[140, 260, 820, 940].map((x) => (
            <rect key={x} x={x} y="160" width="44" height="960" fill="#0F172A" stroke="rgba(245,158,11,0.18)" strokeWidth="2" />
          ))}
        </svg>
        {/* Foreground phone displaying glowing emerald checkmark */}
        <div style={{ position: "absolute", top: 690, width: "100%", display: "flex", justifyContent: "center" }}>
          <div
            style={{
              width: 390,
              height: 540,
              borderRadius: 48,
              backgroundColor: "#0B1120",
              border: `4px solid ${EMERALD}`,
              boxShadow: `0 30px 90px rgba(0,0,0,0.8), 0 0 44px ${EMERALD}44`,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 24,
            }}
          >
            <div style={{ width: 140, height: 140, borderRadius: 999, backgroundColor: EMERALD, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 0 48px ${EMERALD}88` }}>
              <svg width="78" height="78" viewBox="0 0 64 64">
                <path d="M14 33 L27 46 L50 18" fill="none" stroke="#FFFFFF" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <HinglishText text="PAYMENT SUCCESS" sizePx={28} variant="mono" weight={900} color={EMERALD} />
          </div>
        </div>
        <div style={{ position: "absolute", top: 185, width: "100%", textAlign: "center" }}>
          <HinglishText text="RBI MASTER LEDGER" sizePx={40} variant="display" weight={900} color={GOLD} />
        </div>
        <BottomScrim />
      </AbsoluteFill>
    );
  }

  // ── 14. RBI Finale Title Card (b024) ──────────────────────────────────────────
  const enter = spring({ frame, fps, config: { damping: 16, stiffness: 120 } });
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: "radial-gradient(circle at 50% 42%, #1E293B 0%, #09101E 54%, #04070D 100%)" }}>
      <ParticleField frame={frame} seed={beat.id} color={GOLD} count={20} rise={1.4} />
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingBottom: 220, gap: 24, opacity: Math.min(1, enter * 1.4), transform: `scale(${(0.92 + enter * 0.08).toFixed(3)})` }}>
        <TopBadge label="DEFERRED NET SETTLEMENT // RBI" tone="gold" frame={frame} fps={fps} />
        <div style={{ textAlign: "center", padding: "0 48px" }}>
          <HinglishText text="THE SECRET BILL" sizePx={82} variant="display" weight={900} color="#F8FAFC" />
          <div style={{ marginTop: 4 }}>
            <HinglishText text="OF UPI" sizePx={96} variant="display" weight={900} color={GOLD} />
          </div>
        </div>
        <div style={{ width: 220, height: 4, backgroundColor: CYAN, boxShadow: `0 0 18px ${CYAN}` }} />
        <HinglishText text="25.47B/MO · 763 BANKS · ₹314L CR/YR" sizePx={22} variant="mono" weight={800} color="#CBD5E1" />
      </div>
      <BottomScrim />
    </AbsoluteFill>
  );
};
