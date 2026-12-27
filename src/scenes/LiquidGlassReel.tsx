import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import {
  BadgeOrb3D,
  CleanGlassText,
  DynamicReflowStack,
  FrostedGlassCard,
  GLASS_EASE,
  GLASS_SKINS,
  GlassBubble3D,
  GlassCursorThread,
  GlassDepthCanvas,
  GlassStar3D,
  LiquidGlassSurface,
  MonotonicCounter,
  NeonConicBorder,
  ProgressiveBlur4,
  VolumetricGodRays,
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
  "glass_v03_hook_circle",
  "glass_v03_elliptical_pillars",
  "glass_v04_neon_arc_search",
  "glass_v04_lavender_light_pill",
  "glass_v07_timeline_3d_toggle",
  "glass_v03_views_to_play_orb",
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
  const isV2Showcase = preset.startsWith("glass_v0");
  const isLightMode = preset === "glass_light_interrupt" || preset === "glass_v04_lavender_light_pill";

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

  // V2 Cinema Showcase Scenes (matched directly to V03 / V04 / V07 / V08 references — 60fps fluid, alive every frame!)
  if (isV2Showcase) {
    const prog = frame / Math.max(1, beatFrames);
    const camScale = 1.0 + prog * 0.065;
    const camPanY = (0.5 - prog) * 26;
    const motes = Array.from({ length: 24 }, (_, i) => ({
      x: seededFloat(i * 23 + 11) * 100,
      y: ((seededFloat(i * 41 + 3) * 110 - t * (3.2 + seededFloat(i * 7) * 4.5)) % 110 + 110) % 110 - 5,
      s: 2 + seededFloat(i * 53) * 5,
      op: 0.16 + seededFloat(i * 67) * 0.42,
    }));

    const emeraldBg = (
      <>
        <AbsoluteFill
          style={{
            background: "radial-gradient(ellipse 88% 58% at 50% 42%, #0C5A46 0%, #032720 48%, #010C09 100%)",
          }}
        />
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at ${(54 + Math.sin(t * 0.7) * 10).toFixed(1)}% ${(32 + Math.cos(t * 0.5) * 8).toFixed(1)}%, rgba(28,255,172,0.22) 0%, transparent 56%)`,
          }}
        />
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
                backgroundColor: i % 3 === 0 ? "#80FFE8" : i % 3 === 1 ? "#FFFFFF" : "#34D399",
                opacity: m.op,
              }}
            />
          ))}
        </AbsoluteFill>
      </>
    );

    if (preset === "glass_v03_hook_circle") {
      const pop = evaluateSpringAtTime(0, 1, { omega: 13, zeta: 0.68 }, t);
      const b1 = evaluateSpringAtTime(0, 1, { omega: 14, zeta: 0.55 }, Math.max(0, t - 0.18));
      const b2 = evaluateSpringAtTime(0, 1, { omega: 14, zeta: 0.55 }, Math.max(0, t - 0.34));
      const b3 = evaluateSpringAtTime(0, 1, { omega: 14, zeta: 0.55 }, Math.max(0, t - 0.48));
      const ringD = isVertical ? 680 : 480;
      const innerD = ringD * 0.58;
      return (
        <AbsoluteFill style={{ backgroundColor: "#010C09", overflow: "hidden" }}>
          <AbsoluteFill style={{ transform: `scale(${camScale.toFixed(4)}) translate3d(0, ${camPanY.toFixed(1)}px, 0)` }}>
            {emeraldBg}
            <VolumetricGodRays colorHex="#18FFB0" opacity={0.18} frame={frame} fps={fps} />
            <GlassStar3D idSuffix="s1-tl" sizePx={isVertical ? 148 : 112} xPct={16} yPct={22 + Math.sin(t * 1.1) * 1.4} rotateDeg={-12 + t * 9} tintHex="#64FFE6" />
            <GlassStar3D idSuffix="s1-br" sizePx={isVertical ? 360 : 250} xPct={86} yPct={84 - Math.cos(t * 0.85) * 1.2} rotateDeg={18 - t * 6} blurPx={10} opacity={0.85} tintHex="#38F5C8" />
            <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
              <div style={{ position: "relative", width: ringD, height: ringD, transform: `scale(${(0.76 + pop * 0.24).toFixed(4)})` }}>
                {/* Outer liquid-glass thick glowing disc */}
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    borderRadius: "50%",
                    background: "radial-gradient(circle at 38% 32%, rgba(92,255,212,0.22) 0%, rgba(16,138,104,0.28) 48%, rgba(4,40,32,0.52) 100%)",
                    boxShadow: "inset 0 2px 6px rgba(255,255,255,0.42), inset 0 -16px 40px rgba(24,255,176,0.24), 0 0 60px rgba(20,255,168,0.24)",
                  }}
                >
                  <NeonConicBorder angleDeg={t * 48} borderPx={5} colors={["#64FFE6", "#18FFB0", "#22D3EE"]} glowPx={28} />
                </div>
                {/* Inner concentric luminous glass ring */}
                <div
                  style={{
                    position: "absolute",
                    left: (ringD - innerD) / 2,
                    top: (ringD - innerD) / 2,
                    width: innerD,
                    height: innerD,
                    borderRadius: "50%",
                    background: "radial-gradient(circle at 50% 42%, rgba(120,255,228,0.16) 0%, rgba(4,52,40,0.42) 72%, rgba(1,22,18,0.68) 100%)",
                    border: "2.6px solid rgba(220,255,248,0.78)",
                    boxShadow: "0 0 32px rgba(100,255,230,0.45), inset 0 0 34px rgba(100,255,230,0.26)",
                  }}
                />
                {/* Glossy 3D circular icon badges orbiting the rim */}
                <BadgeOrb3D kind="play" sizePx={isVertical ? 128 : 94} x={ringD * 0.04} y={ringD * 0.44 + Math.sin(t * 2.1) * 14} scale={b1} />
                <BadgeOrb3D kind="heart" sizePx={isVertical ? 110 : 80} x={ringD * 0.87} y={ringD * 0.22 + Math.cos(t * 1.9) * 12} scale={b2} />
                <BadgeOrb3D kind="chart" sizePx={isVertical ? 124 : 90} x={ringD * 0.88} y={ringD * 0.78 + Math.sin(t * 1.7 + 1) * 12} scale={b3} />
                {/* Clean Sentence-case Inter Headline */}
                <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", padding: "0 42px" }}>
                  <CleanGlassText sizePx={isVertical ? 76 : 54} weight={700} lineHeight={1.08} style={{ textShadow: "0 6px 28px rgba(0,0,0,0.55)" }}>
                    {headline.split("|")[0]}
                    <br />
                    {headline.split("|")[1] || ""}
                  </CleanGlassText>
                </AbsoluteFill>
              </div>
            </AbsoluteFill>
          </AbsoluteFill>
        </AbsoluteFill>
      );
    }

    if (preset === "glass_v03_elliptical_pillars") {
      const pills = extractLabels(beat, ["Hook", "Retention", "CTA"]);
      const tilt = 63 + Math.sin(t * 1.2) * 3.5;
      const rz = -7 + Math.cos(t * 0.9) * 4;
      const ringW = isVertical ? 820 : 680;
      return (
        <AbsoluteFill style={{ backgroundColor: "#010C09", overflow: "hidden" }}>
          <AbsoluteFill style={{ transform: `scale(${camScale.toFixed(4)})` }}>
            {emeraldBg}
            <VolumetricGodRays colorHex="#1AFFA8" opacity={0.34} frame={frame} fps={fps} />
            <GlassStar3D idSuffix="s2-tl" sizePx={isVertical ? 132 : 96} xPct={12} yPct={18 + Math.sin(t * 1.3) * 1.5} rotateDeg={t * 12} tintHex="#6BFFDF" />
            <GlassStar3D idSuffix="s2-br" sizePx={isVertical ? 340 : 230} xPct={88} yPct={88} rotateDeg={-16 + t * 5} blurPx={11} opacity={0.78} tintHex="#34F5B8" />
            {/* Dual 3D-tilted neon glass elliptical halos */}
            <div style={{ position: "absolute", left: "50%", top: "38%", transform: "translate(-50%, -50%)", perspective: 1100 }}>
              <div
                style={{
                  position: "relative",
                  width: ringW,
                  height: ringW,
                  borderRadius: "50%",
                  transform: `rotateX(${tilt.toFixed(1)}deg) rotateZ(${rz.toFixed(1)}deg)`,
                  background: "radial-gradient(circle at 50% 50%, rgba(16,185,129,0.08) 0%, transparent 66%)",
                }}
              >
                <NeonConicBorder angleDeg={t * 82} borderPx={12} colors={["#18FF85", "#43F5FF", "#8F5CFF"]} glowPx={34} />
              </div>
              <div
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  width: ringW * 0.78,
                  height: ringW * 0.78,
                  borderRadius: "50%",
                  transform: `translate(-50%, -50%) rotateX(${(tilt - 4).toFixed(1)}deg) rotateZ(${(-rz + 4).toFixed(1)}deg)`,
                }}
              >
                <NeonConicBorder angleDeg={-t * 68 + 120} borderPx={8} colors={["#34F5C5", "#8B5CF6", "#38BDF8"]} glowPx={22} />
              </div>
            </div>
            {/* Shiny 3D spherical droplets floating over the glass ring */}
            <GlassBubble3D sizePx={isVertical ? 84 : 62} x={width * 0.34 + Math.sin(t * 1.4) * 18} y={height * 0.25 + Math.cos(t * 1.6) * 12} />
            <GlassBubble3D sizePx={isVertical ? 60 : 46} x={width * 0.62 + Math.cos(t * 1.8) * 14} y={height * 0.22 + Math.sin(t * 1.3) * 10} tintHex="#93C5FD" />
            <GlassBubble3D sizePx={isVertical ? 44 : 36} x={width * 0.78 + Math.sin(t * 2.1) * 12} y={height * 0.39 + Math.cos(t * 1.5) * 14} tintHex="#C4B5FD" />
            {/* Centered headline inside tilted rings */}
            <div style={{ position: "absolute", left: 0, right: 0, top: isVertical ? "32.5%" : "29%" }}>
              <CleanGlassText sizePx={isVertical ? 82 : 60} weight={700} lineHeight={1.06} style={{ textShadow: "0 8px 34px rgba(0,0,0,0.65)" }}>
                {headline.split("|")[0]}
                <br />
                {headline.split("|")[1] || ""}
              </CleanGlassText>
            </div>
            {/* Dynamic reflow pills pushing cleanly upward with glowing conic rims */}
            <div style={{ position: "absolute", left: 0, right: 0, top: isVertical ? "56%" : "59%", display: "flex", flexDirection: "column", alignItems: "center", gap: isVertical ? 28 : 18 }}>
              {pills.slice(0, 3).map((lbl, idx) => {
                const startT = 0.35 + idx * 0.62;
                const sp = evaluateSpringAtTime(0, 1, { omega: 15, zeta: 0.56 }, Math.max(0, t - startT));
                const op = interpolate(t, [startT, startT + 0.16], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
                const pillColors: Array<[string, string, string]> = [
                  ["#34D399", "#22D3EE", "#0EA5E9"],
                  ["#38BDF8", "#8B5CF6", "#C084FC"],
                  ["#A855F7", "#EC4899", "#F472B6"],
                ];
                return (
                  <div
                    key={lbl}
                    style={{
                      position: "relative",
                      opacity: op,
                      minWidth: isVertical ? 380 + idx * 36 : 300,
                      padding: isVertical ? "24px 56px" : "16px 42px",
                      borderRadius: 999,
                      background: "linear-gradient(155deg, rgba(16,44,48,0.82) 0%, rgba(4,16,24,0.92) 100%)",
                      boxShadow: "inset 0 1.5px 0 rgba(255,255,255,0.45), 0 18px 42px rgba(0,0,0,0.58)",
                      transform: `translate3d(0, ${((1 - sp) * 44).toFixed(1)}px, 0) scale(${(0.75 + sp * 0.25).toFixed(4)})`,
                    }}
                  >
                    <NeonConicBorder angleDeg={t * 72 + idx * 90} borderPx={3} colors={pillColors[idx % 3]} glowPx={16} />
                    <CleanGlassText sizePx={isVertical ? 52 : 36} weight={600}>
                      {lbl}
                    </CleanGlassText>
                  </div>
                );
              })}
            </div>
          </AbsoluteFill>
        </AbsoluteFill>
      );
    }

    if (preset === "glass_v04_neon_arc_search") {
      const arcSize = isVertical ? 820 : 560;
      const chars = Math.max(1, Math.round(interpolate(t, [0.4, 2.05], [0, subline.length], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })));
      const typed = subline.slice(0, chars);
      const caret = Math.floor(frame / 18) % 2 === 0 || chars < subline.length;
      const arrowY = Math.sin(t * 3.8) * 14;
      const hueRot = (t * 85) % 360;
      return (
        <AbsoluteFill style={{ backgroundColor: "#02030A", overflow: "hidden" }}>
          <AbsoluteFill style={{ transform: `scale(${camScale.toFixed(4)})` }}>
            {/* Rising faint star dust */}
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
                  backgroundColor: i % 2 === 0 ? "#D8B4FE" : "#67E8F9",
                  opacity: m.op * 0.85,
                }}
              />
            ))}
            {/* Explosive violet neon arc halo (V04 Frame 1) */}
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: isVertical ? "40%" : "48%",
                width: arcSize,
                height: arcSize,
                borderRadius: "50%",
                transform: `translate(-50%, -50%) scale(${(0.88 + enterP * 0.12).toFixed(4)})`,
                background: "radial-gradient(circle at 50% 0%, rgba(168,85,247,0.34) 0%, rgba(28,16,58,0.22) 34%, transparent 66%)",
                boxShadow: "0 -34px 110px rgba(192,38,255,0.72), 0 -10px 34px rgba(147,51,234,0.88), inset 0 18px 46px rgba(96,165,250,0.42)",
                WebkitMaskImage: "linear-gradient(180deg, black 0%, black 52%, transparent 78%)",
                maskImage: "linear-gradient(180deg, black 0%, black 52%, transparent 78%)",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  borderRadius: "50%",
                  border: "7px solid #FFFFFF",
                  boxShadow: "0 0 28px #E879F9, 0 0 64px #A855F7",
                }}
              />
            </div>
            {/* Headline inside arc */}
            <div style={{ position: "absolute", left: 48, right: 48, top: isVertical ? "28%" : "30%", display: "flex", flexDirection: "column", alignItems: "center", gap: 22 }}>
              <div
                style={{
                  padding: "10px 26px",
                  borderRadius: 999,
                  border: "1.6px solid rgba(103,232,249,0.7)",
                  backgroundColor: "rgba(6,22,34,0.78)",
                  boxShadow: "0 0 22px rgba(34,211,238,0.35)",
                }}
              >
                <CleanGlassText sizePx={isVertical ? 22 : 16} weight={600} color="#67E8F9" tracking="0.14em">
                  {statLabel}
                </CleanGlassText>
              </div>
              <CleanGlassText sizePx={isVertical ? 78 : 54} weight={800} lineHeight={1.06} style={{ textShadow: "0 8px 30px rgba(0,0,0,0.7)" }}>
                {headline.split("|")[0]}
                <br />
                {headline.split("|")[1] || ""}
              </CleanGlassText>
            </div>
            {/* Glowing neon search pill (V03 Frame 6-7 + V04 Frame 3-4) */}
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: isVertical ? "56%" : "64%",
                width: isVertical ? 840 : 680,
                transform: "translate(-50%, -50%)",
                padding: isVertical ? "28px 34px" : "18px 28px",
                borderRadius: 999,
                background: "rgba(10,12,24,0.88)",
                boxShadow: "0 20px 60px rgba(0,0,0,0.75)",
              }}
            >
              <NeonConicBorder
                angleDeg={hueRot}
                borderPx={4}
                colors={["#22D3EE", "#C084FC", "#FB7185"]}
                glowPx={26}
              />
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 18 }}>
                <CleanGlassText sizePx={isVertical ? 44 : 30} weight={600} align="left">
                  {typed}
                  <span style={{ opacity: caret ? 1 : 0, color: "#67E8F9" }}>|</span>
                </CleanGlassText>
                <svg width={isVertical ? 46 : 34} height={isVertical ? 46 : 34} viewBox="0 0 24 24">
                  <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="#FFFFFF" strokeWidth="2.4" />
                  <line x1="15.5" y1="15.5" x2="21" y2="21" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
                </svg>
              </div>
            </div>
            {/* Electric cyan hollow arrow pumping upward */}
            <div style={{ position: "absolute", left: "50%", top: isVertical ? "73%" : "82%", transform: `translate(-50%, ${arrowY.toFixed(1)}px)` }}>
              <div style={{ position: "absolute", left: "50%", top: 30, width: 140, height: 220, transform: "translateX(-50%)", background: "radial-gradient(ellipse at 50% 0%, rgba(34,211,238,0.52) 0%, transparent 72%)", filter: "blur(20px)" }} />
              <svg width={isVertical ? 140 : 96} height={isVertical ? 160 : 108} viewBox="0 0 100 110" style={{ filter: "drop-shadow(0 0 14px #22D3EE) drop-shadow(0 0 28px #06B6D4)" }}>
                <path d="M50 10 L86 48 L66 48 L66 96 L34 96 L34 48 L14 48 Z" fill="rgba(6,32,42,0.8)" stroke="#67E8F9" strokeWidth="4" strokeLinejoin="round" />
              </svg>
            </div>
          </AbsoluteFill>
        </AbsoluteFill>
      );
    }

    if (preset === "glass_v04_lavender_light_pill") {
      const popPill = evaluateSpringAtTime(0, 1, { omega: 15, zeta: 0.6 }, t);
      const pctTarget = beat.visualData?.odometerTarget ?? 86;
      const pctStart = 57;
      const pctVal = Math.round(
        interpolate(t, [0.35, Math.max(1.2, beat.durationSec - 0.5)], [pctStart, pctTarget], {
          easing: GLASS_EASE,
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        }),
      );
      return (
        <AbsoluteFill
          style={{
            overflow: "hidden",
            background: "radial-gradient(ellipse 90% 60% at 62% 24%, #FFFFFF 0%, #F5ECFF 42%, #DFBEFA 100%)",
          }}
        >
          <AbsoluteFill
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(126,34,206,0.08) 1.5px, transparent 1.5px), linear-gradient(to bottom, rgba(126,34,206,0.08) 1.5px, transparent 1.5px)",
              backgroundSize: isVertical ? "90px 90px" : "68px 68px",
              transform: `scale(${camScale.toFixed(4)}) translate3d(0, ${camPanY.toFixed(1)}px, 0)`,
            }}
          />
          <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: isVertical ? 56 : 36, padding: "0 64px", transform: `scale(${camScale.toFixed(4)})` }}>
            <CleanGlassText sizePx={isVertical ? 28 : 20} weight={700} color="#7E6B96" tracking="0.18em">
              {statLabel}
            </CleanGlassText>
            {/* Fat glossy 3D white frosted pill (exact V04 Frame 5–6!) */}
            <div
              style={{
                position: "relative",
                padding: isVertical ? "44px 86px" : "30px 66px",
                borderRadius: 999,
                background: "linear-gradient(180deg, #FFFFFF 0%, #F5F2FB 58%, #EAE4F7 100%)",
                border: "3px solid rgba(255,255,255,0.95)",
                boxShadow: "inset 0 6px 14px rgba(255,255,255,1), inset 0 -10px 22px rgba(139,92,246,0.18), 0 0 0 2px rgba(168,85,247,0.34), 0 28px 64px rgba(109,40,217,0.22)",
                transform: `scale(${(0.76 + popPill * 0.24).toFixed(4)})`,
              }}
            >
              <CleanGlassText sizePx={isVertical ? 76 : 54} weight={800} color="#1A0E2E" tracking="-0.03em">
                {headline}
              </CleanGlassText>
            </div>
            {/* Frosted retention metric card ticking 57% -> 86% live! */}
            <div
              style={{
                width: isVertical ? 840 : 660,
                padding: isVertical ? "36px 42px" : "26px 32px",
                borderRadius: 34,
                background: "rgba(255,255,255,0.78)",
                border: "2px solid rgba(255,255,255,0.95)",
                boxShadow: "inset 0 2px 6px rgba(255,255,255,0.9), 0 24px 60px rgba(88,28,135,0.14)",
              }}
            >
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 20 }}>
                <CleanGlassText sizePx={isVertical ? 24 : 18} weight={700} color="#5B4D70" tracking="0.1em">
                  VIEWED VS. SWIPED AWAY
                </CleanGlassText>
                <CleanGlassText sizePx={isVertical ? 54 : 38} weight={800} color="#10B981" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {pctVal}%
                </CleanGlassText>
              </div>
              <div style={{ height: isVertical ? 30 : 22, borderRadius: 999, backgroundColor: "rgba(139,92,246,0.14)", padding: 4 }}>
                <div
                  style={{
                    height: "100%",
                    width: `${pctVal}%`,
                    borderRadius: 999,
                    background: "linear-gradient(90deg, #10B981 0%, #34D399 65%, #6EE7B7 100%)",
                    boxShadow: "0 0 18px rgba(16,185,129,0.55)",
                  }}
                />
              </div>
            </div>
          </AbsoluteFill>
        </AbsoluteFill>
      );
    }

    if (preset === "glass_v07_timeline_3d_toggle") {
      const rotY = interpolate(prog, [0, 1], [-15, -3]);
      const rotX = interpolate(prog, [0, 1], [14, 7]);
      const rotZ = interpolate(prog, [0, 1], [-4.5, -1.5]);
      const extW = interpolate(t, [0.35, 1.35], [14, 52], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
      const playheadPct = interpolate(t, [0.15, Math.max(1.5, beat.durationSec - 0.2)], [8, 92], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
      const clickT = 1.45;
      const toggleOn = t >= clickT;
      const knobX = evaluateSpringAtTime(0, 1, { omega: 20, zeta: 0.58 }, Math.max(0, t - clickT));
      const curP = interpolate(t, [0.55, clickT], [0, 1], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
      const curRipple = interpolate(t, [clickT, clickT + 0.5], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
      const hParts = headline.split("|");

      return (
        <AbsoluteFill style={{ background: "radial-gradient(ellipse 90% 60% at 50% 44%, #0C2142 0%, #050E1E 54%, #02060D 100%)", overflow: "hidden" }}>
          <AbsoluteFill
            style={{
              backgroundImage: "linear-gradient(to right, rgba(148,163,184,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.06) 1px, transparent 1px)",
              backgroundSize: "72px 72px",
            }}
          />
          <AbsoluteFill style={{ padding: isVertical ? "220px 56px 180px" : "70px 80px", justifyContent: "space-between", alignItems: "center" }}>
            {/* Top header row + Native Audio interactive toggle pill */}
            <div style={{ width: "100%", display: "flex", flexDirection: isVertical ? "column" : "row", justifyContent: "space-between", alignItems: "center", gap: 32 }}>
              <CleanGlassText sizePx={isVertical ? 76 : 56} weight={800} lineHeight={1.06}>
                {hParts[0]}{" "}
                <span
                  style={{
                    backgroundImage: "linear-gradient(90deg, #22D3EE 0%, #38BDF8 50%, #A855F7 100%)",
                    WebkitBackgroundClip: "text",
                    backgroundClip: "text",
                    color: "transparent",
                  }}
                >
                  {hParts[1] || ""}
                </span>
              </CleanGlassText>
              <div
                style={{
                  position: "relative",
                  display: "flex",
                  alignItems: "center",
                  gap: 22,
                  padding: "16px 28px",
                  borderRadius: 999,
                  background: "rgba(15,28,48,0.88)",
                  border: toggleOn ? "2px solid #22D3EE" : "2px solid rgba(255,255,255,0.22)",
                  boxShadow: toggleOn ? "0 0 32px rgba(34,211,238,0.42)" : "0 12px 32px rgba(0,0,0,0.45)",
                }}
              >
                <CleanGlassText sizePx={isVertical ? 30 : 22} weight={600} color="#E2E8F0">
                  Native Audio
                </CleanGlassText>
                <div style={{ position: "relative", width: 84, height: 44, borderRadius: 999, backgroundColor: toggleOn ? "#06B6D4" : "#334155", padding: 4 }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: "50%",
                      backgroundColor: "#FFFFFF",
                      transform: `translateX(${(knobX * 40).toFixed(1)}px)`,
                      boxShadow: "0 2px 8px rgba(0,0,0,0.4)",
                    }}
                  />
                </div>
                {curRipple > 0 && curRipple < 1 && (
                  <div style={{ position: "absolute", right: 20 - curRipple * 36, top: -16 - curRipple * 30, width: 96 * curRipple + 24, height: 96 * curRipple + 24, borderRadius: "50%", border: "3px solid #22D3EE", opacity: 1 - curRipple, pointerEvents: "none" }} />
                )}
                {/* Flying vector cursor clicking Native Audio toggle */}
                <svg
                  width={54}
                  height={54}
                  viewBox="0 0 24 24"
                  style={{
                    position: "absolute",
                    right: interpolate(curP, [0, 1], [-160, 22]),
                    top: interpolate(curP, [0, 1], [210, 28]),
                    filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.65)) drop-shadow(0 0 10px rgba(34,211,238,0.6))",
                  }}
                >
                  <path d="M4 3 L20 11 L12 13.5 L9.5 21 Z" fill="#FFFFFF" stroke="#020817" strokeWidth="1.6" strokeLinejoin="round" />
                </svg>
              </div>
            </div>
            {/* Dramatic 3D Perspective Timeline Card (exact V07 Frame 7–8!) */}
            <div style={{ width: "100%", perspective: 1350, display: "flex", justifyContent: "center" }}>
              <div
                style={{
                  position: "relative",
                  width: isVertical ? 940 : 1240,
                  borderRadius: 42,
                  padding: isVertical ? "48px 40px 54px" : "36px 40px",
                  background: "linear-gradient(155deg, rgba(16,30,54,0.92) 0%, rgba(7,13,26,0.96) 100%)",
                  border: "2px solid rgba(148,163,184,0.28)",
                  boxShadow: "inset 0 2px 0 rgba(255,255,255,0.34), 0 42px 96px rgba(0,0,0,0.82), 0 0 48px rgba(59,130,246,0.18)",
                  transform: `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) rotateZ(${rotZ.toFixed(2)}deg) scale(${(0.92 + prog * 0.08).toFixed(4)})`,
                }}
              >
                {/* Timecode ruler */}
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 24, opacity: 0.6 }}>
                  {["00:00", "00:06", "00:12", "00:18", "00:24", "00:30"].map((tc) => (
                    <CleanGlassText key={tc} sizePx={isVertical ? 22 : 16} weight={600} color="#CBD5E1" tracking="0.06em">
                      {tc}
                    </CleanGlassText>
                  ))}
                </div>
                {/* Glowing SCENE 01 + expanding EXTENDED violet->pink clip blocks */}
                <div style={{ position: "relative", display: "flex", gap: 18, height: isVertical ? 190 : 138, marginBottom: 42 }}>
                  <div
                    style={{
                      width: "44%",
                      borderRadius: 28,
                      padding: "24px 28px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      background: "linear-gradient(135deg, #0284C7 0%, #2563EB 100%)",
                      boxShadow: "inset 0 2px 0 rgba(255,255,255,0.45), 0 0 38px rgba(37,99,235,0.52)",
                    }}
                  >
                    <CleanGlassText sizePx={isVertical ? 34 : 24} weight={800}>SCENE 01</CleanGlassText>
                    <CleanGlassText sizePx={isVertical ? 26 : 18} weight={600} color="rgba(255,255,255,0.82)">00:15</CleanGlassText>
                  </div>
                  <div
                    style={{
                      width: `${extW.toFixed(1)}%`,
                      borderRadius: 28,
                      padding: "24px 28px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      overflow: "hidden",
                      background: "linear-gradient(135deg, #7C3AED 0%, #EC4899 100%)",
                      boxShadow: "inset 0 2px 0 rgba(255,255,255,0.45), 0 0 42px rgba(236,72,153,0.48)",
                    }}
                  >
                    <CleanGlassText sizePx={isVertical ? 34 : 24} weight={800}>EXTENDED</CleanGlassText>
                    <CleanGlassText sizePx={isVertical ? 26 : 18} weight={600} color="rgba(255,255,255,0.82)">00:30</CleanGlassText>
                  </div>
                </div>
                {/* Live pulsing cyan audio waveform */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: isVertical ? 140 : 96, gap: isVertical ? 10 : 8 }}>
                  {Array.from({ length: 34 }, (_, i) => {
                    const base = 0.2 + seededFloat(i * 19 + 3) * 0.78;
                    const wave = toggleOn ? 0.55 + Math.abs(Math.sin(t * 7.2 + i * 0.55)) * 0.55 : 0.22;
                    return (
                      <div
                        key={i}
                        style={{
                          flex: 1,
                          height: `${Math.round(base * wave * 100)}%`,
                          borderRadius: 999,
                          background: "linear-gradient(180deg, #67E8F9 0%, #06B6D4 100%)",
                          boxShadow: toggleOn ? "0 0 12px rgba(34,211,238,0.65)" : "none",
                        }}
                      />
                    );
                  })}
                </div>
                {/* Sweeping glowing vertical playhead */}
                <div
                  style={{
                    position: "absolute",
                    top: 32,
                    bottom: 32,
                    left: `${playheadPct.toFixed(2)}%`,
                    width: 4,
                    borderRadius: 99,
                    backgroundColor: "#67E8F9",
                    boxShadow: "0 0 18px #22D3EE, 0 0 36px #06B6D4",
                  }}
                />
              </div>
            </div>
            <div style={{ opacity: 0.7 }}>
              <CleanGlassText sizePx={isVertical ? 30 : 22} weight={500} color="#94A3B8">
                {subline}
              </CleanGlassText>
            </div>
          </AbsoluteFill>
        </AbsoluteFill>
      );
    }

    // `glass_v03_views_to_play_orb` (exact V03 Frame 9–12: glowing squircle views chart -> glowing play orb callback!)
    const splitT = beat.durationSec * 0.48;
    const isOrbPhase = t >= splitT;
    const cardOut = interpolate(t, [splitT - 0.16, splitT + 0.04], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    const orbIn = evaluateSpringAtTime(0, 1, { omega: 14, zeta: 0.62 }, Math.max(0, t - splitT));
    const viewsCount = Math.round(interpolate(t, [0.08, splitT - 0.18], [14200, beat.visualData?.odometerTarget ?? 128000], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
    const curveDraw = interpolate(t, [0.1, splitT - 0.2], [0, 1], { easing: GLASS_EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    const orbD = isVertical ? 460 : 320;
    const sqSize = isVertical ? 740 : 480;
    const hParts = headline.split("|");

    return (
      <AbsoluteFill style={{ backgroundColor: "#010C09", overflow: "hidden" }}>
        <AbsoluteFill style={{ transform: `scale(${camScale.toFixed(4)})` }}>
          {emeraldBg}
          <VolumetricGodRays colorHex="#18FFB0" opacity={0.22} frame={frame} fps={fps} />
          <GlassStar3D idSuffix="s6-tl" sizePx={isVertical ? 140 : 104} xPct={16} yPct={18 + Math.sin(t * 1.1) * 1.4} rotateDeg={-10 + t * 10} tintHex="#64FFE6" />
          <GlassStar3D idSuffix="s6-br" sizePx={isVertical ? 360 : 250} xPct={86} yPct={85} rotateDeg={14 - t * 6} blurPx={10} opacity={0.85} tintHex="#38F5C8" />
          <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
            {!isOrbPhase && (
              <div
                style={{
                  position: "relative",
                  width: sqSize,
                  height: sqSize,
                  borderRadius: Math.round(sqSize * 0.16),
                  background: "linear-gradient(155deg, rgba(16,44,48,0.88) 0%, rgba(4,16,24,0.95) 100%)",
                  boxShadow: "inset 0 2px 0 rgba(255,255,255,0.45), 0 36px 86px rgba(0,0,0,0.7)",
                  padding: isVertical ? "68px 56px 52px" : "44px 36px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  opacity: cardOut,
                  transform: `scale(${(0.86 + enterP * 0.14 - (1 - cardOut) * 0.2).toFixed(4)})`,
                }}
              >
                <NeonConicBorder angleDeg={t * 92} borderPx={7} colors={["#22D3EE", "#A855F7", "#18FF85"]} glowPx={34} />
                <div style={{ textAlign: "center" }}>
                  <CleanGlassText sizePx={isVertical ? 38 : 26} weight={600} color="rgba(226,232,240,0.78)">
                    {statLabel}
                  </CleanGlassText>
                  <CleanGlassText sizePx={isVertical ? 112 : 76} weight={800} style={{ fontVariantNumeric: "tabular-nums", marginTop: 10 }}>
                    {viewsCount.toLocaleString("en-US")}
                  </CleanGlassText>
                </div>
                <svg width="100%" viewBox="0 0 600 280" style={{ overflow: "visible" }}>
                  <defs>
                    <linearGradient id="v03-line-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#EC4899" />
                      <stop offset="32%" stopColor="#A855F7" />
                      <stop offset="68%" stopColor="#22D3EE" />
                      <stop offset="100%" stopColor="#18FF85" />
                    </linearGradient>
                    <linearGradient id="v03-fill-grad" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.34" />
                      <stop offset="100%" stopColor="#041816" stopOpacity="0.0" />
                    </linearGradient>
                    <clipPath id="v03-curve-clip">
                      <rect x="0" y="-20" width={620 * curveDraw} height="320" />
                    </clipPath>
                  </defs>
                  <g clipPath="url(#v03-curve-clip)">
                    <path d="M 10 245 C 120 155, 220 205, 310 170 C 405 135, 485 110, 585 28 L 585 275 L 10 275 Z" fill="url(#v03-fill-grad)" />
                    <path d="M 10 245 C 120 155, 220 205, 310 170 C 405 135, 485 110, 585 28" fill="none" stroke="url(#v03-line-grad)" strokeWidth="14" strokeLinecap="round" style={{ filter: "blur(8px)", opacity: 0.72 }} />
                    <path d="M 10 245 C 120 155, 220 205, 310 170 C 405 135, 485 110, 585 28" fill="none" stroke="url(#v03-line-grad)" strokeWidth="7" strokeLinecap="round" />
                  </g>
                  {curveDraw > 0.9 && (
                    <circle cx="585" cy="28" r="14" fill="#FFFFFF" style={{ filter: "drop-shadow(0 0 18px #18FF85)" }} />
                  )}
                </svg>
              </div>
            )}
            {isOrbPhase && (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: isVertical ? 48 : 30, transform: `scale(${(0.76 + orbIn * 0.24).toFixed(4)})` }}>
                <div
                  style={{
                    position: "relative",
                    width: orbD,
                    height: orbD,
                    borderRadius: "50%",
                    background: "radial-gradient(circle at 38% 32%, rgba(92,255,212,0.22) 0%, rgba(16,80,96,0.34) 55%, rgba(4,16,28,0.88) 100%)",
                    boxShadow: "inset 0 3px 8px rgba(255,255,255,0.45), 0 0 70px rgba(34,211,238,0.34)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <NeonConicBorder angleDeg={t * 96} borderPx={10} colors={["#18FF85", "#22D3EE", "#A855F7"]} glowPx={36} />
                  <svg width={orbD * 0.42} height={orbD * 0.42} viewBox="0 0 100 100" style={{ filter: "drop-shadow(0 6px 24px rgba(255,255,255,0.55))" }}>
                    <polygon points="34,18 82,50 34,82" fill="#FFFFFF" />
                  </svg>
                </div>
                <CleanGlassText sizePx={isVertical ? 64 : 46} weight={700} lineHeight={1.16}>
                  {hParts.map((ln, idx) => (
                    <React.Fragment key={idx}>
                      {ln}
                      {idx < hParts.length - 1 && <br />}
                    </React.Fragment>
                  ))}
                </CleanGlassText>
                <div
                  style={{
                    position: "relative",
                    padding: isVertical ? "22px 66px" : "14px 48px",
                    borderRadius: 999,
                    background: "rgba(18,22,42,0.92)",
                    boxShadow: "0 16px 40px rgba(0,0,0,0.6)",
                  }}
                >
                  <NeonConicBorder angleDeg={-t * 70} borderPx={3} colors={["#22D3EE", "#A855F7", "#18FF85"]} glowPx={14} />
                  <CleanGlassText sizePx={isVertical ? 40 : 28} weight={600}>
                    {statValue}
                  </CleanGlassText>
                </div>
              </div>
            )}
          </AbsoluteFill>
        </AbsoluteFill>
      </AbsoluteFill>
    );
  }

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
