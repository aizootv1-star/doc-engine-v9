import React from "react";
import { useCurrentFrame } from "remotion";

export type DetectivePose = "idle" | "pointing" | "arms_up" | "floating";

/**
 * Crisp 16x22 pixel-art Detective Mascot (Miftahul) with trench coat, brown cap & magnifying glass.
 */
export const PixelDetective: React.FC<{
  pose?: DetectivePose;
  scale?: number;
  flipX?: boolean;
}> = ({ pose = "idle", scale = 12, flipX = false }) => {
  const frame = useCurrentFrame();
  const bobY = pose === "floating" ? Math.sin(frame * 0.16) * 8 : Math.sin(frame * 0.22) * 3;
  const rot = pose === "floating" ? Math.sin(frame * 0.12) * 4 : 0;

  return (
    <svg
      width={16 * scale}
      height={22 * scale}
      viewBox="0 0 16 22"
      shapeRendering="crispEdges"
      style={{
        transform: `translate3d(0, ${bobY.toFixed(1)}px, 0) scaleX(${flipX ? -1 : 1}) rotate(${rot.toFixed(1)}deg)`,
        overflow: "visible",
      }}
    >
      {/* Brown Detective Cap */}
      <rect x="4" y="1" width="8" height="2" fill="#7C4A2D" />
      <rect x="3" y="3" width="11" height="1" fill="#5C341E" />
      {/* Dark Hair & Face */}
      <rect x="4" y="4" width="8" height="2" fill="#1E1B18" />
      <rect x="4" y="5" width="7" height="4" fill="#F2C29B" />
      <rect x="4" y="4" width="3" height="2" fill="#1E1B18" />
      {/* Eyes */}
      <rect x="6" y="6" width="1" height="2" fill="#14110E" />
      <rect x="9" y="6" width="1" height="2" fill="#14110E" />
      {/* Trench Coat */}
      <rect x="4" y="9" width="8" height="8" fill="#6D4C3D" />
      <rect x="7" y="9" width="2" height="8" fill="#3B2820" />
      <rect x="5" y="9" width="2" height="2" fill="#8C6553" />
      <rect x="9" y="9" width="2" height="2" fill="#8C6553" />
      {/* Arms by Pose */}
      {pose === "arms_up" ? (
        <>
          <rect x="2" y="6" width="2" height="4" fill="#6D4C3D" />
          <rect x="12" y="6" width="2" height="4" fill="#6D4C3D" />
          <rect x="2" y="5" width="2" height="1" fill="#F2C29B" />
          <rect x="12" y="5" width="2" height="1" fill="#F2C29B" />
        </>
      ) : pose === "pointing" ? (
        <>
          <rect x="2" y="10" width="2" height="4" fill="#6D4C3D" />
          <rect x="12" y="10" width="4" height="2" fill="#6D4C3D" />
          <rect x="15" y="10" width="2" height="1" fill="#F2C29B" />
        </>
      ) : (
        <>
          <rect x="2" y="10" width="2" height="4" fill="#6D4C3D" />
          <rect x="12" y="10" width="2" height="4" fill="#6D4C3D" />
          {/* Magnifying glass in left hand */}
          <rect x="1" y="12" width="1" height="2" fill="#CBD5E1" />
          <rect x="0" y="9" width="3" height="3" fill="#E0F2FE" stroke="#64748B" strokeWidth="0.6" />
        </>
      )}
      {/* Legs & Boots */}
      <rect x="5" y="17" width="2" height="4" fill="#1E293B" />
      <rect x="9" y="17" width="2" height="4" fill="#1E293B" />
      <rect x="4" y="20" width="3" height="2" fill="#0F172A" />
      <rect x="9" y="20" width="3" height="2" fill="#0F172A" />
    </svg>
  );
};

/**
 * Crisp 14x16 Orange Boxy Companion Mascot with Black Top-Hat.
 */
export const PixelCompanion: React.FC<{
  scale?: number;
  happy?: boolean;
}> = ({ scale = 11, happy = false }) => {
  const frame = useCurrentFrame();
  const hop = Math.abs(Math.sin(frame * 0.2)) * 5;
  const blink = frame % 78 < 3;

  return (
    <svg
      width={14 * scale}
      height={16 * scale}
      viewBox="0 0 14 16"
      shapeRendering="crispEdges"
      style={{ transform: `translate3d(0, ${(-hop).toFixed(1)}px, 0)`, overflow: "visible" }}
    >
      {/* Black Top Hat */}
      <rect x="4" y="1" width="6" height="3" fill="#1E293B" />
      <rect x="2" y="4" width="10" height="1" fill="#0F172A" />
      {/* Orange Body */}
      <rect x="2" y="5" width="10" height="8" fill="#E86A33" />
      <rect x="1" y="7" width="1" height="3" fill="#E86A33" />
      <rect x="12" y="7" width="1" height="3" fill="#E86A33" />
      {/* Eyes */}
      {!blink && (
        <>
          <rect x="4" y="7" width="1" height={happy ? 1 : 2} fill="#14110E" />
          <rect x="9" y="7" width="1" height={happy ? 1 : 2} fill="#14110E" />
        </>
      )}
      {/* Smile */}
      {happy && <rect x="6" y="10" width="2" height="1" fill="#14110E" />}
      {/* Feet */}
      <rect x="3" y="13" width="2" height="2" fill="#C2410C" />
      <rect x="9" y="13" width="2" height="2" fill="#C2410C" />
    </svg>
  );
};
