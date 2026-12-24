import { Lottie, type LottieAnimationData } from "@remotion/lottie";
import React, { useEffect, useState } from "react";
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

const _lottieCache = new Map<string, LottieAnimationData>();

function useLottieJson(src?: string): LottieAnimationData | null {
  const [data, setData] = useState<LottieAnimationData | null>(() => (src ? _lottieCache.get(src) ?? null : null));

  useEffect(() => {
    if (!src) {
      setData(null);
      return;
    }
    const cached = _lottieCache.get(src);
    if (cached) {
      setData(cached);
      return;
    }
    const handle = delayRender(`Lottie JSON load: ${src}`);
    const url = src.startsWith("http://") || src.startsWith("https://") || src.startsWith("/") ? src : staticFile(src);
    let cancelled = false;
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed loading Lottie JSON ${src}: ${res.status}`);
        return res.json() as Promise<LottieAnimationData>;
      })
      .then((json) => {
        _lottieCache.set(src, json);
        if (!cancelled) setData(json);
        continueRender(handle);
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) setData(null);
        continueRender(handle);
      });
    return () => {
      cancelled = true;
    };
  }, [src]);

  return data;
}

/**
 * Real AE / Bodymovin Lottie Keyframe Stage (`@remotion/lottie` + `lottie-web`):
 * - When `beat.visualData?.lottieSrc` is provided, renders the exact `.json` Lottie timeline
 *   frame-synchronously (zero wall-clock drift!).
 * - When omitted, cleanly falls back to the deterministic SVG vector puppet rig.
 */
export const LottieRiveStage: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const sec = frame / Math.max(1, fps);

  const lottieSrc = beat.visualData?.lottieSrc;
  const lottieSpeed = beat.visualData?.lottieSpeed ?? 1;
  const animationData = useLottieJson(lottieSrc);

  const cardPop = getCurveProgress(frame, fps, "POP_OVER", 16, 0);
  const propCrash = getCurveProgress(frame, fps, "CRASH_IN", 12, 3);
  const bobY = Math.sin(sec * 3.8) * 10;
  const armWaveDeg = Math.sin(sec * 5.2) * 16;
  const wheelSpin = interpolate(frame, [0, Math.max(30, beat.durationSec * fps)], [0, 360]);

  const stamp = beat.visualData?.stampText || (animationData ? "LOTTIE KEYFRAME STAGE" : "VECTOR STORY STAGE");
  const headline = beat.typography?.headline || beat.visualData?.statValue || "ACTION BEAT";
  const caption = beat.visualData?.caption || beat.visualData?.statLabel || "KINETIC STORYTELLING";

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.bg,
        padding: isVertical ? "88px 48px 280px" : "48px 64px 124px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        overflow: "hidden",
      }}
    >
      {/* Kinetic Speech Bubble Headline */}
      <div
        style={{
          backgroundColor: palette.sheet,
          border: `3px solid ${palette.ink}`,
          borderRadius: 24,
          boxShadow: `7px 7px 0 ${palette.ink}`,
          padding: isVertical ? "18px 24px" : "16px 26px",
          maxWidth: isVertical ? "100%" : "72%",
          transform: `scale(${Math.max(0.75, cardPop).toFixed(4)})`,
          zIndex: 4,
        }}
      >
        <HinglishText text={stamp} sizePx={isVertical ? 17 : 13} variant="mono" weight={800} color={palette.danger} />
        <div style={{ marginTop: 4 }}>
          <HinglishText text={headline} sizePx={isVertical ? 44 : 36} variant="display" weight={900} color={palette.ink} />
        </div>
      </div>

      {/* Real Lottie `.json` Animation OR Articulated Vector Puppet Fallback */}
      <div
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          marginTop: 14,
          marginBottom: 14,
        }}
      >
        {animationData ? (
          <div
            style={{
              width: isVertical ? "94%" : "74%",
              height: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Lottie
              animationData={animationData}
              playbackRate={lottieSpeed}
              loop
              style={{ width: "100%", height: "100%" }}
            />
          </div>
        ) : (
          <svg viewBox="0 0 640 360" style={{ width: isVertical ? "96%" : "78%", height: "100%" }}>
            {/* Ground Shadow */}
            <ellipse cx="320" cy="318" rx={120} ry={16} fill={palette.ink} fillOpacity={0.18} />

            {/* Rotating Vector Cog */}
            <g transform={`translate(140, 175) rotate(${wheelSpin.toFixed(1)})`}>
              <circle cx="0" cy="0" r="56" fill={palette.accent} stroke={palette.ink} strokeWidth="5" />
              {[0, 45, 90, 135, 180, 225, 270, 315].map((ang) => (
                <rect
                  key={ang}
                  x="-9"
                  y="-70"
                  width="18"
                  height="20"
                  rx="4"
                  fill={palette.accent}
                  stroke={palette.ink}
                  strokeWidth="4"
                  transform={`rotate(${ang})`}
                />
              ))}
              <circle cx="0" cy="0" r="18" fill={palette.sheet} stroke={palette.ink} strokeWidth="4" />
            </g>

            {/* Expressive Character Mascot */}
            <g transform={`translate(340, ${(185 + bobY).toFixed(1)}) scale(${Math.max(0.7, propCrash).toFixed(3)})`}>
              <rect x="-56" y="-20" width="112" height="122" rx="28" fill={palette.danger} stroke={palette.ink} strokeWidth="5" />
              <g transform={`translate(52, 8) rotate(${armWaveDeg.toFixed(1)})`}>
                <rect x="0" y="-10" width="68" height="22" rx="11" fill={palette.sheet} stroke={palette.ink} strokeWidth="4" />
              </g>
              <circle cx="0" cy="-64" r="52" fill={palette.sheet} stroke={palette.ink} strokeWidth="5" />
              <circle cx="-18" cy="-70" r="7" fill={palette.ink} />
              <circle cx="18" cy="-70" r="7" fill={palette.ink} />
              <path d="M -18 -46 Q 0 -30 18 -46" fill="none" stroke={palette.ink} strokeWidth="5" strokeLinecap="round" />
            </g>

            {/* Kinetic Impact Callout Badge */}
            <g transform={`translate(505, ${(140 - bobY * 0.6).toFixed(1)}) scale(${Math.max(0.6, cardPop).toFixed(3)})`}>
              <polygon
                points="0,-54 18,-18 58,-22 28,8 48,46 8,24 -22,52 -16,12 -56,-6 -16,-22"
                fill="#FACC15"
                stroke={palette.ink}
                strokeWidth="4"
              />
            </g>
          </svg>
        )}
      </div>

      {/* Bottom Tag Pill */}
      <div
        style={{
          alignSelf: "flex-start",
          backgroundColor: palette.accent,
          border: `2px solid ${palette.ink}`,
          boxShadow: `4px 4px 0 ${palette.ink}`,
          padding: "8px 18px",
        }}
      >
        <HinglishText text={caption} sizePx={isVertical ? 20 : 16} variant="mono" weight={800} color="#FBF8F0" />
      </div>
    </AbsoluteFill>
  );
};
