import { CameraMotionBlur } from "@remotion/motion-blur";
import { noise2D } from "@remotion/noise";
import { evolvePath } from "@remotion/paths";
import React from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  OffthreadVideo,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import type { SceneModuleProps } from "./sceneTypes";

const clampOpt = { extrapolateLeft: "clamp" as const, extrapolateRight: "clamp" as const };

/**
 * Universal Topic-Agnostic Real Footage & Photoreal Plate Stage.
 * Combines real video clips (`OffthreadVideo` from NASA/Wikimedia/Archive.org/Pixabay)
 * or high-res photo/Google Flow image plates (`Img`) with:
 *   - `@remotion/noise` (`noise2D`) organic handheld camera micro-drift
 *   - `@remotion/paths` (`evolvePath`) self-drawing SVG accent/callout line
 *   - `@remotion/motion-blur` (`CameraMotionBlur`, opt-in via `shutterBlur: true`)
 *   - Safe-zone responsive typography (`9:16` top >= 256px / bottom >= 400px clear)
 */
export const RealMediaDocStage: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const beatFrames = Math.max(20, Math.round(beat.durationSec * fps));
  const p = Math.min(1, Math.max(0, frame / beatFrames));
  const vd = beat.visualData || {};

  const src = String(vd.realMediaSrc || vd.bgImagePath || vd.videoBrollPath || "");
  const isVideo = vd.realMediaKind
    ? vd.realMediaKind === "video"
    : /\.(mp4|webm|mov)$/i.test(src);

  // Organic handheld micro-drift (never robotic linear pan or dead static hold!)
  const driftX = noise2D(`${beat.id}-dx`, frame * 0.018, 0.2) * (isVertical ? 14 : 18);
  const driftY = noise2D(`${beat.id}-dy`, frame * 0.015, 1.7) * (isVertical ? 10 : 12);
  const driftRot = noise2D(`${beat.id}-dr`, frame * 0.012, 3.1) * 0.55;
  const baseScale = interpolate(p, [0, 1], [1.05, 1.15], {
    ...clampOpt,
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });

  const enterSp = spring({ frame, fps, config: { damping: 16, stiffness: 155 } });
  const drawP = interpolate(frame, [4, Math.min(34, Math.round(beatFrames * 0.55))], [0, 1], {
    ...clampOpt,
    easing: Easing.out(Easing.cubic),
  });

  const accentPath =
    vd.calloutPath || (isVertical ? "M 56 384 L 380 384" : "M 64 176 L 392 176");
  const evolved = evolvePath(drawP, accentPath);

  const headline = beat.typography?.headline || "";
  const statVal = vd.statValue || "";
  const statLabel = vd.statLabel || "";
  const credit = vd.mediaCredit || "";
  const safeSrc = src.startsWith("http://") || src.startsWith("https://") ? src : staticFile(src);

  const mediaLayer = (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#060B16" }}>
      {src ? (
        isVideo ? (
          <OffthreadVideo
            src={safeSrc}
            muted
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `translate3d(${driftX.toFixed(2)}px, ${driftY.toFixed(2)}px, 0) scale(${baseScale.toFixed(4)}) rotate(${driftRot.toFixed(2)}deg)`,
            }}
          />
        ) : (
          <Img
            src={safeSrc}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `translate3d(${driftX.toFixed(2)}px, ${driftY.toFixed(2)}px, 0) scale(${baseScale.toFixed(4)}) rotate(${driftRot.toFixed(2)}deg)`,
            }}
          />
        )
      ) : null}
    </AbsoluteFill>
  );

  return (
    <AbsoluteFill style={{ backgroundColor: "#060B16", overflow: "hidden" }}>
      {vd.shutterBlur ? (
        <CameraMotionBlur shutterAngle={180} samples={4}>
          {mediaLayer}
        </CameraMotionBlur>
      ) : (
        mediaLayer
      )}

      {/* Clean feathered top/bottom scrim only for text contrast (center photo stays vibrant & haze-free!) */}
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          background: isVertical
            ? "linear-gradient(180deg, rgba(6,10,18,0.44) 0%, rgba(6,10,18,0.0) 26%, rgba(6,10,18,0.0) 70%, rgba(6,10,18,0.48) 100%)"
            : "linear-gradient(180deg, rgba(6,10,18,0.38) 0%, rgba(6,10,18,0.0) 26%, rgba(6,10,18,0.0) 72%, rgba(6,10,18,0.46) 100%)",
        }}
      />

      {/* Optional explicit callout path (`@remotion/paths`) — omit stray red line when no custom path set */}
      {Boolean(vd.calloutPath) && (
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 14 }}
        >
          <path
            d={accentPath}
            fill="none"
            stroke={palette.danger || "#FACC15"}
            strokeWidth={isVertical ? 5 : 4}
            strokeLinecap="round"
            strokeDasharray={evolved.strokeDasharray}
            strokeDashoffset={evolved.strokeDashoffset}
          />
        </svg>
      )}

      {/* Clean frameless 2027 headline & stat callout (zero bulky opaque box, generous overscan-safe margin!) */}
      {(headline || statVal || statLabel) && (
        <div
          style={{
            position: "absolute",
            top: isVertical ? 164 : 48,
            left: isVertical ? 76 : 64,
            maxWidth: isVertical ? width - 152 : Math.round(width * 0.48),
            borderLeft: "5px solid #FACC15",
            padding: isVertical ? "6px 0 6px 20px" : "4px 0 4px 18px",
            opacity: Math.min(1, enterSp * 1.4),
            transform: `translate3d(${((1 - enterSp) * -18).toFixed(1)}px, 0, 0)`,
            pointerEvents: "none",
            zIndex: 16,
          }}
        >
          {statLabel && (
            <div style={{ textShadow: "0 2px 10px rgba(0,0,0,0.88)" }}>
              <HinglishText text={statLabel} sizePx={isVertical ? 22 : 16} variant="mono" weight={800} color="#FACC15" />
            </div>
          )}
          {statVal && (
            <div style={{ marginTop: 2, textShadow: "0 4px 18px rgba(0,0,0,0.92)" }}>
              <HinglishText text={statVal} sizePx={isVertical ? 64 : 48} variant="display" weight={900} color="#FFFFFF" />
            </div>
          )}
          {headline && headline !== statVal && (
            <div style={{ marginTop: 4, textShadow: "0 3px 14px rgba(0,0,0,0.92)" }}>
              <HinglishText text={headline} sizePx={isVertical ? 32 : 24} variant="body" weight={700} color="#F1F5F9" />
            </div>
          )}
        </div>
      )}

      {/* Optional real external source attribution pill (hide internal FRESH PLATE placeholder) */}
      {credit && credit.trim().toUpperCase() !== "FRESH PLATE" && (
        <div
          style={{
            position: "absolute",
            top: isVertical ? 260 : 48,
            right: isVertical ? 56 : 64,
            backgroundColor: "rgba(6, 11, 22, 0.8)",
            border: "1px solid rgba(255,255,255,0.28)",
            padding: "6px 12px",
            borderRadius: 6,
            opacity: Math.min(0.92, enterSp),
            pointerEvents: "none",
            zIndex: 16,
          }}
        >
          <HinglishText text={credit} sizePx={isVertical ? 14 : 12} variant="mono" weight={700} color="#CBD5E1" />
        </div>
      )}
    </AbsoluteFill>
  );
};
