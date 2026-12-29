import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { V9_FONTS } from "../core/fonts";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

function resolveMediaDir(vd?: { mediaDir?: string; photoPath?: string }): string {
  if (vd?.mediaDir) return vd.mediaDir.replace(/\/+$/, "");
  if (vd?.photoPath && vd.photoPath.includes("/")) return vd.photoPath.replace(/\/[^/]+$/, "");
  return "";
}

const PLATE_BY_SCENE: Record<string, string> = {
  "01": "plate_01_sleep.jpg",
  "02": "plate_02_heart.jpg",
  "03": "plate_03_rbc.jpg",
  "04": "plate_04_vagus.jpg",
  "05": "plate_04_vagus.jpg",
  "06": "plate_05_sanode.jpg",
  "07": "plate_05_sanode.jpg",
  "08": "plate_07_langendorff.jpg",
  "09": "plate_06_surgeon.jpg",
  "10": "plate_06_surgeon.jpg",
  "11": "plate_08_monitor.jpg",
  "12": "plate_01_sleep.jpg",
};

function parseHeartPreset(preset: string): { scene: string; sub: "a" | "b" } {
  const m = /^heart_doc_(\d{2})(?:_([ab]))?/.exec(preset);
  if (m) {
    return { scene: m[1], sub: (m[2] as "a" | "b" | undefined) || "a" };
  }
  return { scene: "01", sub: "a" };
}

