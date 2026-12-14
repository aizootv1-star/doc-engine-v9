import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { ArticulatedCharacter } from "../characters/ArticulatedCharacter";
import { HinglishText } from "../core/HinglishTypography";
import { RoughHighlighter } from "../core/RoughHighlighter";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Narrative Split Presenter:
 * - On `shock_freight_chart`: Articulated shocked character reacting beside a skyrocketing `+1,900%` animated SVG area graph!
 * - On `duty_stamper`: Animated Finance Ministry dossier with yellow highlighter + wooden Stamper Arm slamming `"0% DUTY"`!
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
      <AbsoluteFill
        style={{
          backgroundColor: "#111215",
          backgroundImage:
            "radial-gradient(circle at 26% 60%, rgba(200, 50, 26, 0.20) 0%, rgba(17, 18, 21, 0) 56%), linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)",
          backgroundSize: "100% 100%, 48px 48px, 48px 48px",
          overflow: "hidden",
        }}
      >
        {/* Left: Shocked Reaction Character (`ArticulatedCharacter`) */}
        <div
          style={{
            position: "absolute",
            left: isVertical ? width * 0.14 : 44,
            top: isVertical ? 120 : undefined,
            bottom: isVertical ? undefined : 0,
            width: isVertical ? width * 0.72 : width * 0.38,
            height: isVertical ? height * 0.32 : height * 0.78,
            zIndex: 20,
          }}
        >
          <ArticulatedCharacter action="shocked_reaction" globalFrame={globalFrame} voRig={voRig} accentColor={palette.danger} />
        </div>

        {/* Right: Surging +1,900% Exponential Freight Shock Chart */}
        <div
          style={{
            position: "absolute",
            top: isVertical ? Math.round(height * 0.45) : 76,
            right: isVertical ? 64 : 64,
            left: isVertical ? 64 : Math.round(width * 0.43),
            backgroundColor: "#FBF8F0",
            border: `3px solid ${palette.danger}`,
            boxShadow: `10px 10px 0 ${palette.danger}`,
            padding: isVertical ? 28 : 36,
            opacity: p,
          }}
        >
          <HinglishText text="WEST COAST SPOT FREIGHT" sizePx={20} variant="mono" color={palette.accent} />
          <div style={{ display: "flex", alignItems: "baseline", gap: 18, marginTop: 6 }}>
            <HinglishText text="+1,900%" sizePx={isVertical ? 84 : 74} variant="display" color={palette.danger} />
            <HinglishText text="SPIKE" sizePx={32} variant="mono" weight={700} color={palette.ink} />
          </div>

          {/* Animated Skyrocketing Curve */}
          <svg viewBox="0 0 560 220" preserveAspectRatio="none" style={{ width: "100%", height: isVertical ? 220 : 250, marginTop: 14, display: "block" }}>
            <line x1="20" y1="60" x2="540" y2="60" stroke="rgba(20,17,14,0.12)" strokeWidth="2" strokeDasharray="6 6" />
            <line x1="20" y1="125" x2="540" y2="125" stroke="rgba(20,17,14,0.12)" strokeWidth="2" strokeDasharray="6 6" />
            <line x1="20" y1="190" x2="540" y2="190" stroke="#14110E" strokeWidth="3" />
            <line x1="20" y1="20" x2="20" y2="190" stroke="#14110E" strokeWidth="3" />
            <path
              d="M20 185 L140 182 L240 176 L340 158 L420 105 L520 26"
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

  // `duty_stamper` or default: Animated Mechanical Stamper Arm slamming "0% DUTY" on Customs File
  const stampDrop = getCurveProgress(frame, fps, "SPRING_SLAM", 14, Math.round(beatFrames * 0.32));
  const impactShake = stampDrop > 0.7 && stampDrop < 0.98 ? Math.sin(frame * 2.1) * 4 : 0;

  return (
    <AbsoluteFill style={{ transform: `translate3d(0, ${impactShake.toFixed(1)}px, 0)` }}>
      {/* Right Exhibit Dossier beside Host (`SPLIT_EVIDENCE` host rendered by MainV9) */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? Math.round(height * 0.47) : 82,
          right: isVertical ? 64 : 64,
          left: isVertical ? 64 : Math.round(width * 0.43),
          backgroundColor: palette.sheet,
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

        {/* Highlighted document rows */}
        <div style={{ marginTop: 18, padding: "12px 16px", backgroundColor: "#FEF08A", borderLeft: `6px solid ${palette.ink}` }}>
          <HinglishText text="40 PETROCHEMICAL TARIFF LINES: METHANOL, STYRENE, PVC" sizePx={20} variant="mono" weight={700} color={palette.ink} />
        </div>

        {beat.visualData?.caption && (
          <div style={{ marginTop: 16 }}>
            <HinglishText text={beat.visualData.caption} sizePx={isVertical ? 34 : 25} variant="body" weight={600} color={palette.ink} />
          </div>
        )}

        {/* Animated Red Ink Stamp + Wooden Handle pressing down */}
        <div
          style={{
            marginTop: 22,
            display: "flex",
            justifyContent: "flex-end",
            position: "relative",
          }}
        >
          <div
            style={{
              border: `5px solid ${palette.danger}`,
              padding: "10px 24px",
              backgroundColor: "rgba(251, 248, 240, 0.96)",
              transform: `rotate(-6deg) scale(${(1.65 - stampDrop * 0.65).toFixed(3)})`,
              opacity: Math.max(0.15, stampDrop),
            }}
          >
            <HinglishText text={beat.visualData?.statValue || "0% DUTY"} sizePx={36} variant="display" color={palette.danger} />
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
