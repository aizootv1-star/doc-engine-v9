import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import {
  beatCameraPunch,
  continuousCameraDrift,
  dutchSlamRollDeg,
  getCurveProgress,
  linearOrbitalDrift,
  yoYoFocusTransform,
} from "../core/motionCurves.v9";
import type { CameraChoreography, LightingMode, MotionCurveId } from "../types/episode.v9";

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
  cameraMode?: CameraChoreography;
  lightingMode?: LightingMode;
  binderIndex?: string;
  children: React.ReactNode;
}

/**
 * Viewport-clamped continuous camera container with deterministic 13-video camera modes
 * (`yoyo_focus`, `corkboard_glide`, `dutch_slam`, `crane_orbit`, `vertical_scroll`, `tip_follow`),
 * guaranteed non-zero `0.9%/s` orbital drift, and 6 physical lighting modes (ZERO SVG blur filters).
 */
export const MasterCameraWorld: React.FC<MasterCameraWorldProps> = ({
  curve,
  enterFrames,
  beatDurationFrames,
  darkPolarity = false,
  bgColor,
  carbonColor = "#0E0F12",
  whipGhostActive = false,
  cameraMode = "static_drift",
  lightingMode = "clean_daylight",
  binderIndex,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width, height } = useVideoConfig();
  const effectiveDuration = beatDurationFrames ?? durationInFrames;

  const enterP = getCurveProgress(frame, fps, curve, enterFrames, 0);
  const breath = continuousCameraDrift(frame, effectiveDuration, 0.042);
  const orbital = linearOrbitalDrift(frame, fps, 0.011);
  const punch = beatCameraPunch(frame, fps, effectiveDuration, {
    punchZoom: cameraMode === "dutch_slam" ? 0.045 : 0.024,
    pushZoom: 0.025,
    driftPx: 3.8,
  });

  const tx = (1 - enterP) * (curve === "WHIP_PAN" ? width * 0.14 : 28);
  const ty = (1 - enterP) * (curve === "SPRING_SLAM" ? -18 : 12);
  const microX = punch.driftX;
  const microY = punch.driftY;

  let camScale = Math.max(breath, orbital.scale, punch.zoom);
  let camTx = tx + microX + orbital.panXpx * 0.35;
  let camTy = ty + microY + orbital.panYpx * 0.35;
  let camTransformExtras = "";

  if (cameraMode === "dutch_slam") {
    const roll = dutchSlamRollDeg(frame, 15, 10);
    camScale = Math.max(camScale, 1.06);
    camTransformExtras = ` rotate(${roll.toFixed(2)}deg)`;
  } else if (cameraMode === "yoyo_focus") {
    const yoyo = yoYoFocusTransform(frame, effectiveDuration, -width * 0.011, -height * 0.008, width * 0.011, height * 0.008);
    camScale = Math.max(1.02, orbital.scale * 0.5 + 0.5, yoyo.scale);
    camTx = Math.max(-width * 0.014, Math.min(width * 0.014, camTx + yoyo.tx));
    camTy = Math.max(-height * 0.011, Math.min(height * 0.011, camTy + yoyo.ty));
  } else if (cameraMode === "corkboard_glide") {
    const tiltX = Math.sin(frame * 0.03) * 1.1 + 1.0;
    const tiltZ = Math.cos(frame * 0.025) * 0.45;
    camScale = Math.max(camScale, 1.055);
    camTx += Math.sin(frame * 0.025) * (width * 0.009);
    camTy += Math.cos(frame * 0.02) * (height * 0.008);
    camTransformExtras = ` perspective(1400px) rotateX(${tiltX.toFixed(2)}deg) rotateZ(${tiltZ.toFixed(2)}deg)`;
  } else if (cameraMode === "vertical_scroll") {
    const scrollProgress = frame / Math.max(1, effectiveDuration);
    camScale = Math.max(camScale, 1.045);
    camTy += (0.5 - scrollProgress) * (height * 0.022);
  } else if (cameraMode === "crane_orbit") {
    const rotY = Math.sin((frame / Math.max(1, effectiveDuration)) * Math.PI) * 2.2;
    camScale = Math.max(camScale, 1.05);
    camTransformExtras = ` perspective(1400px) rotateY(${rotY.toFixed(2)}deg)`;
  } else {
    camScale = Math.max(camScale, 1.02);
  }

  const isKraft = lightingMode === "daylight_kraft";
  const isCrimsonDark = darkPolarity || lightingMode === "polar_crimson_dark";
  const surfaceBg = isCrimsonDark ? carbonColor : isKraft ? "#B49C6C" : "#080A0E";
  const showWhipGhost = (whipGhostActive || curve === "WHIP_PAN") && frame < 10;

  const grainShiftX = ((Math.floor(frame / 2) * 37) % 120) - 60;
  const grainShiftY = ((Math.floor(frame / 2) * 53) % 120) - 60;
  const goboShiftX = (frame * 1.4) % 90;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: surfaceBg,
        overflow: "hidden",
      }}
    >
      {/* Subtle 2.5D grid (only on kraft paper or crimson interrogation stages — zero dot-haze on cinema dark/photo frames) */}
      {(isKraft || isCrimsonDark) && (
        <AbsoluteFill
          style={{
            backgroundImage: isCrimsonDark
              ? "radial-gradient(rgba(255,255,255,0.035) 1px, transparent 1px)"
              : "linear-gradient(90deg, rgba(20,17,14,0.06) 1px, transparent 1px), linear-gradient(0deg, rgba(20,17,14,0.06) 1px, transparent 1px)",
            backgroundSize: isKraft
              ? `${Math.round(width * 0.33)}px ${Math.round(height * 0.5)}px`
              : `${Math.round(width * 0.025)}px ${Math.round(width * 0.025)}px`,
            transform: `translate3d(${(microX * 0.25).toFixed(2)}px, ${(microY * 0.25).toFixed(2)}px, 0) scale(${(1 + (camScale - 1) * 0.35).toFixed(4)})`,
          }}
        />
      )}

      {/* Video 3 (`V04` Lantana): Persistent Kraft Binder Punch Holes + Dossier Header */}
      {isKraft && (
        <>
          <div
            style={{
              position: "absolute",
              left: 16,
              top: "14%",
              bottom: "14%",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              zIndex: 3,
              pointerEvents: "none",
            }}
          >
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: "50%",
                  backgroundColor: "#242424",
                  border: "2px solid #846C54",
                  boxShadow: "inset 0 2px 4px rgba(0,0,0,0.65)",
                }}
              />
            ))}
          </div>
          {binderIndex && (
            <div
              style={{
                position: "absolute",
                top: height > width ? 54 : 18,
                right: 36,
                backgroundColor: "#14110E",
                color: "#FBF8F0",
                padding: "4px 10px",
                fontFamily: "V9Mono, monospace",
                fontSize: 13,
                fontWeight: 800,
                zIndex: 30,
                pointerEvents: "none",
              }}
            >
              {binderIndex}
            </div>
          )}
        </>
      )}

      {/* Active mid + fg transformed world bounded cleanly to viewport */}
      <AbsoluteFill
        style={{
          transform: `translate3d(${camTx.toFixed(2)}px, ${camTy.toFixed(2)}px, 0) scale(${camScale.toFixed(4)})${camTransformExtras}`,
          transformOrigin: "50% 50%",
        }}
      >
        {children}
      </AbsoluteFill>

      {/* Video 11 & 12: Warm Tungsten Spotlight Cone (`#FFB36B`) */}
      {lightingMode === "tungsten_cone" && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            background:
              "radial-gradient(ellipse at 18% 12%, rgba(255,179,107,0.34) 0%, rgba(255,179,107,0.08) 42%, rgba(12,10,8,0.64) 88%)",
            zIndex: 24,
          }}
        />
      )}

      {/* Venetian Blind Gobo Slat Mask (`GoboDarkDesk` & Interrogation Beats) */}
      {lightingMode === "gobo_blinds" && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            opacity: 0.42,
            backgroundImage:
              "repeating-linear-gradient(122deg, rgba(0,0,0,0.78) 0px, rgba(0,0,0,0.78) 38px, rgba(255,204,132,0.14) 38px, rgba(255,204,132,0.14) 88px)",
            transform: `translate3d(${goboShiftX.toFixed(1)}px, 0, 0) scale(1.12)`,
            zIndex: 24,
          }}
        />
      )}

      {/* Subtle crisp edge vignette only (zero milky fog over hero!) */}
      {lightingMode === "polar_crimson_dark" && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            background:
              "radial-gradient(circle at 50% 45%, rgba(200,50,26,0.08) 0%, transparent 52%, rgba(8,10,14,0.38) 100%)",
            zIndex: 24,
          }}
        />
      )}

      {/* Video 10: Optical Rack-Focus Edge Depth Framing */}
      {lightingMode === "rack_focus_dof" && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            boxShadow: "inset 0 0 110px rgba(11,14,20,0.58)",
            zIndex: 24,
          }}
        />
      )}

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

      {/* Ultra-clean zero-haze mode: skip smoky CSS radial-dot grain on clean daylight frames */}
      {(isCrimsonDark || lightingMode === "gobo_blinds" || lightingMode === "daylight_kraft") && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            opacity: 0.018,
            backgroundImage:
              "repeating-radial-gradient(circle at 0 0, transparent 0, rgba(20,17,14,0.28) 1px, transparent 2px)",
            backgroundSize: "6px 6px",
            transform: `translate3d(${grainShiftX}px, ${grainShiftY}px, 0)`,
          }}
        />
      )}

      {/* Minimal feathered edge contrast without crushing shadows or adding haze */}
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          background:
            height > width
              ? "linear-gradient(180deg, rgba(10,12,16,0.04) 0%, transparent 16%, transparent 78%, rgba(10,12,16,0.14) 100%)"
              : "radial-gradient(circle at 50% 48%, transparent 70%, rgba(10,12,16,0.10) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};
