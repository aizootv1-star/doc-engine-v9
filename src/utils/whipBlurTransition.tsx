import { glTransition, type GlTransitionOptions } from "@gl-transitions/remotion";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";
import React from "react";
import { AbsoluteFill } from "remotion";
import type { TransitionType } from "../types/episode.v9";

const easePower2In = (t: number) => t * t;
const easePower2Out = (t: number) => 1 - (1 - t) * (1 - t);
const easePower3In = (t: number) => t * t * t;
const easePower4In = (t: number) => t * t * t * t;
const easePower4Out = (t: number) => 1 - Math.pow(1 - t, 4);
const easeExpoOut = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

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
    const radiusPct = isEntering ? Math.round(12 + p * 98) : Math.round(100);
    return (
      <AbsoluteFill
        style={{
          overflow: "hidden",
          clipPath: isEntering ? `circle(${radiusPct}% at 50% 50%)` : undefined,
          transform: `scale(${isEntering ? (1.03 - p * 0.03).toFixed(4) : (1 - p * 0.02).toFixed(4)})`,
        }}
      >
        {children}
      </AbsoluteFill>
    );
  }

  if (variant === "mosaic_glitch") {
    const jitter = Math.sin(p * Math.PI * 5) * 14;
    const peak = Math.sin(p * Math.PI);
    return (
      <AbsoluteFill
        style={{
          overflow: "hidden",
          opacity: isEntering ? Math.min(1, p * 2.2) : 1,
          transform: `translate3d(${jitter.toFixed(1)}px, 0, 0) scale(${(1 + peak * 0.02).toFixed(4)})`,
        }}
      >
        {children}
        {peak > 0.25 && (
          <AbsoluteFill
            style={{
              pointerEvents: "none",
              opacity: peak * 0.35,
              backgroundImage:
                "repeating-linear-gradient(0deg, rgba(200,50,26,0.42) 0 10px, rgba(56,189,248,0.22) 10px 20px)",
            }}
          />
        )}
      </AbsoluteFill>
    );
  }

  if (variant === "silhouette_wipe") {
    const sign = direction === "left" || direction === "up" ? -1 : 1;
    const shiftPct = isEntering ? (1 - p) * -100 * sign : p * 100 * sign;
    const seamOpacity = Math.sin(p * Math.PI) * 0.45;
    return (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <AbsoluteFill
          style={{
            transform: `translate3d(${shiftPct.toFixed(2)}%, 0, 0)`,
          }}
        >
          {children}
        </AbsoluteFill>
        {seamOpacity > 0.04 && (
          <div
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: `${(p * 100 - 3).toFixed(2)}%`,
              width: "6%",
              background: "linear-gradient(90deg, transparent, rgba(243,237,224,0.85), rgba(200,50,26,0.45), transparent)",
              opacity: seamOpacity,
              pointerEvents: "none",
            }}
          />
        )}
      </AbsoluteFill>
    );
  }

  if (variant === "book_page_turn") {
    const shiftPct = isEntering ? (1 - p) * 100 : -p * 28;
    const scale = isEntering ? 0.96 + p * 0.04 : 1 - p * 0.04;
    return (
      <AbsoluteFill
        style={{
          overflow: "hidden",
          transform: `translate3d(${shiftPct.toFixed(2)}%, 0, 0) scale(${scale.toFixed(4)})`,
          boxShadow: isEntering ? "-16px 0 36px rgba(20,17,14,0.22)" : undefined,
        }}
      >
        {children}
      </AbsoluteFill>
    );
  }

  if (variant === "cut_the_curve") {
    // HyperFrames velocity-matched boundary: partial-travel ±12% frame, mirrored power4.in / power4.out
    const isHoriz = direction === "left" || direction === "right";
    const sign = direction === "left" || direction === "up" ? -1 : 1;
    const travelPct = 12;
    const shift = isEntering
      ? (1 - easePower4Out(p)) * -travelPct * sign
      : easePower4In(p) * travelPct * sign;
    const opacity = isEntering
      ? 0.35 + easePower4Out(p) * 0.65
      : Math.max(0, 1 - Math.min(1, p / 0.32));
    const transform = isHoriz
      ? `translate3d(${shift.toFixed(2)}%, 0, 0)`
      : `translate3d(0, ${shift.toFixed(2)}%, 0)`;
    return (
      <AbsoluteFill style={{ overflow: "hidden", opacity, backgroundColor: "#080A0E" }}>
        <AbsoluteFill style={{ transform, transformOrigin: "50% 50%" }}>{children}</AbsoluteFill>
      </AbsoluteFill>
    );
  }

  if (variant === "zoom_through") {
    // Z forward push: both sides GROW (exit 1 -> 1.2 power3.in, entry 0.75 -> 1 expo.out)
    const scale = isEntering
      ? 0.75 + easeExpoOut(p) * 0.25
      : 1 + easePower3In(p) * 0.2;
    const opacity = isEntering
      ? 0.15 + easeExpoOut(p) * 0.85
      : Math.max(0, 1 - p * 0.85);
    const blurPx = isEntering ? (1 - easeExpoOut(p)) * 10 : easePower3In(p) * 10;
    return (
      <AbsoluteFill style={{ overflow: "hidden", opacity, filter: blurPx > 0.2 ? `blur(${blurPx.toFixed(1)}px)` : undefined }}>
        <AbsoluteFill style={{ transform: `scale(${scale.toFixed(4)})`, transformOrigin: "50% 50%" }}>{children}</AbsoluteFill>
      </AbsoluteFill>
    );
  }

  if (variant === "inverse_zoom_through") {
    // Z backward pull: both sides SHRINK (exit 1 -> 0.8 power3.in, entry 1.25 -> 1 expo.out)
    const scale = isEntering
      ? 1.25 - easeExpoOut(p) * 0.25
      : 1 - easePower3In(p) * 0.2;
    const opacity = isEntering
      ? 0.15 + easeExpoOut(p) * 0.85
      : Math.max(0, 1 - p * 0.85);
    const blurPx = isEntering ? (1 - easeExpoOut(p)) * 10 : easePower3In(p) * 10;
    return (
      <AbsoluteFill style={{ overflow: "hidden", opacity, filter: blurPx > 0.2 ? `blur(${blurPx.toFixed(1)}px)` : undefined }}>
        <AbsoluteFill style={{ transform: `scale(${scale.toFixed(4)})`, transformOrigin: "50% 50%" }}>{children}</AbsoluteFill>
      </AbsoluteFill>
    );
  }

  if (variant === "rack_focus_cut") {
    // DSLR focus-pull flourish: outgoing stays opaque, blur spikes at cut midpoint with subtle 1.06 lens breath
    const blurPx = isEntering ? (1 - easePower2Out(p)) * 12 : easePower2In(p) * 12;
    const breath = isEntering ? 1.06 - easePower2Out(p) * 0.06 : 1 + easePower2In(p) * 0.06;
    const showOpacity = isEntering ? (p >= 0.45 ? 1 : 0) : (p <= 0.55 ? 1 : 0);
    return (
      <AbsoluteFill style={{ overflow: "hidden", opacity: showOpacity, filter: blurPx > 0.2 ? `blur(${blurPx.toFixed(1)}px)` : undefined }}>
        <AbsoluteFill style={{ transform: `scale(${breath.toFixed(4)})`, transformOrigin: "50% 50%" }}>{children}</AbsoluteFill>
      </AbsoluteFill>
    );
  }

  // `polaroid_morph`: zoom scale-in match cut with continuous background coverage
  const zoom = isEntering ? 0.88 + p * 0.12 : 1 + p * 0.16;
  return (
    <AbsoluteFill
      style={{
        overflow: "hidden",
        transform: `scale(${zoom.toFixed(4)})`,
        opacity: isEntering ? Math.min(1, 0.15 + p * 0.85) : 1,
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

/**
 * Opt-in bridge exposing all 501 CI-verified WebGL transitions from `@gl-transitions/remotion`.
 * Use max 1 cohesive transition per video; uses Remotion HTML-in-canvas during headless renders.
 */
export function createGlTransitionPresentation(options: GlTransitionOptions) {
  return glTransition(options);
}

/**
 * Deterministic Liquid & Frosted Glass Transition Helpers (L069 — V04/V07/snapcn anti-pattern #12).
 * Avoid transparent fade()/wipe() overlaps; each helper preserves solid frame continuity.
 */
export const RackFocusMorph: React.FC<{ progress: number; children: React.ReactNode }> = ({
  progress,
  children,
}) => {
  const p = Math.max(0, Math.min(1, progress));
  const peak = Math.sin(p * Math.PI);
  const blurPx = peak * 14;
  const scale = 1 + peak * 0.06;
  return (
    <AbsoluteFill
      style={{
        overflow: "hidden",
        transform: `scale(${scale.toFixed(4)})`,
        filter: blurPx > 0.25 ? `blur(${blurPx.toFixed(1)}px)` : undefined,
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

export const RadialGlassWash: React.FC<{ progress: number; tintHex?: string; children: React.ReactNode }> = ({
  progress,
  tintHex = "#75FEFF",
  children,
}) => {
  const p = Math.max(0, Math.min(1, progress));
  const rPct = 10 + easeExpoOut(p) * 145;
  const ringOpacity = Math.sin(p * Math.PI) * 0.55;
  return (
    <AbsoluteFill style={{ overflow: "hidden", clipPath: `circle(${rPct.toFixed(1)}% at 50% 50%)` }}>
      {children}
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          opacity: ringOpacity,
          background: `radial-gradient(circle at 50% 50%, transparent ${Math.max(0, rPct - 18).toFixed(1)}%, ${tintHex}88 ${rPct.toFixed(1)}%, transparent ${Math.min(160, rPct + 8).toFixed(1)}%)`,
        }}
      />
    </AbsoluteFill>
  );
};

const easeInOutQuad = (t: number) =>
  t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

export const DiagonalAccentWipe: React.FC<{
  progress: number;
  accentHex?: string;
  children: React.ReactNode;
}> = ({ progress, accentHex = "#EAE90A", children }) => {
  const raw = Math.max(0, Math.min(1, progress));
  // Blend linear + easeInOutQuad so midpoint velocity stays ~1.5x (14-18 visible frames at 60fps over 0.40s!)
  const p = 0.5 * raw + 0.5 * easeInOutQuad(raw);
  const leadX = p * 132 - 16;
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          clipPath: `polygon(-24% 0, ${leadX.toFixed(2)}% 0, ${(leadX - 18).toFixed(2)}% 100%, -24% 100%)`,
        }}
      >
        {children}
      </AbsoluteFill>
      {/* Fat 170px bright #EAE90A diagonal slash band with crisp white leading gleam */}
      <div
        style={{
          position: "absolute",
          top: "-14%",
          bottom: "-14%",
          left: `${(leadX - 9).toFixed(2)}%`,
          width: 170,
          background: `linear-gradient(90deg, ${accentHex} 0%, ${accentHex} 76%, #FFFFFF 100%)`,
          boxShadow: `0 0 48px ${accentHex}CC, 16px 0 40px rgba(255,255,255,0.78)`,
          transform: "translateX(-50%) rotate(11deg)",
          opacity: raw > 0.005 && raw < 0.995 ? 1 : 0,
          pointerEvents: "none",
        }}
      />
    </AbsoluteFill>
  );
};
