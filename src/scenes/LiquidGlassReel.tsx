import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import {
  DynamicReflowStack,
  FrostedGlassCard,
  GLASS_EASE,
  GLASS_SKINS,
  GlassCursorThread,
  GlassDepthCanvas,
  LiquidGlassSurface,
  MonotonicCounter,
  ProgressiveBlur4,
  glassIdleMotion,
  seededFloat,
  squirclePath,
  type GlassSkin,
  type GlassSkinId,
} from "../core/LiquidGlassKit";
import { GLASS_SETTLE, evaluateSpringAtTime } from "../core/liquidWaveTransition";
import { mixOklch } from "../core/oklchColor";
import type { SceneModuleProps } from "./sceneTypes";

export const GLASS_PRESET_IDS = [
  "glass_hook_radar",
  "glass_search_typewriter",
  "glass_frosted_folder_fan",
  "glass_orbital_pills",
  "glass_light_interrupt",
  "glass_metric_sparkline",
  "glass_timeline_waveform",
  "glass_orbit_6cards",
  "glass_export_confetti_morph",
  "glass_play_orb_loop_cta",
] as const;

export type GlassPresetId = (typeof GLASS_PRESET_IDS)[number];

function resolveGlassSkin(beat: SceneModuleProps["beat"]): GlassSkin {
  const candidate = String(beat.visualData?.cinematicVariant || "").trim() as GlassSkinId;
  if (candidate && candidate in GLASS_SKINS) {
    return GLASS_SKINS[candidate];
  }
  const tone = beat.visualData?.accentTone;
  if (tone === "emerald") return GLASS_SKINS.emerald_obsidian;
  if (tone === "gold") return GLASS_SKINS.noir_volt_product;
  if (tone === "red") return GLASS_SKINS.violet_flashbang_saas;
  if (tone === "cream") return GLASS_SKINS.midnight_ice_polarity;
  return GLASS_SKINS.abyss_teal_prism;
}

function getSafePad(isVertical: boolean): string {
  // Matches config/LIQUID_GLASS_SYSTEM.json safeZones (top 15% / bottom 20% on 9:16; 6%/10% on 16:9).
  return isVertical ? "288px 56px 384px" : "68px 88px 112px";
}

function extractLabels(beat: SceneModuleProps["beat"], fallback: string[]): string[] {
  const items = beat.visualData?.items || [];
  if (items.length > 0) {
    return items.slice(0, 6).map((it) => String(it.label || "").trim()).filter(Boolean);
  }
  return fallback;
}

/**
 * 10 Composable Liquid & Frosted Glass Reel Presets synthesized from V01–V08 forensics.
 * Dispatched from `GsapMotionStage.tsx` when `visualData.gsapPreset` starts with `glass_`.
 */
