import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";

export interface BridgeRect {
  /** Center X in composition pixels (e.g. 540 for 1080x1920). */
  x: number;
  /** Center Y in composition pixels (e.g. 960 for 1080x1920). */
  y: number;
  /** Width in composition pixels (e.g. 360). */
  w: number;
  /** Height in composition pixels (e.g. 120). */
  h: number;
  borderRadius?: number;
  color: string;
  glowColor?: string;
}

export interface SharedShapeMatchCutProps {
  /** Frame where the outgoing subject starts fading away while the shared shape stays locked. */
  holdEndFrame: number;
  /** Frame where the incoming world finishes aligning its opening to the shared shape. */
  matchEndFrame: number;
  /** Total duration in frames (e.g. 90 for 3s @ 30fps). */
  totalFrames: number;
  /** Exact shared-element geometry kept pixel-locked across outgoing -> incoming transition. */
  bridgeRect: BridgeRect;
  /** Optional final scale for the grouped incoming world reveal (e.g. 0.2 = 100% -> 20% skyline pull-back). */
  revealEndScale?: number;
  /** Ease-out tail frames at the end of the reveal (default 6 frames). */
  settleTailFrames?: number;
  /** Layer 1: Outgoing scene (e.g. battery UI or hero stat number). */
  outgoing: React.ReactNode;
  /** Layer 3: Incoming scene grouped with its opening aligned to `bridgeRect`. */
  incoming: React.ReactNode;
}

/**
 * 3-Layer Exact-Edge Shared-Shape Match-Cut (`L089`).
 *
 * Implements the "start each new scene with something the viewer already saw" grammar:
 *   - Layer 1 (Outgoing): holds steady until `holdEndFrame` ("hold until voice finishes"), then fades cleanly.
 *   - Layer 2 (Shared Bridge Shape): stays pixel-locked at exact `{x, y, w, h, color}` so the eye NEVER jumps.
 *   - Layer 3 (Incoming): fades up around the exact same edges, then pulls back with a damped 6-frame ease-out.
 *
 * Strictly deterministic from `useCurrentFrame()` (zero Math.random, zero Date.now, zero rAF).
 */
export const SharedShapeMatchCut: React.FC<SharedShapeMatchCutProps> = ({
  holdEndFrame,
  matchEndFrame,
  totalFrames,
  bridgeRect,
  revealEndScale = 0.2,
  settleTailFrames = 6,
  outgoing,
  incoming,
}) => {
  const frame = useCurrentFrame();
  const safeMatchEnd = Math.max(holdEndFrame + 1, matchEndFrame);
  const safeTotal = Math.max(safeMatchEnd + 1, totalFrames);

  const outgoingOpacity = interpolate(frame, [holdEndFrame, safeMatchEnd], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  const incomingOpacity = interpolate(frame, [holdEndFrame, safeMatchEnd], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  const revealSpan = Math.max(1, safeTotal - safeMatchEnd);
  const tailFrac = Math.min(0.45, Math.max(0.05, settleTailFrames / revealSpan));
  const pullProgress = interpolate(frame, [safeMatchEnd, safeTotal], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.22, 1, 0.36, 1 - tailFrac * 0.2),
  });

  const groupScale = frame < safeMatchEnd ? 1 : 1 + (revealEndScale - 1) * pullProgress;

  const boxLeft = bridgeRect.x - bridgeRect.w * 0.5;
  const boxTop = bridgeRect.y - bridgeRect.h * 0.5;

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#040810" }}>
      {/* Layer 1: Outgoing scene */}
      {outgoingOpacity > 0.002 && (
        <AbsoluteFill style={{ opacity: outgoingOpacity }}>{outgoing}</AbsoluteFill>
      )}

      {/* Layer 3 + locked Layer 2 grouped together once reveal pull-back starts */}
      <AbsoluteFill
        style={{
          transformOrigin: `${bridgeRect.x}px ${bridgeRect.y}px`,
          transform: `scale(${groupScale.toFixed(5)})`,
        }}
      >
        {incomingOpacity > 0.002 && (
          <AbsoluteFill style={{ opacity: incomingOpacity }}>{incoming}</AbsoluteFill>
        )}

        {/* Layer 2: Pixel-locked shared bridge shape */}
        <div
          style={{
            position: "absolute",
            left: boxLeft,
            top: boxTop,
            width: bridgeRect.w,
            height: bridgeRect.h,
            borderRadius: bridgeRect.borderRadius ?? 6,
            backgroundColor: bridgeRect.color,
            boxShadow: bridgeRect.glowColor ? `0 0 36px ${bridgeRect.glowColor}` : undefined,
          }}
        />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
