import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";
import React from "react";
import { AbsoluteFill } from "remotion";
import type { TransitionType } from "../types/episode.v9";

export interface WhipBlurProps extends Record<string, unknown> {
  direction: "left" | "right" | "up" | "down";
}

export interface StyledTransitionProps extends Record<string, unknown> {
  variant: TransitionType;
  direction: "left" | "right" | "up" | "down";
}

function renderWhipBlur(
  children: React.ReactNode,
  presentationDirection: "entering" | "exiting",
  presentationProgress: number,
  direction: "left" | "right" | "up" | "down",
) {
  const isHoriz = direction === "left" || direction === "right";
  const sign = direction === "left" || direction === "up" ? -1 : 1;

  const blurPeak = Math.sin(presentationProgress * Math.PI);
  const stretch = 1 + blurPeak * 0.24;

  const shift =
    presentationDirection === "exiting"
      ? presentationProgress * 100 * sign
      : (1 - presentationProgress) * -100 * sign;

  const transform = isHoriz
    ? `translate3d(${shift.toFixed(2)}%, 0, 0) scale(${stretch.toFixed(4)}, 1)`
    : `translate3d(0, ${shift.toFixed(2)}%, 0) scale(1, ${stretch.toFixed(4)})`;

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <AbsoluteFill style={{ transform, transformOrigin: "50% 50%" }}>{children}</AbsoluteFill>
      {blurPeak > 0.15 && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            opacity: blurPeak * 0.28,
            transform: isHoriz
              ? `translate3d(${(shift + sign * 4).toFixed(2)}%, 0, 0) scale(1.08, 1)`
              : `translate3d(0, ${(shift + sign * 4).toFixed(2)}%, 0) scale(1, 1.08)`,
          }}
        >
          {children}
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
}

/**
 * Fast Directional Optical Whip-Pan Smear Transition (`Video 1, 7, 8`):
 * - Hardware-accelerated stretch + multi-ghost layer without slow SVG GaussianBlur filters.
 */
const WhipBlurComponent: React.FC<TransitionPresentationComponentProps<WhipBlurProps>> = ({
  children,
  presentationDirection,
  presentationProgress,
  passedProps,
}) => renderWhipBlur(children, presentationDirection, presentationProgress, passedProps.direction);

/**
 * Unified 13-Video Scene Transition Component:
 * Supports Light-Leak Flash (`V24`), Halftone Dot Wipe (`V26`), Pixel Mosaic Glitch (`V12`),
 * Silhouette Walk-Through Wipe (`Video 12`), 3D Book Page Turn (`Video 10`), Polaroid Morph (`Video 10`),
 * and Whip Blur (`V08/V10`).
 */
const Styled13TransitionComponent: React.FC<TransitionPresentationComponentProps<StyledTransitionProps>> = ({
  children,
  presentationDirection,
  presentationProgress,
  passedProps,
}) => {
  const { variant, direction } = passedProps;
  const p = presentationProgress;
  const isEntering = presentationDirection === "entering";

  if (variant === "whip_blur") {
    return renderWhipBlur(children, presentationDirection, presentationProgress, direction);
  }

  if (variant === "light_leak_flash") {
    const peak = Math.sin(p * Math.PI);
    const scale = isEntering ? 1.08 - p * 0.08 : 1 + p * 0.08;
    return (
      <AbsoluteFill style={{ overflow: "hidden", opacity: isEntering ? Math.min(1, p * 1.8) : Math.max(0, 1 - p * 1.4) }}>
        <AbsoluteFill style={{ transform: `scale(${scale.toFixed(4)})` }}>{children}</AbsoluteFill>
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            opacity: peak * 0.85,
            background: "radial-gradient(circle at 65% 42%, rgba(255,255,255,0.95) 0%, rgba(251,191,36,0.72) 45%, transparent 80%)",
          }}
        />
      </AbsoluteFill>
    );
  }

  if (variant === "halftone_dot") {
    const radiusPct = isEntering ? Math.round(p * 110) : Math.round((1 - p) * 110);
    return (
      <AbsoluteFill
        style={{
          overflow: "hidden",
          clipPath: `circle(${radiusPct}% at 50% 50%)`,
          transform: `scale(${isEntering ? (1.04 - p * 0.04).toFixed(4) : "1"})`,
        }}
      >
        {children}
      </AbsoluteFill>
    );
  }

  if (variant === "mosaic_glitch") {
    const jitter = Math.sin(p * Math.PI * 5) * 18;
    const peak = Math.sin(p * Math.PI);
    return (
      <AbsoluteFill
        style={{
          overflow: "hidden",
          opacity: isEntering ? (p > 0.35 ? 1 : 0) : p < 0.65 ? 1 : 0,
          transform: `translate3d(${jitter.toFixed(1)}px, 0, 0)`,
        }}
      >
        {children}
        {peak > 0.25 && (
          <AbsoluteFill
            style={{
              pointerEvents: "none",
              opacity: peak * 0.65,
              backgroundImage:
                "repeating-linear-gradient(0deg, rgba(200,50,26,0.55) 0 18px, rgba(17,18,21,0.85) 18px 36px)",
            }}
          />
        )}
      </AbsoluteFill>
    );
  }

  if (variant === "silhouette_wipe") {
    const wipeX = Math.round(p * 100);
    const clip = isEntering ? `inset(0 ${100 - wipeX}% 0 0)` : `inset(0 0 0 ${wipeX}%)`;
    return (
      <AbsoluteFill style={{ overflow: "hidden", clipPath: clip }}>
        {children}
        {/* Foreground dark human silhouette bar crossing lens */}
        <div
          style={{
            position: "absolute",
            top: "-5%",
            bottom: "-5%",
            left: `${wipeX - 18}%`,
            width: "24%",
            backgroundColor: "#07080A",
            borderRadius: "42% 42% 0 0",
            boxShadow: "0 0 32px rgba(0,0,0,0.9)",
            pointerEvents: "none",
          }}
        />
      </AbsoluteFill>
    );
  }

  if (variant === "book_page_turn") {
    const rotY = isEntering ? (1 - p) * 78 : -p * 78;
    return (
      <AbsoluteFill
        style={{
          overflow: "hidden",
          transform: `perspective(1400px) rotateY(${rotY.toFixed(1)}deg)`,
          transformOrigin: isEntering ? "100% 50%" : "0% 50%",
          opacity: isEntering ? Math.min(1, p * 1.5) : Math.max(0, 1 - p * 1.3),
        }}
      >
        {children}
      </AbsoluteFill>
    );
  }

  // `polaroid_morph`: zoom scale-in match cut into live scene
  const zoom = isEntering ? 0.72 + p * 0.28 : 1 + p * 0.35;
  return (
    <AbsoluteFill
      style={{
        overflow: "hidden",
        transform: `scale(${zoom.toFixed(4)})`,
        opacity: isEntering ? Math.min(1, p * 1.6) : Math.max(0, 1 - p),
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

export function whipBlur(props: WhipBlurProps = { direction: "left" }): TransitionPresentation<WhipBlurProps> {
  return {
    component: WhipBlurComponent,
    props,
  };
}

export function styled13Transition(
  props: StyledTransitionProps = { variant: "whip_blur", direction: "left" },
): TransitionPresentation<StyledTransitionProps> {
  return {
    component: Styled13TransitionComponent,
    props,
  };
}
