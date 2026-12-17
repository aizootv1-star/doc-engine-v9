import React, { useId } from "react";
import { staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { clampJointDeg } from "../core/jointRomClamp";
import { clampCombinedRigOffset } from "../core/motionCurves.v9";
import type { HostPose, VisemeShape, VoRigTrack } from "../types/episode.v9";

export type CharacterAction =
  | "anchor_desk"
  | "point_side"
  | "shocked_reaction";

export interface ArticulatedCharacterProps {
  action: CharacterAction;
  pose?: HostPose;
  globalFrame: number;
  voRig?: VoRigTrack | null;
  accentColor?: string;
  sceneAmbientHex?: string;
  scale?: number;
}

const VISEME_SHAPES: Record<VisemeShape, { rx: number; ry: number; tongue: boolean }> = {
  M0: { rx: 28, ry: 2.5, tongue: false },
  M1: { rx: 35, ry: 6.5, tongue: false },
  M2: { rx: 30, ry: 11.0, tongue: true },
  M3: { rx: 33, ry: 16.5, tongue: true },
  M4: { rx: 37, ry: 21.0, tongue: true },
};

export function resolveVoRigAtFrame(
  globalFrame: number,
  fps: number,
  voRig?: VoRigTrack | null,
) {
  const row = voRig?.frames?.[globalFrame];
  if (row) return row;
  const shapes: VisemeShape[] = ["M2", "M4", "M3", "M1", "M2", "M0", "M3", "M4"];
  const idx = Math.floor(globalFrame / Math.max(2, Math.round(fps / 8))) % shapes.length;
  return {
    f: globalFrame,
    rms: 0.45,
    zcr: 0.12,
    viseme: shapes[idx],
    blink: globalFrame % 96 < 3 && globalFrame > 10,
  };
}

/**
 * High-Craft Nano Banana Character + Precision Facial-Zone Animation Rig:
 * - Uses full-resolution cel-shaded `assets/host/host_anchor.png` (864x1152) or `char_shocked.png`
 *   so hair, folds, shading, hands, and ink outlines stay 100% editorial studio-grade.
 * - Overlays pixel-calibrated blinking eyelids (385,310 & 478,310) and skin-matched M0..M4
 *   lip-sync mouth (431,406) driven directly by `vo_rig_track.json` RMS+ZCR.
 * - Subtle natural chest breathing + voice emphasis head nod (zero jerky full-body bouncing).
 */
export const ArticulatedCharacter: React.FC<ArticulatedCharacterProps> = ({
  action,
  pose = "neutral_explain",
  globalFrame,
  voRig,
  sceneAmbientHex = "#F5F0E5",
  scale = 1,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const pointGradId = `pointLipPatch_${uid}`;
  const hostGradId = `hostLipPatch_${uid}`;
  const localFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rawRig = resolveVoRigAtFrame(globalFrame, fps, voRig);
  // Staggered Eye (0f) -> Head (-4f) -> Torso (-8f) follow-through (`motion.md`)
  const eyeFrame = localFrame;
  const headFrame = Math.max(0, localFrame - 4);
  const torsoFrame = Math.max(0, localFrame - 8);
  // Eyes lead first: saccade-linked natural blink on pose changes (frames 1..3)
  const saccadeBlink = pose !== "neutral_explain" && eyeFrame >= 1 && eyeFrame <= 3;
  const rig = saccadeBlink ? { ...rawRig, blink: true } : rawRig;
  const mouth = VISEME_SHAPES[rig.viseme];

  const breatheScale = 1 + Math.sin(torsoFrame * 0.065) * 0.012;
  const poseBaseTilt =
    pose === "lean_forward_intense" ? 1.2 : pose === "skeptical_hands" ? -1.4 : pose === "point_exhibit" ? 1.0 : 0;
  const emphasisTilt = clampJointDeg(
    "headTilt",
    clampCombinedRigOffset(
      poseBaseTilt,
      Math.sin(headFrame * 0.11) * (0.4 + rig.rms * 0.85),
      2.4,
    ),
  );
  const subtleLift = clampCombinedRigOffset(
    0,
    Math.sin(torsoFrame * 0.14) * (rig.rms * 4.2),
    4.8,
  );
  const rimFilter = `drop-shadow(0 0 6px ${sceneAmbientHex}88) drop-shadow(0 0 1.5px #FFFFFF) drop-shadow(6px 10px 16px rgba(14,15,18,0.55))`;

  if (action === "shocked_reaction") {
    const reactZoom = 1 + Math.sin(torsoFrame * 0.08) * 0.016;
    const tilt = clampJointDeg("headTilt", clampCombinedRigOffset(0, Math.sin(headFrame * 0.14) * (0.4 + rig.rms * 0.8), 2.2));
    return (
      <svg
        viewBox="0 0 1024 1024"
        preserveAspectRatio="xMidYMax meet"
        style={{
          width: "100%",
          height: "100%",
          overflow: "visible",
          transformOrigin: "50% 96%",
          transform: `scale(${(scale * reactZoom).toFixed(4)}) rotate(${tilt.toFixed(2)}deg) translate3d(0, ${subtleLift.toFixed(1)}px, 0)`,
          filter: rimFilter,
        }}
      >
        <image href={staticFile("assets/host/char_shocked.png")} x="0" y="0" width="1024" height="1024" />
      </svg>
    );
  }

  // Side-pointing editorial pose (`char_pointing_side.png` 864x1152) with exact eye/mouth calibration
  if (action === "point_side" || pose === "point_exhibit") {
    return (
      <svg
        viewBox="0 0 864 1152"
        preserveAspectRatio="xMidYMax meet"
        style={{
          width: "100%",
          height: "100%",
          overflow: "visible",
          transformOrigin: "50% 95%",
          transform: `scale(${(scale * breatheScale).toFixed(4)}) rotate(${emphasisTilt.toFixed(2)}deg) translate3d(0, ${subtleLift.toFixed(1)}px, 0)`,
          filter: rimFilter,
        }}
      >
        <defs>
          <linearGradient id={pointGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#E6A883" />
            <stop offset="50%" stopColor="#E7AC85" />
            <stop offset="100%" stopColor="#E9AF87" />
          </linearGradient>
        </defs>

        <image href={staticFile("assets/host/char_pointing_side.png")} x="0" y="0" width="864" height="1152" />

        {/* Feathered skin patch over static smile (`x=340..418, y=366..388`) */}
        <rect x="340" y="366" width="78" height="22" rx="11" fill={`url(#${pointGradId})`} />

        {/* Calibrated M0..M4 lip-sync mouth centered at `(380, 377)` */}
        {rig.viseme === "M0" ? (
          <path
            d="M 353 377 Q 380 381 407 377"
            fill="none"
            stroke="#2B1B17"
            strokeWidth="3.8"
            strokeLinecap="round"
          />
        ) : (
          <g>
            <ellipse
              cx="380"
              cy="377"
              rx={mouth.rx * 0.84}
              ry={mouth.ry * 0.82}
              fill="#6E1C1A"
              stroke="#2B1B17"
              strokeWidth="3.4"
            />
            {mouth.ry >= 6 && (
              <path
                d={`M ${380 - mouth.rx * 0.6} ${377 - mouth.ry * 0.36} Q 380 ${377 - mouth.ry * 0.2} ${380 + mouth.rx * 0.6} ${377 - mouth.ry * 0.36} L ${380 + mouth.rx * 0.54} ${377 - mouth.ry * 0.68} Q 380 ${377 - mouth.ry * 0.78} ${380 - mouth.rx * 0.54} ${377 - mouth.ry * 0.68} Z`}
                fill="#FFFDF9"
              />
            )}
            {mouth.tongue && mouth.ry >= 10 && (
              <ellipse
                cx="380"
                cy={377 + mouth.ry * 0.38}
                rx={mouth.rx * 0.45}
                ry={mouth.ry * 0.28}
                fill="#C76762"
              />
            )}
          </g>
        )}

        {/* Calibrated blinks over pointing pose eyes `(346, 298)` & `(422, 301)` */}
        {rig.blink && (
          <g>
            <ellipse cx="346" cy="298" rx="22" ry="11" fill="#E3AA84" />
            <path d="M 326 300 Q 346 307 366 300" fill="none" stroke="#2B1B17" strokeWidth="3.6" strokeLinecap="round" />
            <ellipse cx="422" cy="301" rx="22" ry="11" fill="#E3AA84" />
            <path d="M 402 303 Q 422 310 442 303" fill="none" stroke="#2B1B17" strokeWidth="3.6" strokeLinecap="round" />
          </g>
        )}
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 864 1152"
      style={{
        width: "100%",
        height: "100%",
        overflow: "visible",
        transformOrigin: "50% 95%",
        transform: `scale(${(scale * breatheScale).toFixed(4)}) rotate(${emphasisTilt.toFixed(2)}deg) translate3d(0, ${subtleLift.toFixed(1)}px, 0)`,
        filter: rimFilter,
      }}
    >
      <defs>
        <linearGradient id={hostGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F8C19A" />
          <stop offset="55%" stopColor="#F6C29B" />
          <stop offset="100%" stopColor="#F2BE96" />
        </linearGradient>
      </defs>

      {/* Studio-grade cel-shaded host artwork */}
      <image href={staticFile("assets/host/host_anchor.png")} x="0" y="0" width="864" height="1152" />

      {/* Feathered skin patch over static mouth smile (`x=384..478, y=393..421`) */}
      <rect x="385" y="394" width="92" height="26" rx="12" fill={`url(#${hostGradId})`} />

      {/* Calibrated M0..M4 Audio-Driven Lip-Sync Mouth at `(431, 405)` */}
      {rig.viseme === "M0" ? (
        <path
          d="M 399 406 Q 431 410 463 406"
          fill="none"
          stroke="#2B1B17"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
      ) : (
        <g>
          <ellipse
            cx="431"
            cy="406"
            rx={mouth.rx}
            ry={mouth.ry}
            fill="#6E1C1A"
            stroke="#2B1B17"
            strokeWidth="3.8"
          />
          {mouth.ry >= 6 && (
            <path
              d={`M ${431 - mouth.rx * 0.72} ${406 - mouth.ry * 0.45} Q 431 ${406 - mouth.ry * 0.25} ${431 + mouth.rx * 0.72} ${406 - mouth.ry * 0.45} L ${431 + mouth.rx * 0.65} ${406 - mouth.ry * 0.85} Q 431 ${406 - mouth.ry * 0.95} ${431 - mouth.rx * 0.65} ${406 - mouth.ry * 0.85} Z`}
              fill="#FFFDF9"
            />
          )}
          {mouth.tongue && mouth.ry >= 10 && (
            <ellipse
              cx="431"
              cy={406 + mouth.ry * 0.48}
              rx={mouth.rx * 0.56}
              ry={mouth.ry * 0.36}
              fill="#C76762"
            />
          )}
        </g>
      )}

      {/* Natural Eyelid Blinks calibrated over exact eyes `(385, 310)` & `(478, 310)` */}
      {rig.blink && (
        <g>
          <ellipse cx="385" cy="310" rx="26" ry="12" fill="#E8B28E" />
          <path d="M 361 312 Q 385 320 409 312" fill="none" stroke="#2B1B17" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="478" cy="310" rx="26" ry="12" fill="#E8B28E" />
          <path d="M 454 312 Q 478 320 502 312" fill="none" stroke="#2B1B17" strokeWidth="4" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
};