/** Generate clean P-Q-R-S-T ECG sample path normalized inside a 0..W x 0..H SVG viewport. */
function buildEcgPath(w: number, h: number, phaseOffset: number, bpmScale = 1): string {
  const pts: string[] = [];
  const samples = 140;
  const midY = h * 0.56;
  const amp = h * 0.34;
  for (let i = 0; i <= samples; i++) {
    const x = (i / samples) * w;
    const u = (((i / samples) * 2.2 * bpmScale + phaseOffset) % 1 + 1) % 1;
    let y = 0;
    if (u > 0.10 && u < 0.20) {
      y = 0.18 * Math.sin(((u - 0.10) / 0.10) * Math.PI);
    } else if (u >= 0.26 && u < 0.295) {
      y = -0.22 * Math.sin(((u - 0.26) / 0.035) * Math.PI);
    } else if (u >= 0.295 && u < 0.345) {
      y = 1.0 * Math.sin(((u - 0.295) / 0.05) * Math.PI);
    } else if (u >= 0.345 && u < 0.385) {
      y = -0.32 * Math.sin(((u - 0.345) / 0.04) * Math.PI);
    } else if (u >= 0.48 && u < 0.64) {
      y = 0.28 * Math.sin(((u - 0.48) / 0.16) * Math.PI);
    }
    pts.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${(midY - y * amp).toFixed(1)}`);
  }
  return pts.join(" ");
}

/**
 * Reusable Dark-Obsidian Medical Documentary Stage (`heart_doc_01_a` .. `heart_doc_12_b`).
 *
 * - Single-source screen-space captions come from `MainV9` (`MuseumSubtitleBar` w/ `high_contrast_pill`).
 * - Photo-anchored overlays (chest pulse, vagus nerve cut, SA node ring, ECG monitor glass cavity)
 *   live INSIDE the camera-transformed plate layer so they stay pixel-locked across every zoom/pan (`L082`).
 * - Two-phase `_a` / `_b` sub-beats: `_a` reveals and rolls counters, `_b` pushes macro and HOLDS steady (`L089`).
 */
export const HeartWithoutBrainReel: React.FC<SceneModuleProps> = ({ beat, globalFrame }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const preset = beat.visualData?.gsapPreset || "heart_doc_01_a";
  const { scene, sub } = parseHeartPreset(preset);

  const beatFrames = Math.max(18, Math.round(beat.durationSec * fps));
  const p = Math.min(1, frame / Math.max(1, beatFrames - 1));
  const globalT = globalFrame / Math.max(1, fps);

  const mediaDir = resolveMediaDir(beat.visualData);
  const plateFile = PLATE_BY_SCENE[scene] || "plate_02_heart.jpg";
  const plateSrc = mediaDir ? staticFile(`${mediaDir}/${plateFile}`) : "";

  const enter = sub === "a" ? getCurveProgress(frame, fps, "POP_OVER", 14, 1) : 1;
  const beatPulse = Math.pow(Math.max(0, Math.sin(globalT * Math.PI * 2 * 1.18)), 6);

  // Motivated two-phase camera choreography (continuous glide, zero dead holds, zero corner seams!)
  let camScale = sub === "a" ? 1.02 + p * 0.06 : 1.08 + p * 0.07;
  let camX = 0;
  let camY = sub === "a"
    ? interpolate(p, [0, 1], [10, -8], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : interpolate(p, [0, 1], [-8, -22], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  let bgBrightness = 0.94;

  if (scene === "02") {
    camScale = (sub === "a" ? 1.02 + p * 0.06 : 1.08 + p * 0.08) + beatPulse * 0.022;
    camY = sub === "a" ? -4 : -14;
  } else if (scene === "03") {
    camScale = sub === "a" ? 1.02 + p * 0.11 : 1.13 + p * 0.12;
    camY = 0;
  } else if (scene === "04") {
    camScale = sub === "a" ? 1.02 + p * 0.05 : 1.07 + p * 0.08;
    camY = sub === "a" ? -6 : -22;
  } else if (scene === "05") {
    camScale = sub === "a" ? 1.10 + p * 0.06 : 1.16 + p * 0.07;
    camY = sub === "a" ? -18 : -32;
  } else if (scene === "06") {
    camScale = (sub === "a" ? 1.04 + p * 0.06 : 1.10 + p * 0.08) + beatPulse * 0.018;
    camY = sub === "a" ? 0 : -12;
  } else if (scene === "07") {
    camScale = sub === "a" ? 1.06 + p * 0.04 : 1.10 + p * 0.05;
    bgBrightness = 0.36;
    camY = 0;
  } else if (scene === "08") {
    camScale = sub === "a" ? 1.02 + p * 0.05 : 1.07 + p * 0.07;
    camY = sub === "a"
      ? interpolate(p, [0, 1], [16, -2], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
      : interpolate(p, [0, 1], [-2, -20], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  } else if (scene === "09") {
    camScale = sub === "a" ? 1.02 + p * 0.05 : 1.07 + p * 0.07;
    camY = sub === "a" ? 12 : -4;
  } else if (scene === "10") {
    camScale = sub === "a" ? 1.06 + p * 0.04 : 1.10 + p * 0.06;
    bgBrightness = 0.58;
    camY = 0;
  } else if (scene === "11") {
    // Keep plate_08 monitor glass steady & sharp with subtle breathing push so ECG reads effortlessly
    camScale = sub === "a" ? 1.01 + p * 0.025 : 1.035 + p * 0.025;
    camY = 0;
  } else if (scene === "12") {
    camScale = sub === "a" ? 1.10 - p * 0.045 : 1.055 - p * 0.045;
    camY = sub === "a"
      ? interpolate(p, [0, 1], [-18, -2], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
      : interpolate(p, [0, 1], [-2, 10], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  }

  // Rolling counters finish smoothly inside `_a` and stay HELD steady in `_b` (L089 holdUntilSpokenEnd!)
  const rollEase =
    sub === "a"
      ? interpolate(p, [0.06, 0.72], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: Easing.out(Easing.cubic),
        })
      : 1;
  const beatsCount = Math.round(rollEase * 100000);
  const litersCount = Math.round(rollEase * 7500);
  const restPct = Math.round(rollEase * 58);

  const kicker = beat.typography?.kicker || "CARDIAC AUTONOMY";
  const headline = beat.typography?.headline || "";
  const isWarmAccent = scene === "03" || scene === "04" || scene === "09" || scene === "10";
  const dotColor = isWarmAccent ? "#FF6B4A" : "#38BDF8";

  const cutReveal =
    scene === "04" && sub === "b"
      ? interpolate(p, [0.06, 0.28], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
      : 0;

  return (
    <AbsoluteFill style={{ backgroundColor: "#030A10", overflow: "hidden", fontFamily: V9_FONTS.stackSans }}>
      {/* Camera-transformed plate + pixel-locked world-space annotations (`L082`) */}
      <AbsoluteFill
        style={{
          transform: `translate3d(${camX.toFixed(1)}px, ${camY.toFixed(1)}px, 0) scale(${camScale.toFixed(4)})`,
          transformOrigin: "50% 50%",
        }}
      >
        {plateSrc && (
          <Img
            src={plateSrc}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              filter: `brightness(${bgBrightness}) contrast(1.06)`,
            }}
          />
        )}

        {/* World-locked amber chest heartbeat pulse (`plate_01_sleep.jpg`: exact 73%, 50%) */}
        {(scene === "01" || scene === "12") && (
          <div
            style={{
              position: "absolute",
              left: "73%",
              top: "50%",
              width: 112,
              height: 112,
              marginLeft: -56,
              marginTop: -56,
              borderRadius: "50%",
              border: "2px solid rgba(255,176,96,0.72)",
              transform: `scale(${(0.86 + beatPulse * 0.44).toFixed(3)})`,
              opacity: 0.30 + beatPulse * 0.56,
              boxShadow: "0 0 46px rgba(255,138,61,0.55), inset 0 0 24px rgba(255,158,74,0.28)",
              pointerEvents: "none",
            }}
          />
        )}

        {/* World-locked orange vagus nerve cut laser (`plate_04_vagus.jpg`) */}
        {scene === "04" && sub === "b" && (
          <div
            style={{
              position: "absolute",
              left: "39%",
              right: "39%",
              top: "49%",
              height: 6,
              borderRadius: 4,
              backgroundColor: "#FF5A1F",
              boxShadow: "0 0 28px #FF5A1F, 0 0 10px #FFFFFF",
              transform: `scaleX(${cutReveal.toFixed(3)})`,
              pointerEvents: "none",
            }}
          />
        )}

        {/* World-locked SA Node bio-electric ring (`plate_05_sanode.jpg`: exact 44%, 43%) */}
        {scene === "06" && (
          <div
            style={{
              position: "absolute",
              left: "44%",
              top: "43%",
              width: 168,
              height: 168,
              marginLeft: -84,
              marginTop: -84,
              borderRadius: "50%",
              border: "3px solid rgba(252,211,77,0.84)",
              transform: `scale(${(0.75 + beatPulse * 0.72).toFixed(3)})`,
              opacity: 0.25 + beatPulse * 0.72,
              boxShadow: "0 0 42px rgba(251,191,36,0.52)",
              pointerEvents: "none",
            }}
          />
        )}

        {/* Pixel-locked ICU monitor glass cavity (`plate_08_monitor.jpg`: left 12%, top 43%, w 76%, h 32%) */}
        {scene === "11" && (
          <div
            style={{
              position: "absolute",
              left: "12%",
              top: "43%",
              width: "76%",
              height: "32%",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              padding: "20px 28px",
              boxSizing: "border-box",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontFamily: V9_FONTS.stackMono, fontSize: 25, fontWeight: 700, color: "#5EFFD6", whiteSpace: "nowrap", flexShrink: 0 }}>
                {sub === "a" ? "LIVE ECG CYCLE" : "DIASTOLE PHASE"}
              </span>
              <span style={{ fontFamily: V9_FONTS.stackMono, fontSize: 26, fontWeight: 800, color: "#FBBF24", whiteSpace: "nowrap", flexShrink: 0 }}>
                0.8s / BEAT
              </span>
            </div>

            <svg width="100%" height="170" viewBox="0 0 760 170" preserveAspectRatio="none">
              <line x1="0" y1="95" x2="760" y2="95" stroke="rgba(94,255,214,0.18)" strokeWidth="2" />
              <path
                d={buildEcgPath(760, 170, -globalT * 0.55)}
                fill="none"
                stroke="#5EFFD6"
                strokeWidth="6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span style={{ fontFamily: V9_FONTS.stackMono, fontSize: 64, fontWeight: 900, color: "#FFFFFF", lineHeight: 1, fontVariantNumeric: "tabular-nums", textShadow: "0 0 22px rgba(94,255,214,0.45)", whiteSpace: "nowrap", flexShrink: 0 }}>
                  {restPct}% REST
                </span>
                <span style={{ fontFamily: V9_FONTS.stackMono, fontSize: 25, fontWeight: 700, color: "#7DD3FC", whiteSpace: "nowrap", flexShrink: 0 }}>
                  {sub === "a" ? "FILLING" : "42% PUMP"}
                </span>
              </div>
              <div style={{ width: "100%", height: 18, borderRadius: 99, backgroundColor: "rgba(255,107,74,0.45)", overflow: "hidden", display: "flex" }}>
                <div style={{ width: `${(rollEase * 58).toFixed(1)}%`, height: "100%", backgroundColor: "#5EFFD6", boxShadow: "0 0 18px #5EFFD6" }} />
              </div>
            </div>
          </div>
        )}
      </AbsoluteFill>

      {/* Clean editorial dark vignette (keep ICU monitor cavity unobstructed on scene 11!) */}
      <AbsoluteFill
        style={{
          background:
            scene === "11"
              ? "linear-gradient(180deg, rgba(3,10,16,0.82) 0%, rgba(3,10,16,0.16) 27%, rgba(3,10,16,0.0) 36%, rgba(3,10,16,0.0) 76%, rgba(3,10,16,0.92) 90%, rgba(3,10,16,0.98) 100%)"
              : "linear-gradient(180deg, rgba(3,10,16,0.82) 0%, rgba(3,10,16,0.14) 27%, rgba(3,10,16,0.06) 60%, rgba(3,10,16,0.86) 80%, rgba(3,10,16,0.97) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Top Editorial Kicker + Headline (safe below top Shorts/Reels chrome) */}
      <div
        style={{
          position: "absolute",
          top: 126,
          left: 58,
          right: 58,
          display: "flex",
          flexDirection: "column",
          gap: 12,
          opacity: Math.min(1, enter),
          transform: `translate3d(0, ${((1 - enter) * 16).toFixed(1)}px, 0)`,
        }}
      >
        <div
          style={{
            alignSelf: "flex-start",
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "8px 18px",
            borderRadius: 999,
            backgroundColor: "rgba(5,18,28,0.78)",
            border: "1.5px solid rgba(56,189,248,0.45)",
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: 9,
              height: 9,
              borderRadius: "50%",
              backgroundColor: dotColor,
              boxShadow: `0 0 12px ${dotColor}`,
              flexShrink: 0,
            }}
          />
          <span
            style={{
              fontFamily: V9_FONTS.stackMono,
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: "0.08em",
              color: "#E0F2FE",
              whiteSpace: "nowrap",
            }}
          >
            {kicker}
          </span>
        </div>

        {headline && (
          <div style={{ textShadow: "0 10px 30px rgba(0,0,0,0.88)" }}>
            <HinglishText text={headline} sizePx={58} weight={900} variant="body" color="#F8FAFC" />
          </div>
        )}
      </div>

      {/* === SCREEN-SPACE TELEMETRY CARDS (`bottom >= 516`, strictly clear of 2-line captions!) === */}

      {(scene === "01" || scene === "12") && (
        <div
          style={{
            position: "absolute",
            left: 58,
            top: 332,
            fontFamily: V9_FONTS.stackMono,
            fontSize: 48,
            fontWeight: 800,
            color: "#FCD34D",
            fontVariantNumeric: "tabular-nums",
            textShadow: "0 0 24px rgba(252,211,77,0.48)",
            whiteSpace: "nowrap",
            flexShrink: 0,
          }}
        >
          03:00 AM
        </div>
      )}

      {scene === "02" && (
        <div
          style={{
            position: "absolute",
            left: 58,
            right: 58,
            bottom: 516,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12,
          }}
        >
          <div
            style={{
              fontFamily: V9_FONTS.stackMono,
              fontSize: 108,
              fontWeight: 900,
              lineHeight: 0.96,
              fontVariantNumeric: "tabular-nums",
              color: "#FFFFFF",
              textShadow: "0 0 36px rgba(255,107,74,0.58), 0 12px 32px rgba(0,0,0,0.88)",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            {beatsCount.toLocaleString("en-IN")}
          </div>
          <div style={{ display: "flex", gap: 16, alignItems: "center", flexShrink: 0 }}>
            <span style={{ fontFamily: V9_FONTS.stackMono, fontSize: 27, fontWeight: 700, color: "#FF8A3D", whiteSpace: "nowrap" }}>
              BEATS / DIN
            </span>
            {sub === "b" && (
              <>
                <span style={{ width: 7, height: 7, borderRadius: "50%", backgroundColor: "#64748B", flexShrink: 0 }} />
                <span style={{ fontFamily: V9_FONTS.stackMono, fontSize: 27, fontWeight: 700, color: "#7DD3FC", whiteSpace: "nowrap" }}>
                  2.5B+ LIFETIME
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {scene === "03" && (
        <div
          style={{
            position: "absolute",
            left: 58,
            right: 58,
            bottom: 526,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 18,
          }}
        >
          <div
            style={{
              fontFamily: V9_FONTS.stackMono,
              fontSize: 118,
              fontWeight: 900,
              lineHeight: 1,
              fontVariantNumeric: "tabular-nums",
              color: "#FFFFFF",
              textShadow: "0 0 42px rgba(239,68,68,0.65), 0 12px 28px rgba(0,0,0,0.85)",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            {litersCount.toLocaleString("en-IN")} L
          </div>
          <div
            style={{
              width: "82%",
              height: 18,
              borderRadius: 999,
              backgroundColor: "rgba(255,255,255,0.14)",
              overflow: "hidden",
              border: "1.5px solid rgba(248,113,113,0.45)",
              flexShrink: 0,
            }}
          >
            <div
              style={{
                width: `${(rollEase * 100).toFixed(1)}%`,
                height: "100%",
                background: "linear-gradient(90deg, #DC2626 0%, #FB923C 100%)",
                boxShadow: "0 0 18px rgba(251,146,60,0.8)",
              }}
            />
          </div>
          <div
            style={{
              padding: "10px 22px",
              borderRadius: 999,
              backgroundColor: "rgba(15,6,8,0.82)",
              border: "1.5px solid rgba(251,146,60,0.5)",
              fontFamily: V9_FONTS.stackMono,
              fontSize: 26,
              fontWeight: 700,
              color: "#FED7AA",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            {sub === "a" ? "5–5.7 L / MINUTE" : "~2,000 GAL / DIN"}
          </div>
        </div>
      )}

      {scene === "04" && (
        <div
          style={{
            position: "absolute",
            left: 58,
            right: 58,
            bottom: 516,
            display: "flex",
            justifyContent: "space-between",
            gap: 18,
          }}
        >
          <div style={{ padding: "14px 22px", borderRadius: 18, backgroundColor: "rgba(4,16,26,0.88)", border: "1.5px solid rgba(56,189,248,0.55)", flexShrink: 0 }}>
            <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 20, color: "#7DD3FC", whiteSpace: "nowrap" }}>VAGUS NERVE</div>
            <div style={{ fontSize: 32, fontWeight: 800, color: "#F8FAFC", whiteSpace: "nowrap" }}>
              {sub === "a" ? "BRAIN CABLE" : "CUT ✕"}
            </div>
          </div>
          <div
            style={{
              padding: "14px 22px",
              borderRadius: 18,
              backgroundColor: "rgba(38,14,8,0.90)",
              border: "1.5px solid rgba(255,107,74,0.7)",
              opacity: sub === "a" ? 0.35 : 1,
              flexShrink: 0,
            }}
          >
            <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 20, color: "#FDBA74", whiteSpace: "nowrap" }}>HEART RESULT</div>
            <div style={{ fontSize: 32, fontWeight: 800, color: "#FF8A3D", whiteSpace: "nowrap" }}>
              {sub === "a" ? "BAND HOGA?" : "AUR TEZ ↑"}
            </div>
          </div>
        </div>
      )}

      {scene === "05" && (
        <div
          style={{
            position: "absolute",
            left: 58,
            right: 58,
            bottom: 516,
            padding: "24px 28px",
            borderRadius: 24,
            backgroundColor: "rgba(4,14,22,0.88)",
            border: "1.5px solid rgba(56,189,248,0.35)",
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
            <span style={{ fontFamily: V9_FONTS.stackMono, fontSize: 23, color: "#FDBA74", whiteSpace: "nowrap", flexShrink: 0 }}>BINA BRAKE (SA)</span>
            <span style={{ fontFamily: V9_FONTS.stackMono, fontSize: 32, fontWeight: 800, color: "#FF8A3D", whiteSpace: "nowrap", flexShrink: 0 }}>100–110 BPM</span>
          </div>
          <div style={{ width: "100%", height: 14, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
            <div style={{ width: `${(92 * rollEase).toFixed(1)}%`, height: "100%", backgroundColor: "#FF6B4A" }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
            <span style={{ fontFamily: V9_FONTS.stackMono, fontSize: 23, color: "#7DD3FC", whiteSpace: "nowrap", flexShrink: 0 }}>BRAKE ON (REST)</span>
            <span style={{ fontFamily: V9_FONTS.stackMono, fontSize: 32, fontWeight: 800, color: "#38BDF8", whiteSpace: "nowrap", flexShrink: 0 }}>60–100 BPM</span>
          </div>
          <div style={{ width: "100%", height: 14, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
            <div style={{ width: `${(68 * (sub === "a" ? rollEase * 0.35 : 1)).toFixed(1)}%`, height: "100%", backgroundColor: "#38BDF8" }} />
          </div>
        </div>
      )}

      {scene === "06" && (
        <div
          style={{
            position: "absolute",
            left: 58,
            right: 58,
            bottom: 516,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "20px 26px",
            borderRadius: 22,
            backgroundColor: "rgba(24,14,4,0.86)",
            border: "1.5px solid rgba(252,211,77,0.58)",
          }}
        >
          <div>
            <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 22, color: "#FDE68A", whiteSpace: "nowrap" }}>PRIMARY PACEMAKER</div>
            <div style={{ fontSize: 42, fontWeight: 900, color: "#FFFFFF", whiteSpace: "nowrap" }}>SA NODE</div>
          </div>
          <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 42, fontWeight: 900, color: "#FBBF24", whiteSpace: "nowrap", flexShrink: 0 }}>
            100–110
            <span style={{ fontSize: 21, color: "#FDE68A", marginLeft: 8 }}>BPM</span>
          </div>
        </div>
      )}

      {scene === "07" && (
        <div
          style={{
            position: "absolute",
            left: 58,
            right: 58,
            top: 410,
            display: "flex",
            flexDirection: "column",
            gap: 24,
          }}
        >
          {[
            { name: "SA NODE", role: "MAIN GENERATOR", bpm: "100–110 BPM", color: "#FBBF24", active: true },
            { name: "AV NODE", role: "BACKUP #1", bpm: "40–60 BPM", color: "#38BDF8", active: sub === "b" || p > 0.35 },
            { name: "PURKINJE", role: "FINAL BACKUP #2", bpm: "20–40 BPM", color: "#34D399", active: sub === "b" && p > 0.22 },
          ].map((row, idx) => (
            <div key={row.name} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
              <div
                style={{
                  width: "100%",
                  padding: "22px 26px",
                  borderRadius: 24,
                  backgroundColor: "rgba(4,12,20,0.92)",
                  border: `2px solid ${row.color}`,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  opacity: row.active ? 1 : 0.28,
                  boxShadow: row.active ? `0 0 28px ${row.color}44` : undefined,
                }}
              >
                <div>
                  <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 20, color: row.color, whiteSpace: "nowrap" }}>{row.role}</div>
                  <div style={{ fontSize: 38, fontWeight: 900, color: "#FFFFFF", whiteSpace: "nowrap" }}>{row.name}</div>
                </div>
                <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 36, fontWeight: 900, color: row.color, whiteSpace: "nowrap", flexShrink: 0 }}>
                  {row.bpm}
                </div>
              </div>
              {idx < 2 && (
                <div style={{ width: 4, height: 26, borderRadius: 2, backgroundColor: row.color, opacity: row.active ? 0.65 : 0.2 }} />
              )}
            </div>
          ))}
        </div>
      )}

      {scene === "08" && (
        <div
          style={{
            position: "absolute",
            left: 58,
            right: 58,
            bottom: 516,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: 16,
          }}
        >
          <div style={{ padding: "18px 24px", borderRadius: 20, backgroundColor: "rgba(4,14,22,0.90)", border: "1.5px solid rgba(56,189,248,0.48)", flexShrink: 0 }}>
            <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 54, fontWeight: 900, color: "#38BDF8", lineHeight: 1, whiteSpace: "nowrap" }}>1895</div>
            <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 21, color: "#CBD5E1", marginTop: 6, whiteSpace: "nowrap" }}>OSKAR LANGENDORFF</div>
          </div>
          {sub === "b" && (
            <div style={{ padding: "14px 22px", borderRadius: 999, backgroundColor: "rgba(28,16,4,0.90)", border: "1.5px solid rgba(251,191,36,0.58)", flexShrink: 0 }}>
              <span style={{ fontFamily: V9_FONTS.stackMono, fontSize: 24, fontWeight: 700, color: "#FDE68A", whiteSpace: "nowrap" }}>O₂ + FLUID</span>
            </div>
          )}
        </div>
      )}

      {scene === "09" && (
        <div
          style={{
            position: "absolute",
            left: 58,
            right: 58,
            bottom: 516,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "22px 26px",
            borderRadius: 24,
            backgroundColor: "rgba(6,16,24,0.90)",
            border: "1.5px solid rgba(255,138,61,0.58)",
          }}
        >
          <div>
            <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 21, color: "#FDBA74", whiteSpace: "nowrap" }}>COLD ISCHEMIA LIMIT</div>
            <div style={{ fontSize: 34, fontWeight: 800, color: "#F8FAFC", whiteSpace: "nowrap" }}>DONOR HEART</div>
          </div>
          <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 60, fontWeight: 900, color: "#FF8A3D", whiteSpace: "nowrap", flexShrink: 0 }}>
            &lt; 4 HRS
          </div>
        </div>
      )}

      {scene === "10" && (
        <div
          style={{
            position: "absolute",
            left: 58,
            right: 58,
            bottom: 516,
            padding: "24px 28px",
            borderRadius: 24,
            backgroundColor: "rgba(5,15,24,0.92)",
            border: "1.5px solid rgba(255,138,61,0.48)",
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <span style={{ fontFamily: V9_FONTS.stackMono, fontSize: 22, color: "#7DD3FC", whiteSpace: "nowrap", flexShrink: 0 }}>NORMAL REST</span>
            <span style={{ fontFamily: V9_FONTS.stackMono, fontSize: 32, fontWeight: 800, color: "#38BDF8", whiteSpace: "nowrap", flexShrink: 0 }}>60–100 BPM</span>
          </div>
          <div style={{ width: "100%", height: 14, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
            <div style={{ width: `${(65 * rollEase).toFixed(1)}%`, height: "100%", backgroundColor: "#38BDF8" }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <span style={{ fontFamily: V9_FONTS.stackMono, fontSize: 22, color: "#FDBA74", whiteSpace: "nowrap", flexShrink: 0 }}>TRANSPLANT</span>
            <span style={{ fontFamily: V9_FONTS.stackMono, fontSize: 32, fontWeight: 800, color: "#FF8A3D", whiteSpace: "nowrap", flexShrink: 0 }}>90–100+ BPM</span>
          </div>
          <div style={{ width: "100%", height: 14, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
            <div style={{ width: `${(92 * (sub === "a" ? rollEase * 0.45 : 1)).toFixed(1)}%`, height: "100%", backgroundColor: "#FF6B4A" }} />
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
