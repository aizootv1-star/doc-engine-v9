import React from "react";
import { AbsoluteFill, random, useCurrentFrame } from "remotion";

/**
 * Red/White/Black Mosaic Pixel Block Wipe Transition (`15s, 17s, 23.5s, 55.5s` signature).
 */
export const MosaicWipeOverlay: React.FC<{
  triggerFrame: number;
  durationFrames?: number;
}> = ({ triggerFrame, durationFrames = 10 }) => {
  const frame = useCurrentFrame();
  const f = frame - triggerFrame;
  if (f < 0 || f >= durationFrames) return null;

  const progress = f / durationFrames;
  const cols = 12;
  const rows = 7;
  const colors = ["#EF4444", "#FFFFFF", "#0A0A0C", "#B91C1C"];

  return (
    <AbsoluteFill
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${cols}, 1fr)`,
        gridTemplateRows: `repeat(${rows}, 1fr)`,
        zIndex: 90,
        pointerEvents: "none",
      }}
    >
      {Array.from({ length: cols * rows }).map((_, i) => {
        const thresh = random(`blk-${i}`);
        const visible = progress < 0.5 ? thresh < progress * 2.1 : thresh > (progress - 0.5) * 2.1;
        const c = colors[Math.floor(random(`col-${i}-${f}`) * colors.length)];
        return <div key={i} style={{ backgroundColor: visible ? c : "transparent" }} />;
      })}
    </AbsoluteFill>
  );
};

/**
 * Overexposed White Flash Burn Transition (`24.5s, 32.0s` signature).
 */
export const FlashBurnOverlay: React.FC<{
  triggerFrame: number;
  durationFrames?: number;
}> = ({ triggerFrame, durationFrames = 8 }) => {
  const frame = useCurrentFrame();
  const f = frame - triggerFrame;
  if (f < 0 || f >= durationFrames) return null;
  const mid = durationFrames / 2;
  const opacity = f < mid ? f / mid : 1 - (f - mid) / mid;
  return <AbsoluteFill style={{ backgroundColor: "#FFFFFF", opacity: Math.min(1, opacity * 1.1), zIndex: 95, pointerEvents: "none" }} />;
};
