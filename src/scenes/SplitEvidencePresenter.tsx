import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ArticulatedCharacter } from "../characters/ArticulatedCharacter";
import { HinglishText } from "../core/HinglishTypography";
import { RoughHighlighter } from "../core/RoughHighlighter";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Narrative Split Presenter:
 * - `shock_freight_chart`: Articulated shocked character grounded behind dark foreground edge beside rich shaded +1,900% dark area graph!
 * - `duty_stamper`: Side-pointing host (`TalkingHostRig` SPLIT_EVIDENCE) pointing at Finance Ministry Gazette Paper with sweeping highlighter stroke + wooden Stamper Arm!
 */
export const SplitEvidencePresenter: React.FC<SceneModuleProps> = ({ beat, palette, globalFrame, voRig }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const preset = beat.visualData?.actionPreset;
  const p = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);

  if (preset === "shock_freight_chart") {
    const spikeP = interpolate(frame, [4, Math.max(24, beatFrames * 0.72)], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    });
    const pathLen = 780;
    return (
      <AbsoluteFill style={{ backgroundColor: "#0D1117", overflow: "hidden" }}>
        {/* Textured nocturnal port shock atmosphere behind character & telemetry */}
        <AbsoluteFill style={{ opacity: 0.24 }}>
          <Img
            src={staticFile("assets/host/scene_supply_chain_locked.jpg")}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `scale(${(1.04 + frame * 0.0014).toFixed(4)})`,
            }}
          />
        </AbsoluteFill>
        <AbsoluteFill
          style={{
            background: "radial-gradient(circle at 24% 62%, rgba(200,50,26,0.24) 0%, rgba(13,17,23,0.88) 65%)",
          }}
        />

        {/* Left: Shocked Reaction Character (`ArticulatedCharacter`) */}
        <div
          style={{
            position: "absolute",
            left: isVertical ? width * 0.14 : 44,
            top: isVertical ? 120 : undefined,
            bottom: isVertical ? undefined : 0,
            width: isVertical ? width * 0.72 : width * 0.38,
            height: isVertical ? height * 0.32 : height * 0.8,
            zIndex: 20,
          }}
        >
          <ArticulatedCharacter action="shocked_reaction" globalFrame={globalFrame} voRig={voRig} accentColor={palette.danger} />
        </div>

        {/* Right: Shaded Editorial Freight Shock Graph Terminal */}
        <div
          style={{
            position: "absolute",
            top: isVertical ? Math.round(height * 0.45) : 72,
            right: isVertical ? 64 : 64,
            left: isVertical ? 64 : Math.round(width * 0.43),
            backgroundColor: "#FBF8F0",
            border: `3px solid ${palette.danger}`,
            boxShadow: `10px 10px 0 ${palette.danger}`,
            padding: isVertical ? 28 : 34,
            opacity: p,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <HinglishText text="WEST COAST SPOT FREIGHT" sizePx={19} variant="mono" color={palette.accent} />
            <div style={{ backgroundColor: "#C8321A", padding: "3px 10px" }}>
              <HinglishText text="LIVE SURGE" sizePx={15} variant="mono" weight={700} color="#FBF8F0" />
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 18, marginTop: 6 }}>
            <HinglishText text="+1,900%" sizePx={isVertical ? 84 : 74} variant="display" color={palette.danger} />
            <HinglishText text="SPIKE" sizePx={32} variant="mono" weight={700} color={palette.ink} />
          </div>

          <svg viewBox="0 0 560 230" preserveAspectRatio="none" style={{ width: "100%", height: isVertical ? 220 : 250, marginTop: 12, display: "block" }}>
            <defs>
              <linearGradient id="freightAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#C8321A" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#C8321A" stopOpacity="0.02" />
              </linearGradient>
              <clipPath id="freightRevealClip">
                <rect x="0" y="0" width={Math.round(560 * spikeP)} height="230" />
              </clipPath>
            </defs>

            <line x1="36" y1="55" x2="540" y2="55" stroke="rgba(20,17,14,0.12)" strokeWidth="2" strokeDasharray="6 6" />
            <line x1="36" y1="125" x2="540" y2="125" stroke="rgba(20,17,14,0.12)" strokeWidth="2" strokeDasharray="6 6" />
            <line x1="36" y1="195" x2="540" y2="195" stroke="#14110E" strokeWidth="3" />
            <line x1="36" y1="20" x2="36" y2="195" stroke="#14110E" strokeWidth="3" />
            <text x="6" y="60" fill="#475569" fontSize="13" fontWeight="700" fontFamily="V9Mono, monospace">20x</text>
            <text x="6" y="130" fill="#475569" fontSize="13" fontWeight="700" fontFamily="V9Mono, monospace">10x</text>
            <text x="10" y="198" fill="#475569" fontSize="13" fontWeight="700" fontFamily="V9Mono, monospace">1x</text>

            <path
              d="M36 190 L145 186 L245 178 L345 158 L425 104 L520 26 L520 195 L36 195 Z"
              fill="url(#freightAreaGrad)"
              clipPath="url(#freightRevealClip)"
            />
            <path
              d="M36 190 L145 186 L245 178 L345 158 L425 104 L520 26"
              fill="none"
              stroke={palette.danger}
              strokeWidth="8"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={pathLen}
              strokeDashoffset={Math.round(pathLen * (1 - spikeP))}
            />
            {spikeP > 0.85 && (
              <circle cx="520" cy="26" r={10 + Math.sin(frame * 0.4) * 3} fill={palette.danger} stroke="#14110E" strokeWidth="3" />
            )}
          </svg>
        </div>
      </AbsoluteFill>
    );
  }

  // `duty_stamper`: Animated Finance Ministry Gazette Paper + Sweeping Yellow Highlighter + Wooden Stamper
  const stampDrop = getCurveProgress(frame, fps, "SPRING_SLAM", 14, Math.round(beatFrames * 0.34));
  const highlightSweep = interpolate(frame, [6, Math.round(beatFrames * 0.32)], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const impactShake = stampDrop > 0.7 && stampDrop < 0.98 ? Math.sin(frame * 2.1) * 4 : 0;

  return (
    <AbsoluteFill style={{ transform: `translate3d(0, ${impactShake.toFixed(1)}px, 0)` }}>
      <div
        style={{
          position: "absolute",
          top: isVertical ? Math.round(height * 0.47) : 78,
          right: isVertical ? 64 : 64,
          left: isVertical ? 64 : Math.round(width * 0.43),
          backgroundColor: "#FAF6EB",
          backgroundImage:
            "repeating-linear-gradient(180deg, transparent 0px, transparent 34px, rgba(20,17,14,0.06) 34px, rgba(20,17,14,0.06) 35px)",
          border: `3px solid ${palette.ink}`,
          boxShadow: `10px 10px 0 ${palette.ink}`,
          padding: isVertical ? 30 : 38,
          transform: `translate3d(${Math.round((1 - p) * 50)}px, 0, 0)`,
          opacity: p,
        }}
      >
        <HinglishText text="GOVT GAZETTE // NOTIFICATION 12/2026" sizePx={18} variant="mono" color={palette.accent} />
        <div style={{ marginTop: 10 }}>
          <HinglishText
            text={beat.typography?.headline || "CUSTOMS DUTY CUT"}
            sizePx={isVertical ? 64 : 52}
            variant="display"
            color={palette.ink}
          />
          <RoughHighlighter width={340} height={18} kind="underline" color={palette.danger} startFrame={10} />
        </div>

        <div
          style={{
            marginTop: 18,
            padding: "12px 16px",
            borderLeft: `6px solid ${palette.ink}`,
            position: "relative",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              width: `${highlightSweep.toFixed(1)}%`,
              backgroundColor: "#FEF08A",
              zIndex: 0,
            }}
          />
          <div style={{ position: "relative", zIndex: 1 }}>
            <HinglishText text="40 PETROCHEMICAL TARIFF LINES: METHANOL, STYRENE, PVC" sizePx={20} variant="mono" weight={700} color={palette.ink} />
          </div>
        </div>

        {beat.visualData?.caption && (
          <div style={{ marginTop: 16 }}>
            <HinglishText text={beat.visualData.caption} sizePx={isVertical ? 34 : 25} variant="body" weight={600} color={palette.ink} />
          </div>
        )}

        <div style={{ marginTop: 22, display: "flex", justifyContent: "flex-end", position: "relative" }}>
          <div
            style={{
              border: `5px solid ${palette.danger}`,
              padding: "10px 24px",
              backgroundColor: "rgba(251, 248, 240, 0.96)",
              transform: `rotate(-6deg) scale(${(1.65 - stampDrop * 0.65).toFixed(3)})`,
              opacity: Math.max(0.15, stampDrop),
            }}
          >
            <HinglishText text="0% DUTY / 40 ITEMS" sizePx={isVertical ? 38 : 30} variant="mono" weight={700} color={palette.danger} />
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
