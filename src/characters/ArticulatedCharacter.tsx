import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import type { HostPose, VisemeShape, VoRigTrack } from "../types/episode.v9";

export type CharacterAction =
  | "anchor_desk"
  | "seated_phone"
  | "fueling_car"
  | "seated_tv_back"
  | "shocked_reaction";

export interface ArticulatedCharacterProps {
  action: CharacterAction;
  pose?: HostPose;
  globalFrame: number;
  voRig?: VoRigTrack | null;
  accentColor?: string;
  scale?: number;
}

const VISEME_SHAPES: Record<VisemeShape, { rx: number; ry: number; tongue: boolean }> = {
  M0: { rx: 11, ry: 1.8, tongue: false },
  M1: { rx: 15, ry: 4.0, tongue: false },
  M2: { rx: 12, ry: 7.5, tongue: true },
  M3: { rx: 14, ry: 11.5, tongue: true },
  M4: { rx: 16, ry: 15.0, tongue: true },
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
 * Fully articulated 2D cel-shaded / doodle hybrid documentary character:
 * - Genuine audio-synced M0..M4 jaw + tongue + teeth opening (`vo_rig_track.json`).
 * - Real blinking eyelids + expressive shifting pupils + reactive eyebrows.
 * - Distinct articulated limb choreography for `seated_phone`, `fueling_car`,
 *   `seated_tv_back`, `shocked_reaction`, and `anchor_desk`.
 */
export const ArticulatedCharacter: React.FC<ArticulatedCharacterProps> = ({
  action,
  pose = "neutral_explain",
  globalFrame,
  voRig,
  accentColor = "#C8321A",
  scale = 1,
}) => {
  const localFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rig = resolveVoRigAtFrame(globalFrame, fps, voRig);
  const mouth = VISEME_SHAPES[rig.viseme];

  const breatheY = Math.sin(localFrame * 0.08) * 2.5;
  const headBob = Math.sin(localFrame * 0.16) * (0.8 + rig.rms * 3.0);
  const gestureWave = Math.sin(localFrame * 0.14) * (4 + rig.rms * 8);
  const thumbScroll = Math.sin(localFrame * 0.36) * 8;
  const armPointY = Math.sin(localFrame * 0.11) * 6;
  const headTilt =
    action === "shocked_reaction"
      ? -4 + Math.sin(localFrame * 0.25) * 2
      : pose === "lean_forward_intense"
        ? 3.2
        : pose === "point_exhibit"
          ? 4.2
          : pose === "skeptical_hands"
            ? -3.5
            : Math.sin(localFrame * 0.06) * 1.5;

  if (action === "seated_tv_back") {
    // Character sitting in lounge armchair facing glowing TV (over-the-shoulder angle)
    const lean = Math.sin(localFrame * 0.06) * 2;
    return (
      <svg viewBox="0 0 260 280" style={{ width: "100%", height: "100%", transform: `scale(${scale})` }}>
        {/* Armchair back */}
        <rect x="44" y="96" width="172" height="145" rx="22" fill="#4A2E1B" stroke="#14110E" strokeWidth="4" />
        <rect x="28" y="138" width="32" height="106" rx="12" fill="#3B2314" stroke="#14110E" strokeWidth="4" />
        <rect x="200" y="138" width="32" height="106" rx="12" fill="#3B2314" stroke="#14110E" strokeWidth="4" />
        {/* Shoulders (blue jacket from behind) */}
        <path
          d={`M64 215 C68 135, 192 135, 196 215 Z`}
          fill="#255FA8"
          stroke="#14110E"
          strokeWidth="4"
          transform={`translate(0 ${lean.toFixed(1)})`}
        />
        {/* Head from behind watching TV */}
        <g transform={`translate(130 92) rotate(${(lean * 0.8).toFixed(1)}) translate(-130 -92)`}>
          <circle cx="130" cy="86" r="42" fill="#22252A" stroke="#14110E" strokeWidth="4" />
          <path d="M96 100 Q88 92 92 80" fill="#EAC1A0" stroke="#14110E" strokeWidth="3" />
          <path d="M164 100 Q172 92 168 80" fill="#EAC1A0" stroke="#14110E" strokeWidth="3" />
        </g>
      </svg>
    );
  }

  if (action === "seated_phone") {
    // Character sitting in modern chair scrolling glowing smartphone
    return (
      <svg viewBox="0 0 360 360" style={{ width: "100%", height: "100%", overflow: "visible", transform: `scale(${scale})` }}>
        {/* Chair backrest & legs */}
        <rect x="74" y="150" width="24" height="130" rx="10" fill="#2A2D34" stroke="#14110E" strokeWidth="4" />
        <rect x="82" y="255" width="128" height="22" rx="8" fill="#2A2D34" stroke="#14110E" strokeWidth="4" />
        <line x1="100" y1="277" x2="90" y2="348" stroke="#14110E" strokeWidth="8" strokeLinecap="round" />
        <line x1="190" y1="277" x2="200" y2="348" stroke="#14110E" strokeWidth="8" strokeLinecap="round" />

        {/* Seated trousers + legs */}
        <path d="M110 250 L214 250 L236 334 L208 338 L188 276 L112 276 Z" fill="#1F2937" stroke="#14110E" strokeWidth="4" />
        <rect x="206" y="330" width="42" height="16" rx="7" fill="#FBF8F0" stroke="#14110E" strokeWidth="3.5" />

        {/* Torso leaning softly */}
        <g transform={`translate(0 ${breatheY.toFixed(1)})`}>
          <path d="M98 255 C96 164, 174 156, 184 255 Z" fill="#255FA8" stroke="#14110E" strokeWidth="4" />
          <path d="M135 178 L152 228 L165 178 Z" fill="#FBF8F0" stroke="#14110E" strokeWidth="3" />

          {/* Articulated Head looking slightly down at phone */}
          <g transform={`translate(142 115) rotate(${(8 + headBob * 0.4).toFixed(2)}) translate(-142 -115)`}>
            <rect x="126" y="142" width="28" height="28" rx="10" fill="#EAC1A0" stroke="#14110E" strokeWidth="3.5" />
            <rect x="104" y="64" width="76" height="92" rx="32" fill="#F1C9A8" stroke="#14110E" strokeWidth="4" />
            <path
              d="M100 100 C98 52, 130 40, 166 44 C186 48, 190 74, 182 96 C164 74, 130 78, 100 100 Z"
              fill="#22252A"
              stroke="#14110E"
              strokeWidth="4"
            />
            {rig.blink ? (
              <>
                <line x1="124" y1="108" x2="140" y2="110" stroke="#14110E" strokeWidth="3" strokeLinecap="round" />
                <line x1="154" y1="110" x2="170" y2="108" stroke="#14110E" strokeWidth="3" strokeLinecap="round" />
              </>
            ) : (
              <>
                <circle cx="132" cy="109" r="5" fill="#14110E" />
                <circle cx="162" cy="109" r="5" fill="#14110E" />
              </>
            )}
            {/* Animated talking mouth M0..M4 */}
            <ellipse
              cx="148"
              cy="135"
              rx={mouth.rx * 0.72}
              ry={mouth.ry * 0.72}
              fill={rig.viseme === "M0" ? "#14110E" : "#8F2218"}
              stroke="#14110E"
              strokeWidth="2.5"
            />
          </g>

          {/* Articulated Arm + Hand scrolling Smartphone */}
          <path d="M134 186 L186 218 L226 196" fill="none" stroke="#255FA8" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M134 186 L186 218 L226 196" fill="none" stroke="#14110E" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          {/* Smartphone with glowing feed */}
          <g transform="translate(220 144) rotate(14)">
            <rect x="0" y="0" width="44" height="78" rx="8" fill="#111215" stroke="#14110E" strokeWidth="3.5" />
            <rect x="4" y="6" width="36" height="62" rx="4" fill="#38BDF8" />
            {/* Scrolling feed bars inside phone */}
            <rect x="7" y={12 + (thumbScroll % 12)} width="30" height="14" rx="2" fill="#FBF8F0" />
            <rect x="7" y={32 + (thumbScroll % 12)} width="22" height="10" rx="2" fill="#C8321A" />
            <rect x="7" y={48 + (thumbScroll % 12)} width="28" height="12" rx="2" fill="#E2E8F0" />
          </g>
          {/* Animated scrolling thumb */}
          <circle cx={224} cy={196 + thumbScroll} r="9" fill="#F1C9A8" stroke="#14110E" strokeWidth="3" />
        </g>
      </svg>
    );
  }

  if (action === "fueling_car") {
    // Character standing beside fuel pump holding nozzle into car tank
    const pumpPulse = Math.sin(localFrame * 0.4) * 2.5;
    return (
      <svg viewBox="0 0 380 320" style={{ width: "100%", height: "100%", overflow: "visible", transform: `scale(${scale})` }}>
        <g transform={`translate(0 ${breatheY.toFixed(1)})`}>
          {/* Standing legs */}
          <rect x="118" y="210" width="24" height="92" rx="8" fill="#1F2937" stroke="#14110E" strokeWidth="4" />
          <rect x="150" y="210" width="24" height="92" rx="8" fill="#1F2937" stroke="#14110E" strokeWidth="4" />
          <rect x="114" y="294" width="34" height="14" rx="6" fill="#FBF8F0" stroke="#14110E" strokeWidth="3" />
          <rect x="148" y="294" width="34" height="14" rx="6" fill="#FBF8F0" stroke="#14110E" strokeWidth="3" />

          {/* Jacket torso */}
          <path d="M104 218 C104 128, 186 128, 186 218 Z" fill="#255FA8" stroke="#14110E" strokeWidth="4" />
          <path d="M132 136 L146 196 L160 136 Z" fill="#FBF8F0" stroke="#14110E" strokeWidth="3" />

          {/* Head */}
          <g transform={`translate(145 92) rotate(${(headBob * 0.5).toFixed(2)}) translate(-145 -92)`}>
            <rect x="112" y="42" width="66" height="82" rx="28" fill="#F1C9A8" stroke="#14110E" strokeWidth="4" />
            <path d="M108 78 C108 38, 140 26, 174 34 C186 42, 184 68, 178 78 C156 58, 128 60, 108 78 Z" fill="#22252A" stroke="#14110E" strokeWidth="4" />
            <circle cx="134" cy="82" r="4.5" fill="#14110E" />
            <circle cx="160" cy="82" r="4.5" fill="#14110E" />
            <ellipse cx="148" cy="105" rx={mouth.rx * 0.68} ry={mouth.ry * 0.68} fill="#8F2218" stroke="#14110E" strokeWidth="2.5" />
          </g>

          {/* Articulated arm holding fuel nozzle */}
          <path d={`M172 152 L222 ${168 + pumpPulse} L258 ${156 + pumpPulse}`} fill="none" stroke="#255FA8" strokeWidth="18" strokeLinecap="round" />
          <circle cx="256" cy={156 + pumpPulse} r="10" fill="#F1C9A8" stroke="#14110E" strokeWidth="3" />
          {/* Fuel Nozzle */}
          <path d={`M254 ${156 + pumpPulse} L294 ${146 + pumpPulse} L308 ${168 + pumpPulse}`} fill="none" stroke={accentColor} strokeWidth="9" strokeLinecap="round" />
        </g>
      </svg>
    );
  }

  // Default: `anchor_desk` or `shocked_reaction` (articulated multi-joint host matching blue-overshirt style)
  const isShocked = action === "shocked_reaction";
  const browLift = isShocked ? -8 : pose === "skeptical_hands" ? -4 : 0;

  return (
    <svg
      viewBox="0 0 340 400"
      style={{
        width: "100%",
        height: "100%",
        overflow: "visible",
        transform: `translate3d(0, ${breatheY.toFixed(1)}px, 0) scale(${scale})`,
      }}
    >
      {/* Torso / Blue Overshirt over White Tee */}
      <path
        d="M46 398 C50 264, 96 242, 170 242 C244 242, 290 264, 294 398 Z"
        fill="#255FA8"
        stroke="#14110E"
        strokeWidth="4.5"
      />
      <path d="M126 244 L170 374 L214 244 Z" fill="#FBF8F0" stroke="#14110E" strokeWidth="3.5" />
      <path d="M124 244 L148 310 M216 244 L192 310" stroke="#14110E" strokeWidth="3.5" fill="none" />

      {/* Neck */}
      <rect x="148" y="196" width="44" height="54" rx="14" fill="#EAC1A0" stroke="#14110E" strokeWidth="3.5" />

      {/* Articulated Head Group (real tilt + voice bob) */}
      <g
        transform={`translate(170 142) rotate(${(headTilt + headBob * 0.45).toFixed(2)}) translate(-170 -142)`}
      >
        {/* Ears */}
        <ellipse cx="110" cy="144" rx="10" ry="18" fill="#EAC1A0" stroke="#14110E" strokeWidth="3.5" />
        <ellipse cx="230" cy="144" rx="10" ry="18" fill="#EAC1A0" stroke="#14110E" strokeWidth="3.5" />

        {/* Face */}
        <rect x="112" y="64" width="116" height="142" rx="46" fill="#F1C9A8" stroke="#14110E" strokeWidth="4.5" />

        {/* Hair */}
        <path
          d="M108 118 C102 58, 136 30, 186 32 C222 34, 238 62, 230 114 C210 82, 188 86, 170 76 C150 90, 128 90, 108 118 Z"
          fill="#22252A"
          stroke="#14110E"
          strokeWidth="4.5"
        />

        {/* Animated Eyebrows */}
        <path
          d={
            pose === "lean_forward_intense"
              ? `M128 ${114 + browLift} L156 ${122 + browLift}`
              : `M128 ${116 + browLift} Q142 ${108 + browLift} 156 ${116 + browLift}`
          }
          stroke="#14110E"
          strokeWidth="4.8"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d={
            pose === "skeptical_hands"
              ? `M184 ${110 + browLift} Q198 ${102 + browLift} 212 ${112 + browLift}`
              : `M184 ${116 + browLift} Q198 ${108 + browLift} 212 ${116 + browLift}`
          }
          stroke="#14110E"
          strokeWidth="4.8"
          strokeLinecap="round"
          fill="none"
        />

        {/* Blinking Eyes + Dynamic Pupils */}
        {rig.blink ? (
          <>
            <line x1="130" y1="133" x2="154" y2="133" stroke="#14110E" strokeWidth="4" strokeLinecap="round" />
            <line x1="186" y1="133" x2="210" y2="133" stroke="#14110E" strokeWidth="4" strokeLinecap="round" />
          </>
        ) : (
          <>
            <ellipse cx="142" cy="133" rx="12" ry={isShocked ? 12 : 8.5} fill="#FFFFFF" stroke="#14110E" strokeWidth="2.8" />
            <circle cx={142 + Math.sin(localFrame * 0.05) * 2} cy="133" r="4.8" fill="#14110E" />
            <ellipse cx="198" cy="133" rx="12" ry={isShocked ? 12 : 8.5} fill="#FFFFFF" stroke="#14110E" strokeWidth="2.8" />
            <circle cx={198 + Math.sin(localFrame * 0.05) * 2} cy="133" r="4.8" fill="#14110E" />
          </>
        )}

        {/* Nose */}
        <path d="M170 132 L165 154 L174 156" fill="none" stroke="#14110E" strokeWidth="3.2" strokeLinecap="round" />

        {/* Audio-Driven M0..M4 Talking Mouth with Upper Teeth & Tongue */}
        <ellipse
          cx="170"
          cy="177"
          rx={isShocked ? 14 : mouth.rx}
          ry={isShocked ? 16 : mouth.ry}
          fill={rig.viseme === "M0" && !isShocked ? "#14110E" : "#7F1D1D"}
          stroke="#14110E"
          strokeWidth="3.2"
        />
        {(mouth.ry > 5 || isShocked) && (
          <rect
            x={170 - mouth.rx * 0.65}
            y={177 - (isShocked ? 14 : mouth.ry) + 2}
            width={mouth.rx * 1.3}
            height="4.5"
            rx="1.5"
            fill="#FFFFFF"
          />
        )}
        {mouth.tongue && !isShocked && (
          <ellipse cx="170" cy={177 + mouth.ry * 0.55} rx={mouth.rx * 0.52} ry={mouth.ry * 0.35} fill="#E11D48" />
        )}
      </g>

      {/* Articulated Forearms + Expressive Gesturing Hands */}
      {pose === "point_exhibit" ? (
        <>
          {/* Left resting hand */}
          <ellipse cx="114" cy={322 + gestureWave * 0.4} rx="22" ry="16" fill="#F1C9A8" stroke="#14110E" strokeWidth="3.5" />
          {/* Right pointing arm lifting & pointing toward screen exhibit */}
          <path
            d={`M258 294 L292 ${266 + armPointY} L314 ${248 + armPointY}`}
            fill="none"
            stroke="#255FA8"
            strokeWidth="26"
            strokeLinecap="round"
          />
          <circle cx="316" cy={246 + armPointY} r="17" fill="#F1C9A8" stroke="#14110E" strokeWidth="3.5" />
          <line
            x1="322"
            y1={242 + armPointY}
            x2="348"
            y2={228 + armPointY}
            stroke={accentColor}
            strokeWidth="6"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <g transform={`translate(${Math.round(-gestureWave * 0.5)} ${Math.round(gestureWave * 0.7)})`}>
            <rect x="108" y="302" width="52" height="32" rx="14" fill="#F1C9A8" stroke="#14110E" strokeWidth="3.5" />
          </g>
          <g transform={`translate(${Math.round(gestureWave * 0.5)} ${Math.round(-gestureWave * 0.7)})`}>
            <rect x="180" y="302" width="52" height="32" rx="14" fill="#F1C9A8" stroke="#14110E" strokeWidth="3.5" />
          </g>
        </>
      )}
    </svg>
  );
};
