import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";
import React from "react";
import { AbsoluteFill } from "remotion";

export interface WhipBlurProps extends Record<string, unknown> {
  direction: "left" | "right" | "up" | "down";
}

/**
 * Fast Directional Optical Whip-Pan Smear Transition (`sheet-01 #16`, `sheet-04 #74`, `sheet-07 #155`):
 * - Uses crisp hardware-accelerated stretch + multi-ghost layer without slow SVG GaussianBlur filters!
 */
const WhipBlurComponent: React.FC<TransitionPresentationComponentProps<WhipBlurProps>> = ({
  children,
  presentationDirection,
  presentationProgress,
  passedProps,
}) => {
  const dir = passedProps.direction;
  const isHoriz = dir === "left" || dir === "right";
  const sign = dir === "left" || dir === "up" ? -1 : 1;

  // Motion peak intensity right at center of transition (`presentationProgress = 0.5`)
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
};

export function whipBlur(props: WhipBlurProps = { direction: "left" }): TransitionPresentation<WhipBlurProps> {
  return {
    component: WhipBlurComponent,
    props,
  };
}
