import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { continuousCameraDrift, getCurveProgress } from "../core/motionCurves.v9";
import type { MotionCurveId } from "../types/episode.v9";

export type ParallaxPlane = "bg_backdrop" | "mid_architecture" | "fg_hero" | "overlay_hud";

export const PARALLAX_FACTORS: Record<ParallaxPlane, number> = {
  bg_backdrop: 0.25,
  mid_architecture: 0.65,
  fg_hero: 1.0,
  overlay_hud: 1.15,
};

export interface CameraTarget {
  x: number;
  y: number;
  zoom: number;
}

/**
 * Project a logical world-space point into bounded screen coordinates inside the current viewport.
 * Eliminates oversized 12,000x6,000 Chromium DOM surfaces that stall swangle software rendering.
 */
export function projectWorldToScreen(
  worldX: number,
  worldY: number,
  plane: ParallaxPlane,
  camera: CameraTarget,
  viewportW: number,
  viewportH: number,
): { sx: number; sy: number; scale: number; visible: boolean } {
  const factor = PARALLAX_FACTORS[plane];
  const sx = viewportW * 0.5 + (worldX - camera.x * factor) * camera.zoom;
  const sy = viewportH * 0.5 + (worldY - camera.y * factor) * camera.zoom;
  const margin = 320;
  const visible =
    sx >= -margin &&
    sx <= viewportW + margin &&
    sy >= -margin &&
    sy <= viewportH + margin;
  return { sx, sy, scale: camera.zoom, visible };
}

export interface MasterCameraWorldProps {
  curve: MotionCurveId;
  enterFrames: number;
  beatDurationFrames?: number;
  darkPolarity?: boolean;
  bgColor: string;
  carbonColor?: string;
  whipGhostActive?: boolean;
  children: React.ReactNode;
}

/**
 * Viewport-clamped continuous camera container with deterministic breathing drift,
 * smooth entrance push, and optional CSS ghost-clone whip-pan (ZERO SVG blur filters).
 */
export const MasterCameraWorld: React.FC<MasterCameraWorldProps> = ({
  curve,
  enterFrames,
  beatDurationFrames,
  darkPolarity = false,
  bgColor,
  carbonColor = "#111215",
  whipGhostActive = false,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width, height } = useVideoConfig();
  const effectiveDuration = beatDurationFrames ?? durationInFrames;

  const enterP = getCurveProgress(frame, fps, curve, enterFrames, 0);
  const drift = continuousCameraDrift(frame, effectiveDuration, 0.045);

  const tx = (1 - enterP) * (curve === "WHIP_PAN" ? width * 0.14 : 28);
  const ty = (1 - enterP) * (curve === "SPRING_SLAM" ? -18 : 12);
  const microX = Math.sin(frame * 0.04) * 3.5;
  const microY = Math.cos(frame * 0.031) * 2.5;

  const surfaceBg = darkPolarity ? carbonColor : bgColor;
  const showWhipGhost = (whipGhostActive || curve === "WHIP_PAN") && frame < 10;

  const grainShiftX = ((Math.floor(frame / 2) * 37) % 120) - 60;
  const grainShiftY = ((Math.floor(frame / 2) * 53) % 120) - 60;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: surfaceBg,
        overflow: "hidden",
      }}
    >
      {/* Subtle 2.5D grid / archival texture */}
      <AbsoluteFill
        style={{
          backgroundImage: darkPolarity
            ? "radial-gradient(rgba(255,255,255,0.05) 1px, transparent 1px)"
            : "radial-gradient(rgba(20,17,14,0.06) 1px, transparent 1px)",
          backgroundSize: `${Math.round(width * 0.025)}px ${Math.round(width * 0.025)}px`,
          transform: `translate3d(${(microX * 0.25).toFixed(2)}px, ${(microY * 0.25).toFixed(2)}px, 0) scale(${(1 + (drift - 1) * 0.35).toFixed(4)})`,
        }}
      />

      {/* Active mid + fg transformed world bounded cleanly to viewport */}
      <AbsoluteFill
        style={{
          transform: `translate3d(${(tx + microX).toFixed(2)}px, ${(ty + microY).toFixed(2)}px, 0) scale(${drift.toFixed(4)})`,
          transformOrigin: "50% 50%",
        }}
      >
        {children}
      </AbsoluteFill>

      {/* CSS ghost-trail directional smears during fast whip pans (ZERO GaussianBlur) */}
      {showWhipGhost && (
        <>
          <AbsoluteFill
            style={{
              opacity: Math.max(0, 0.24 * (1 - frame / 10)),
              transform: `translate3d(${Math.round((1 - frame / 10) * 64)}px, 0, 0)`,
              pointerEvents: "none",
            }}
          >
            {children}
          </AbsoluteFill>
          <AbsoluteFill
            style={{
              opacity: Math.max(0, 0.12 * (1 - frame / 10)),
              transform: `translate3d(${Math.round((1 - frame / 10) * 124)}px, 0, 0)`,
              pointerEvents: "none",
            }}
          >
            {children}
          </AbsoluteFill>
        </>
      )}

      {/* Deterministic 12fps Subtle Film Grain / Analog Paper Texture */}
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          opacity: darkPolarity ? 0.055 : 0.04,
          backgroundImage:
            "repeating-radial-gradient(circle at 0 0, transparent 0, rgba(20,17,14,0.35) 1px, transparent 2px)",
          backgroundSize: "6px 6px",
          transform: `translate3d(${grainShiftX}px, ${grainShiftY}px, 0)`,
        }}
      />

      {/* Subtle directional vignette without crushing image contrast */}
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          background:
            height > width
              ? "linear-gradient(180deg, rgba(17,18,21,0.05) 0%, transparent 18%, transparent 72%, rgba(17,18,21,0.22) 100%)"
              : "radial-gradient(circle at 50% 48%, transparent 62%, rgba(17,18,21,0.16) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};
