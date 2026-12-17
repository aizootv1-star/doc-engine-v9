import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  GsapDrawTracePanel,
  GsapMorphSymbol,
  GsapWiggleStamp,
  MORPH_PATHS,
  deterministicDecryptText,
  type GsapMorphPairId,
} from "../core/GsapMotionKit";
import { HinglishText } from "../core/HinglishTypography";
import type { SceneModuleProps } from "./sceneTypes";

function inferMorphPair(beat: SceneModuleProps["beat"]): GsapMorphPairId {
  if (beat.visualData?.gsapMorphPair) return beat.visualData.gsapMorphPair;
  const blob = `${beat.narration} ${beat.typography?.headline || ""}`.toLowerCase();
  if (/chip|silicon|processor|die|ai|wafer/.test(blob)) return "chip_to_globe";
  if (/lock|security|shield|ban|block/.test(blob)) return "lock_to_shield";
  if (/vault|bank|reserve|treasury|key/.test(blob)) return "vault_to_key";
  if (/factory|plant|grid|power|energy/.test(blob)) return "factory_to_spark";
  return "barrel_to_coin";
}

/**
 * Deterministic `@remotion/gsap` (`MorphSVG` + `DrawSVG` + `MotionPath` + `CustomWiggle`)
 * editorial transformation stage in Praman-Rekha Daylight Mineral Paper polarity.
 */
export const GsapMotionStage: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const durSec = beatFrames / Math.max(1, fps);

  const pair = inferMorphPair(beat);
  const morphMeta = MORPH_PATHS[pair];
  const decryptP = interpolate(frame, [4, Math.min(34, beatFrames - 4)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const headline = beat.typography?.headline || beat.visualData?.caption || "MECHANISM SHIFT";
  const decodedHeadline = deterministicDecryptText(headline, decryptP, beat.id);
  const statVal = beat.visualData?.statValue || "SHIFT";
  const stampText = beat.visualData?.stampText || "GSAP VECTOR TRACE";

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.bg,
        padding: isVertical ? "88px 48px 280px" : "46px 64px 120px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        overflow: "hidden",
      }}
    >
      {/* Top Header Strip + CustomWiggle Telemetry Stamp */}
      <div
        style={{
          display: "flex",
          flexDirection: isVertical ? "column" : "row",
          justifyContent: "space-between",
          alignItems: isVertical ? "flex-start" : "center",
          gap: 16,
        }}
      >
        <div
          style={{
            backgroundColor: palette.sheet,
            border: `2px solid ${palette.ink}`,
            boxShadow: `6px 6px 0 ${palette.ink}`,
            padding: isVertical ? "16px 20px" : "14px 22px",
            maxWidth: isVertical ? "100%" : "64%",
          }}
        >
          <HinglishText
            text={`${morphMeta.fromLabel}  ->  ${morphMeta.toLabel}`}
            sizePx={isVertical ? 18 : 14}
            variant="mono"
            weight={800}
            color={palette.danger}
          />
          <div style={{ marginTop: 4 }}>
            <HinglishText
              text={decodedHeadline}
              sizePx={isVertical ? 44 : 34}
              variant="display"
              weight={900}
              color={palette.ink}
            />
          </div>
        </div>
        <GsapWiggleStamp label={stampText} accentHex={palette.danger} />
      </div>

      {/* Center Stage: MorphSVG Symbol + DrawSVG/MotionPath Schematic Curve */}
      <div
        style={{
          display: "flex",
          flexDirection: isVertical ? "column" : "row",
          alignItems: "center",
          justifyContent: "center",
          gap: isVertical ? 24 : 44,
          backgroundColor: palette.sheet,
          border: `2px solid ${palette.ink}`,
          boxShadow: `8px 8px 0 ${palette.ink}`,
          padding: isVertical ? "24px 20px" : "28px 36px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
          <GsapMorphSymbol
            pair={pair}
            sizePx={isVertical ? 168 : 196}
            fillHex={palette.danger}
            strokeHex={palette.ink}
            durationSec={durSec}
          />
          <HinglishText text={statVal} sizePx={isVertical ? 38 : 34} variant="display" weight={900} color={palette.accent} />
        </div>

        <div style={{ width: isVertical ? width - 144 : 560 }}>
          <GsapDrawTracePanel
            widthPx={isVertical ? Math.max(320, width - 144) : 560}
            heightPx={isVertical ? 180 : 220}
            strokeHex={palette.danger}
            nodeHex={palette.accent}
            durationSec={durSec}
          />
        </div>
      </div>
    </AbsoluteFill>
  );
};