export const LiquidGlassReel: React.FC<SceneModuleProps> = ({ beat }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const beatFrames = Math.max(24, Math.round(beat.durationSec * fps));
  const t = frame / Math.max(1, fps);
  const skin = resolveGlassSkin(beat);
  const preset = (beat.visualData?.gsapPreset || "glass_hook_radar") as GlassPresetId;
  const isLightMode = preset === "glass_light_interrupt";

  const headline = beat.typography?.headline || beat.visualData?.caption || "LIQUID GLASS SYSTEM";
  const subline = beat.typography?.subline || beat.narration || "Smooth frosted optics, zero flicker.";
  const statLabel = beat.visualData?.statLabel || "RETENTION";
  const statValue = beat.visualData?.statValue || "+84%";
  const odoTarget = beat.visualData?.odometerTarget ?? 94.6;
  const odoPrefix = beat.visualData?.odometerPrefix ?? "";
  const odoSuffix = beat.visualData?.odometerSuffix ?? "%";
  const odoDecimals = beat.visualData?.odometerDecimals ?? 1;

  const enterP = evaluateSpringAtTime(0, 1, GLASS_SETTLE, t);
  const idle = glassIdleMotion(frame, fps, 1.3, 5);
  const pad = getSafePad(isVertical);

  const renderInner = (): React.ReactNode => {
    switch (preset) {
      case "glass_hook_radar": {
        const ringSize = isVertical ? 410 : 340;
        const badges = extractLabels(beat, ["OPTICS", "MOTION", "DEPTH"]);
        return (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: isVertical ? 44 : 28 }}>
            <div style={{ position: "relative", width: ringSize, height: ringSize, display: "flex", alignItems: "center", justifyContent: "center", ...idle }}>
              <svg width={ringSize} height={ringSize} viewBox="0 0 200 200" style={{ position: "absolute", inset: 0 }}>
                <circle cx={100} cy={100} r={88} fill="none" stroke={`${skin.accentPrimary}28`} strokeWidth={1.5} strokeDasharray="6 6" />
                <circle
                  cx={100}
                  cy={100}
                  r={72}
                  fill="none"
                  stroke={skin.accentPrimary}
                  strokeWidth={2.4}
                  strokeDasharray="110 340"
                  transform={`rotate(${(t * 95).toFixed(1)} 100 100)`}
                />
                <circle
                  cx={100}
                  cy={100}
                  r={58}
                  fill="none"
                  stroke={skin.accentSecondary}
                  strokeWidth={1.6}
                  strokeDasharray="70 290"
                  transform={`rotate(${(-t * 60).toFixed(1)} 100 100)`}
                />
              </svg>
              <LiquidGlassSurface
                skin={skin}
                borderRadiusPx={ringSize}
                padding="34px 36px"
                style={{
                  width: ringSize * 0.68,
                  height: ringSize * 0.68,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  textAlign: "center",
                  transform: `scale(${(0.84 + enterP * 0.16).toFixed(4)})`,
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                  <HinglishText text={statValue} sizePx={isVertical ? 54 : 44} variant="display" weight={900} color={skin.accentPrimary} />
                  <HinglishText text={statLabel} sizePx={isVertical ? 20 : 16} variant="mono" weight={800} color={skin.inkMuted} />
                </div>
              </LiquidGlassSurface>
              {badges.slice(0, 3).map((lbl, idx) => {
                const ang = (idx * 120 + t * 22) * (Math.PI / 180);
                const rad = ringSize * 0.49;
                const bx = ringSize / 2 + Math.cos(ang) * rad - 56;
                const by = ringSize / 2 + Math.sin(ang) * rad - 20;
                return (
                  <div
                    key={lbl}
                    style={{
                      position: "absolute",
                      left: bx,
                      top: by,
                      width: 112,
                      padding: "8px 10px",
                      borderRadius: 999,
                      background: "rgba(6,22,30,0.88)",
                      border: `1.2px solid ${idx === 0 ? skin.accentPrimary : idx === 1 ? skin.accentSecondary : skin.accentTertiary}`,
                      boxShadow: `0 0 14px ${skin.accentPrimary}33`,
                      textAlign: "center",
                    }}
                  >
                    <HinglishText text={lbl.slice(0, 10)} sizePx={15} variant="mono" weight={800} color={skin.inkPrimary} />
                  </div>
                );
              })}
            </div>
            <div style={{ textAlign: "center", maxWidth: isVertical ? "92%" : "70%", transform: `translate3d(0, ${((1 - enterP) * 28).toFixed(1)}px, 0)` }}>
              <HinglishText text={headline} sizePx={isVertical ? 60 : 54} variant="display" weight={900} color={skin.inkPrimary} />
            </div>
          </div>
        );
      }

      case "glass_search_typewriter": {
        const chars = Math.max(1, Math.round(interpolate(frame, [8, Math.min(48, beatFrames - 10)], [0, headline.length], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })));
        const typed = headline.slice(0, chars);
        const caretOn = Math.floor(frame / 10) % 2 === 0 || chars < headline.length;
        const pills = extractLabels(beat, ["LIQUID", "FROSTED", "OKLCH"]);
        return (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 28 }}>
            <div style={{ position: "relative", ...idle }}>
              <LiquidGlassSurface skin={skin} borderRadiusPx={999} padding={isVertical ? "28px 36px" : "24px 36px"}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 20 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: "50%",
                        background: `${skin.accentPrimary}22`,
                        border: `2px solid ${skin.accentPrimary}`,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <HinglishText text="⌕" sizePx={24} variant="display" weight={900} color={skin.accentPrimary} />
                    </div>
                    <HinglishText
                      text={`${typed}${caretOn ? "|" : " "}`}
                      sizePx={isVertical ? 36 : 34}
                      variant="display"
                      weight={800}
                      color={skin.inkPrimary}
                    />
                  </div>
                  <div
                    style={{
                      padding: "10px 22px",
                      borderRadius: 999,
                      background: `linear-gradient(135deg, ${skin.accentPrimary} 0%, ${skin.accentSecondary} 100%)`,
                      flexShrink: 0,
                    }}
                  >
                    <HinglishText text="GO" sizePx={20} variant="mono" weight={900} color="#02171A" />
                  </div>
                </div>
              </LiquidGlassSurface>
              <GlassCursorThread
                from={{ x: isVertical ? 140 : 220, y: 180 }}
                to={{ x: isVertical ? width - 210 : width - 260, y: isVertical ? 54 : 50 }}
                accentHex={skin.accentPrimary}
                clickFrame={Math.min(38, beatFrames - 12)}
              />
            </div>
            <DynamicReflowStack
              staggerFrames={11}
              gapPx={14}
              items={pills.slice(0, 3).map((txt, idx) => (
                <FrostedGlassCard key={txt} skin={skin} borderRadiusPx={22} padding="18px 26px">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <HinglishText text={txt} sizePx={isVertical ? 28 : 24} variant="display" weight={800} color={skin.inkPrimary} />
                    <HinglishText
                      text={`0${idx + 1}`}
                      sizePx={20}
                      variant="mono"
                      weight={800}
                      color={idx === 0 ? skin.accentPrimary : idx === 1 ? skin.accentSecondary : skin.accentTertiary}
                    />
                  </div>
                </FrostedGlassCard>
              ))}
            />
          </div>
        );
      }

      case "glass_frosted_folder_fan": {
        const cards = extractLabels(beat, ["REVENUE", "REACH", "SAVES"]);
        const sq = squirclePath(isVertical ? 420 : 380, 260, 44);
        return (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 36 }}>
            <HinglishText text={headline} sizePx={isVertical ? 50 : 44} variant="display" weight={900} color={skin.inkPrimary} />
            <div style={{ position: "relative", width: isVertical ? 460 : 520, height: 390, display: "flex", alignItems: "center", justifyContent: "center", ...idle }}>
              {cards.slice(0, 3).map((lbl, idx) => {
                const fan = interpolate(frame, [6 + idx * 5, 28 + idx * 5], [0, 1], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
                const rot = (idx - 1) * 14 * fan;
                const ty = (-95 + idx * 14) * fan - 10;
                const tx = (idx - 1) * 90 * fan;
                return (
                  <div
                    key={lbl}
                    style={{
                      position: "absolute",
                      width: isVertical ? 260 : 280,
                      height: 170,
                      transform: `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg)`,
                    }}
                  >
                    <FrostedGlassCard skin={skin} borderRadiusPx={22} padding="20px 22px" style={{ height: "100%" }}>
                      <HinglishText text={lbl} sizePx={22} variant="mono" weight={900} color={skin.accentPrimary} />
                      <div style={{ marginTop: 18, height: 10, width: `${55 + idx * 15}%`, borderRadius: 99, background: `linear-gradient(90deg, ${skin.accentPrimary}, ${skin.accentSecondary})` }} />
                      <div style={{ marginTop: 12, height: 8, width: "42%", borderRadius: 99, background: "rgba(255,255,255,0.22)" }} />
                    </FrostedGlassCard>
                  </div>
                );
              })}
              {/* Front frosted squircle folder lip */}
              <svg width={isVertical ? 420 : 380} height={260} style={{ position: "absolute", bottom: 0, filter: "drop-shadow(0 28px 50px rgba(0,0,0,0.58))" }}>
                <path d={sq} fill="rgba(255,255,255,0.11)" stroke="rgba(255,255,255,0.34)" strokeWidth={1.8} />
                <text x={32} y={208} fill={skin.inkPrimary} fontSize={28} fontWeight={900} fontFamily="Inter, sans-serif">
                  {statValue}
                </text>
                <text x={32} y={236} fill={skin.accentPrimary} fontSize={16} fontWeight={800} fontFamily="monospace">
                  {statLabel}
                </text>
              </svg>
            </div>
          </div>
        );
      }

      case "glass_orbital_pills": {
        const pills = extractLabels(beat, ["HOOK", "GLASS", "AUDIO", "EASE", "DEPTH", "LOOP"]);
        const rx = isVertical ? 320 : 390;
        const ry = isVertical ? 230 : 170;
        return (
          <div style={{ flex: 1, position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <LiquidGlassSurface skin={skin} borderRadiusPx={34} padding="36px 40px" style={{ zIndex: 3, maxWidth: isVertical ? 540 : 480, textAlign: "center", ...idle }}>
              <HinglishText text={statLabel} sizePx={18} variant="mono" weight={800} color={skin.accentPrimary} />
              <div style={{ marginTop: 10 }}>
                <HinglishText text={headline} sizePx={isVertical ? 46 : 40} variant="display" weight={900} color={skin.inkPrimary} />
              </div>
            </LiquidGlassSurface>
            {pills.slice(0, 6).map((lbl, idx) => {
              const ang = ((idx / 6) * Math.PI * 2) + t * 0.45;
              const x = Math.cos(ang) * rx;
              const y = Math.sin(ang) * ry;
              const depth = (Math.sin(ang) + 1) * 0.5;
              return (
                <div
                  key={lbl}
                  style={{
                    position: "absolute",
                    zIndex: depth > 0.5 ? 4 : 1,
                    opacity: 0.55 + depth * 0.45,
                    transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${(0.84 + depth * 0.24).toFixed(3)})`,
                  }}
                >
                  <FrostedGlassCard skin={skin} borderRadiusPx={999} padding="12px 24px">
                    <HinglishText text={lbl} sizePx={isVertical ? 22 : 18} variant="mono" weight={900} color={idx % 2 === 0 ? skin.accentPrimary : skin.accentTertiary} />
                  </FrostedGlassCard>
                </div>
              );
            })}
          </div>
        );
      }

      case "glass_light_interrupt": {
        const wipeP = interpolate(frame, [0, 14], [0, 1], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        const progressFill = interpolate(frame, [8, beatFrames - 10], [0.12, 0.94], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        return (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 34 }}>
            <div
              style={{
                display: "inline-flex",
                alignSelf: "flex-start",
                padding: "10px 22px",
                borderRadius: 999,
                backgroundColor: skin.interruptAccent,
                transform: `translate3d(${((1 - wipeP) * -120).toFixed(1)}px, 0, 0)`,
              }}
            >
              <HinglishText text={statLabel} sizePx={20} variant="mono" weight={900} color={skin.inkOnLight} />
            </div>
            <FrostedGlassCard skin={skin} lightMode borderRadiusPx={34} padding={isVertical ? 40 : 48} style={idle}>
              <HinglishText text={headline} sizePx={isVertical ? 58 : 52} variant="display" weight={900} color={skin.inkOnLight} />
              <div style={{ marginTop: 18 }}>
                <HinglishText text={subline.slice(0, 96)} sizePx={isVertical ? 28 : 24} variant="editorial" weight={600} color="rgba(13,19,33,0.72)" />
              </div>
              <div style={{ marginTop: 32, height: 18, borderRadius: 999, backgroundColor: "rgba(13,19,33,0.09)", overflow: "hidden" }}>
                <div
                  style={{
                    height: "100%",
                    width: `${Math.round(progressFill * 100)}%`,
                    borderRadius: 999,
                    background: `linear-gradient(90deg, ${skin.accentPrimary} 0%, ${skin.accentSecondary} 100%)`,
                  }}
                />
              </div>
            </FrostedGlassCard>
          </div>
        );
      }

      case "glass_metric_sparkline": {
        const sparkPts = (beat.visualData?.items || []).map((it) => Number(it.value || 0)).filter((n) => Number.isFinite(n));
        const series = sparkPts.length >= 3 ? sparkPts : [18, 26, 23, 39, 52, 64, 88];
        const maxV = Math.max(...series, 1);
        const minV = Math.min(...series, 0);
        const span = Math.max(1, maxV - minV);
        const sw = isVertical ? 820 : 1080;
        const sh = 240;
        const coords = series.map((v, i) => ({
          x: (i / Math.max(1, series.length - 1)) * (sw - 40) + 20,
          y: sh - 24 - ((v - minV) / span) * (sh - 56),
        }));
        const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
        const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${sh - 8} L ${coords[0].x.toFixed(1)} ${sh - 8} Z`;
        const drawP = interpolate(frame, [6, Math.min(48, beatFrames - 8)], [0, 1], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        const lastPt = coords[coords.length - 1];
        return (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 28 }}>
            <LiquidGlassSurface skin={skin} borderRadiusPx={38} padding={isVertical ? "40px 36px" : "36px 46px"} style={idle}>
              <HinglishText text={statLabel} sizePx={20} variant="mono" weight={800} color={skin.accentPrimary} />
              <div style={{ marginTop: 10, display: "flex", alignItems: "baseline", gap: 18 }}>
                <MonotonicCounter
                  target={odoTarget}
                  decimals={odoDecimals}
                  prefix={odoPrefix}
                  suffix={odoSuffix}
                  color={skin.inkPrimary}
                  fontSizePx={isVertical ? 96 : 86}
                  durationFrames={Math.min(44, beatFrames - 10)}
                />
              </div>
              <div style={{ marginTop: 10 }}>
                <HinglishText text={headline} sizePx={isVertical ? 32 : 28} variant="display" weight={700} color={skin.inkMuted} />
              </div>
              <svg width="100%" viewBox={`0 0 ${sw} ${sh}`} style={{ marginTop: 26, overflow: "visible" }}>
                <defs>
                  <linearGradient id={`lg-area-${beat.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={skin.accentPrimary} stopOpacity={0.38} />
                    <stop offset="100%" stopColor={skin.accentPrimary} stopOpacity={0.0} />
                  </linearGradient>
                  <clipPath id={`lg-clip-${beat.id}`}>
                    <rect x={0} y={0} width={sw * drawP} height={sh} />
                  </clipPath>
                </defs>
                <g clipPath={`url(#lg-clip-${beat.id})`}>
                  <path d={areaPath} fill={`url(#lg-area-${beat.id})`} />
                  <path d={linePath} fill="none" stroke={skin.accentPrimary} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
                </g>
                {drawP > 0.92 && (
                  <circle cx={lastPt.x} cy={lastPt.y} r={10} fill={skin.accentPrimary} stroke="#FFFFFF" strokeWidth={3} />
                )}
              </svg>
            </LiquidGlassSurface>
          </div>
        );
      }

      case "glass_timeline_waveform": {
        const bars = 38;
        const playheadPct = interpolate(frame, [4, beatFrames - 6], [6, 94], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        return (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 26 }}>
            <HinglishText text={headline} sizePx={isVertical ? 48 : 42} variant="display" weight={900} color={skin.inkPrimary} />
            <FrostedGlassCard skin={skin} borderRadiusPx={30} padding={32} style={{ position: "relative", ...idle }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 180, gap: 6 }}>
                {Array.from({ length: bars }, (_, i) => {
                  const base = 0.22 + seededFloat(i * 17 + 5) * 0.72;
                  const pulse = 0.72 + Math.sin(t * 7.5 + i * 0.55) * 0.28;
                  const active = (i / bars) * 100 <= playheadPct;
                  return (
                    <div
                      key={i}
                      style={{
                        flex: 1,
                        height: `${Math.round(base * pulse * 100)}%`,
                        borderRadius: 99,
                        background: active
                          ? mixOklch(skin.accentPrimary, skin.accentSecondary, i / bars)
                          : "rgba(255,255,255,0.16)",
                      }}
                    />
                  );
                })}
              </div>
              <div
                style={{
                  position: "absolute",
                  top: 22,
                  bottom: 22,
                  left: `${playheadPct.toFixed(2)}%`,
                  width: 3,
                  backgroundColor: skin.inkPrimary,
                  boxShadow: `0 0 14px ${skin.accentPrimary}`,
                }}
              />
            </FrostedGlassCard>
          </div>
        );
      }

      case "glass_orbit_6cards": {
        const cards = extractLabels(beat, ["HOOK", "GLASS", "COLOR", "MOTION", "AUDIO", "LOOP"]);
        const rx = isVertical ? 310 : 410;
        const ry = isVertical ? 260 : 190;
        return (
          <div style={{ flex: 1, position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ zIndex: 4, textAlign: "center", maxWidth: isVertical ? 460 : 420, ...idle }}>
              <HinglishText text={headline} sizePx={isVertical ? 48 : 42} variant="display" weight={900} color={skin.inkPrimary} />
            </div>
            {cards.slice(0, 6).map((lbl, idx) => {
              const ang = ((idx / 6) * Math.PI * 2) + t * 0.38;
              const x = Math.cos(ang) * rx;
              const y = Math.sin(ang) * ry;
              const depth = (Math.sin(ang) + 1) * 0.5;
              return (
                <div
                  key={lbl}
                  style={{
                    position: "absolute",
                    zIndex: depth > 0.55 ? 5 : 2,
                    width: isVertical ? 196 : 210,
                    opacity: 0.52 + depth * 0.48,
                    transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${(0.82 + depth * 0.25).toFixed(3)})`,
                  }}
                >
                  <FrostedGlassCard skin={skin} borderRadiusPx={22} padding="18px 20px">
                    <HinglishText text={`0${idx + 1}`} sizePx={16} variant="mono" weight={900} color={skin.accentPrimary} />
                    <div style={{ marginTop: 6 }}>
                      <HinglishText text={lbl} sizePx={22} variant="display" weight={800} color={skin.inkPrimary} />
                    </div>
                  </FrostedGlassCard>
                </div>
              );
            })}
          </div>
        );
      }

      case "glass_export_confetti_morph": {
        const done = frame >= Math.round(beatFrames * 0.45);
        const burstP = interpolate(frame, [Math.round(beatFrames * 0.45), beatFrames], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        const fillP = interpolate(frame, [4, Math.round(beatFrames * 0.44)], [0.08, 1], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        return (
          <div style={{ flex: 1, position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
            {done &&
              Array.from({ length: 18 }, (_, i) => {
                const a = (i / 18) * Math.PI * 2 + 0.3;
                const dist = 70 + burstP * (180 + seededFloat(i * 11) * 140);
                const cx = Math.cos(a) * dist;
                const cy = Math.sin(a) * dist + burstP * burstP * 60;
                const cHex = i % 3 === 0 ? skin.accentPrimary : i % 3 === 1 ? skin.accentSecondary : skin.accentTertiary;
                return (
                  <div
                    key={i}
                    style={{
                      position: "absolute",
                      width: 14,
                      height: 14,
                      borderRadius: i % 2 === 0 ? 4 : "50%",
                      backgroundColor: cHex,
                      opacity: Math.max(0, 1 - burstP),
                      transform: `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) rotate(${(burstP * 260 + i * 24).toFixed(0)}deg)`,
                    }}
                  />
                );
              })}
            <LiquidGlassSurface skin={skin} borderRadiusPx={999} padding={done ? "26px 52px" : "24px 44px"} style={idle}>
              <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: "50%",
                    backgroundColor: done ? skin.positiveBadge : `${skin.accentPrimary}22`,
                    border: `2px solid ${done ? skin.positiveBadge : skin.accentPrimary}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <HinglishText text={done ? "✓" : "↑"} sizePx={26} variant="display" weight={900} color={done ? "#02171A" : skin.accentPrimary} />
                </div>
                <HinglishText text={done ? statValue : headline} sizePx={isVertical ? 38 : 34} variant="display" weight={900} color={skin.inkPrimary} />
              </div>
              {!done && (
                <div style={{ marginTop: 14, height: 8, width: isVertical ? 340 : 380, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.12)", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${Math.round(fillP * 100)}%`, background: `linear-gradient(90deg, ${skin.accentPrimary}, ${skin.accentSecondary})` }} />
                </div>
              )}
            </LiquidGlassSurface>
          </div>
        );
      }

      case "glass_play_orb_loop_cta": {
        const orbSize = isVertical ? 260 : 220;
        const pulse = 1 + Math.sin(t * 2.0 * Math.PI) * 0.04;
        return (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 38 }}>
            <LiquidGlassSurface
              skin={skin}
              borderRadiusPx={orbSize}
              padding={0}
              style={{
                width: orbSize,
                height: orbSize,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transform: `scale(${pulse.toFixed(4)})`,
              }}
            >
              <svg width={orbSize * 0.4} height={orbSize * 0.4} viewBox="0 0 100 100">
                <polygon points="32,20 82,50 32,80" fill={skin.accentPrimary} />
              </svg>
            </LiquidGlassSurface>
            <div style={{ textAlign: "center", maxWidth: "85%" }}>
              <HinglishText text={headline} sizePx={isVertical ? 54 : 46} variant="display" weight={900} color={skin.inkPrimary} />
            </div>
            <FrostedGlassCard skin={skin} borderRadiusPx={999} padding="14px 36px">
              <HinglishText text={statValue || "REPLAY"} sizePx={isVertical ? 26 : 22} variant="mono" weight={900} color={skin.accentPrimary} />
            </FrostedGlassCard>
          </div>
        );
      }
    }
  };

  return (
    <GlassDepthCanvas skin={skin} lightMode={isLightMode} showGrid={preset === "glass_light_interrupt" || preset === "glass_metric_sparkline"}>
      <AbsoluteFill style={{ padding: pad, display: "flex", flexDirection: "column" }}>
        {renderInner()}
      </AbsoluteFill>
      {!isLightMode && <ProgressiveBlur4 edge="bottom" heightPx={isVertical ? 140 : 68} />}
    </GlassDepthCanvas>
  );
};
