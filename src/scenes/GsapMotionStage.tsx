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
import { getCurveProgress } from "../core/motionCurves.v9";
import { LiquidGlassReel } from "./LiquidGlassReel";
import { PDoomMusicVideo60 } from "./PDoomMusicVideo60";
import { PDoomTypographyReel } from "./PDoomTypographyReel";
import { HeartWithoutBrainReel } from "./HeartWithoutBrainReel";
import { MayankHeart25DStage } from "./MayankHeart25DStage";
import { CtHeartThreeTest3D } from "./three/CtHeartThreeTest3D";
import { ZackMultiScaleTest3D } from "./three/ZackMultiScaleTest3D";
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
export const GsapMotionStage: React.FC<SceneModuleProps> = (props) => {
  const { beat, palette } = props;
  if (beat.visualData?.gsapPreset?.startsWith("glass_")) {
    return <LiquidGlassReel {...props} />;
  }
  if (beat.visualData?.gsapPreset?.startsWith("pdoom_mv60_")) {
    return <PDoomMusicVideo60 {...props} />;
  }
  if (beat.visualData?.gsapPreset?.startsWith("pdoom_")) {
    return <PDoomTypographyReel {...props} />;
  }
  if (beat.visualData?.gsapPreset?.startsWith("heart_doc_")) {
    return <HeartWithoutBrainReel {...props} />;
  }
  if (beat.visualData?.gsapPreset?.startsWith("mayank_heart_")) {
    return <MayankHeart25DStage {...props} />;
  }
  if (beat.visualData?.gsapPreset?.startsWith("ct_heart_three_")) {
    return <CtHeartThreeTest3D {...props} />;
  }
  if (beat.visualData?.gsapPreset?.startsWith("zack_multiscale_")) {
    return <ZackMultiScaleTest3D {...props} />;
  }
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
  const gsapPreset = beat.visualData?.gsapPreset || "morph_trace";
  const typeLen = Math.max(4, headline.length);
  const typedCount = Math.max(1, Math.round(interpolate(frame, [8, Math.min(48, beatFrames - 8)], [0, typeLen], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })));
  const typedQuery = headline.slice(0, typedCount);
  const enterCard = getCurveProgress(frame, fps, "POP_OVER", 16, 4);
  const replyProgress = getCurveProgress(frame, fps, "SNAP_SETTLE", 18, Math.min(28, Math.round(beatFrames * 0.35)));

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

      {/* Center Stage: MorphSVG / Prompt Bar / AI Chat Sim */}
      {gsapPreset === "prompt_bar" ? (
        <div
          style={{
            backgroundColor: palette.sheet,
            border: `2px solid ${palette.ink}`,
            boxShadow: `8px 8px 0 ${palette.ink}`,
            padding: isVertical ? "32px 24px" : "36px 44px",
            display: "flex",
            flexDirection: "column",
            gap: 22,
            transform: `translate3d(0, ${((1 - enterCard) * 28).toFixed(1)}px, 0) scale(${(0.95 + enterCard * 0.05).toFixed(4)})`,
          }}
        >
          <HinglishText text={beat.visualData?.statLabel || "QUERY DISPATCH"} sizePx={isVertical ? 20 : 16} variant="mono" weight={800} color={palette.accent} />
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
              border: `2px solid ${palette.ink}`,
              backgroundColor: palette.bg,
              padding: isVertical ? "18px 20px" : "20px 26px",
            }}
          >
            <HinglishText text={`${typedQuery}|`} sizePx={isVertical ? 30 : 28} variant="mono" weight={700} color={palette.ink} />
            <div
              style={{
                width: isVertical ? 44 : 48,
                height: isVertical ? 44 : 48,
                backgroundColor: palette.danger,
                border: `2px solid ${palette.ink}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <HinglishText text="→" sizePx={26} variant="display" weight={900} color={palette.sheet} />
            </div>
          </div>
          <HinglishText text={statVal} sizePx={isVertical ? 28 : 24} variant="display" weight={900} color={palette.danger} />
        </div>
      ) : gsapPreset === "ai_chat_sim" ? (
        <div
          style={{
            backgroundColor: palette.sheet,
            border: `2px solid ${palette.ink}`,
            boxShadow: `8px 8px 0 ${palette.ink}`,
            padding: isVertical ? "26px 22px" : "28px 36px",
            display: "flex",
            flexDirection: "column",
            gap: 20,
          }}
        >
          <div
            style={{
              alignSelf: "flex-end",
              maxWidth: "82%",
              backgroundColor: palette.accent,
              border: `2px solid ${palette.ink}`,
              boxShadow: `4px 4px 0 ${palette.ink}`,
              padding: "14px 20px",
              opacity: Math.min(1, enterCard),
              transform: `translate3d(0, ${((1 - enterCard) * 18).toFixed(1)}px, 0)`,
            }}
          >
            <HinglishText text={headline} sizePx={isVertical ? 28 : 24} variant="editorial" weight={800} color={palette.sheet} />
          </div>
          <div
            style={{
              alignSelf: "flex-start",
              width: "86%",
              backgroundColor: palette.bg,
              border: `2px solid ${palette.ink}`,
              boxShadow: `4px 4px 0 ${palette.ink}`,
              padding: "16px 20px",
              opacity: Math.min(1, replyProgress),
              transform: `translate3d(0, ${((1 - replyProgress) * 18).toFixed(1)}px, 0)`,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <HinglishText text={beat.typography?.subline || beat.narration} sizePx={isVertical ? 24 : 20} variant="editorial" weight={700} color={palette.ink} />
            <div style={{ width: `${Math.round(35 + replyProgress * 60)}%`, height: 6, backgroundColor: palette.danger }} />
          </div>
        </div>
      ) : (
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
      )}
    </AbsoluteFill>
  );
};
