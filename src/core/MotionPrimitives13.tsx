import React from "react";
import { Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { RedYarnLinkSpec, RevealCoverSpec } from "../types/episode.v9";
import { HinglishText } from "./HinglishTypography";
import { chromaticAberrationSplit, getCurveProgress, harmonicRackFocus } from "./motionCurves.v9";

/**
 * Local-space tactile mineral paper texture (`examples/wet-enamel/enamel.hpp` craft rule):
 * Bound inside each moving/tilting card container so grain moves & rotates with local coordinates.
 */
const LOCAL_PAPER_GRAIN_STYLE: React.CSSProperties = {
  backgroundColor: "#FBF8F0",
  backgroundImage:
    "repeating-linear-gradient(45deg, rgba(20,17,14,0.03) 0px, rgba(20,17,14,0.03) 1px, transparent 1px, transparent 5px), " +
    "repeating-linear-gradient(-45deg, rgba(200,50,26,0.02) 0px, rgba(200,50,26,0.02) 1px, transparent 1px, transparent 7px)",
};

/**
 * Video 11 & 12 (`Corkboard 35s` & `Black Ridge 10s`):
 * SVG red yarn connections with mandatory `4px` offset soft drop shadow underneath
 * + 3D beveled pushpins so 2D vector lines read as physical depth threads on corkboard.
 */
export const RedYarnWithShadow: React.FC<{
  links: RedYarnLinkSpec[];
  drawDurationFrames?: number;
}> = ({ links, drawDurationFrames = 26 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = getCurveProgress(frame, fps, "EASE_OUT_QUAD", drawDurationFrames, 4);

  return (
    <svg
      viewBox="0 0 1000 562.5"
      preserveAspectRatio="xMidYMid slice"
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 14 }}
    >
      {links.map((lk, idx) => {
        const len = Math.max(20, Math.hypot(lk.toX - lk.fromX, lk.toY - lk.fromY) * 1.15);
        const mx = (lk.fromX + lk.toX) * 0.5;
        const my = (lk.fromY + lk.toY) * 0.5 + 22;
        const d = `M ${lk.fromX} ${lk.fromY} Q ${mx} ${my} ${lk.toX} ${lk.toY}`;
        const dashOffset = Math.max(0, len * (1 - p));
        return (
          <g key={idx}>
            {/* Physical 4px offset drop shadow path under thread (`rgba(0,0,0,0.45)`) */}
            <path
              d={d}
              fill="none"
              stroke="rgba(0,0,0,0.45)"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeDasharray={len}
              strokeDashoffset={dashOffset}
              transform="translate(4 5)"
            />
            <path
              d={d}
              fill="none"
              stroke="#C8321A"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeDasharray={len}
              strokeDashoffset={dashOffset}
            />
            <circle cx={lk.fromX} cy={lk.fromY} r="7.5" fill="#DC2626" stroke="#14110E" strokeWidth="2" />
            <circle cx={lk.fromX - 2} cy={lk.fromY - 2} r="2.2" fill="#FCA5A5" />
            <circle cx={lk.toX} cy={lk.toY} r="7.5" fill="#DC2626" stroke="#14110E" strokeWidth="2" />
            <circle cx={lk.toX - 2} cy={lk.toY - 2} r="2.2" fill="#FCA5A5" />
          </g>
        );
      })}
    </svg>
  );
};

/**
 * Video 3 (`V04`) & Video 10 (`Zipper`):
 * Embossed Dymo tape label slamming onto Polaroids / corkboards.
 */
export const DymoTapeSticker: React.FC<{
  label: string;
  tone?: "dark" | "red";
  startFrame?: number;
  tiltDeg?: number;
}> = ({ label, tone = "dark", startFrame = 6, tiltDeg = -2 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const slam = getCurveProgress(frame, fps, "SPRING_SLAM", 12, startFrame);
  const bg = tone === "red" ? "#C8321A" : "#14110E";

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        backgroundColor: bg,
        color: "#FBF8F0",
        padding: "7px 14px",
        borderRadius: 3,
        border: "1.5px solid rgba(255,255,255,0.22)",
        boxShadow: "4px 4px 0 rgba(20,17,14,0.45)",
        transform: `rotate(${tiltDeg}deg) scale(${(0.84 + slam * 0.16).toFixed(4)})`,
        opacity: Math.min(1, slam * 1.4),
      }}
    >
      <HinglishText text={label} sizePx={18} variant="mono" weight={800} color="#FBF8F0" />
    </div>
  );
};

/**
 * Video 10 (`Zipper`) & Video 11 (`3D Evidence Corkboard`):
 * Physical sticky-note / forensic cover sliding + tilting aside to expose underlying
 * evidence + live typewriter text + draw-on crimson SVG highlight circle.
 */
export const CoverRevealCard: React.FC<{
  spec: RevealCoverSpec;
  totalBeatFrames: number;
}> = ({ spec, totalBeatFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const revealStart = Math.max(12, Math.round(totalBeatFrames * (spec.revealAtRatio ?? 0.34)));
  const slideP = getCurveProgress(frame, fps, "EASE_OUT_CIRC", 18, revealStart);

  const typingP = interpolate(frame, [revealStart + 8, Math.min(totalBeatFrames - 4, revealStart + 38)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const visibleChars = Math.max(0, Math.round(spec.hiddenName.length * typingP));
  const typedName = spec.hiddenName.slice(0, visibleChars);

  const circleLen = 360;
  const circleDraw = interpolate(frame, [revealStart + 14, Math.min(totalBeatFrames - 2, revealStart + 36)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  return (
    <div
      style={{
        position: "relative",
        width: 340,
        minHeight: 370,
        ...LOCAL_PAPER_GRAIN_STYLE,
        border: "2px solid #14110E",
        boxShadow: "8px 12px 24px rgba(0,0,0,0.45)",
        padding: "16px 16px 26px",
        transform: "rotate(-2deg)",
      }}
    >
      {/* Underlying Evidence Frame */}
      <div
        style={{
          position: "relative",
          height: 228,
          backgroundColor: "#191B20",
          border: "1.5px solid #14110E",
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {spec.photoPath ? (
          <Img src={staticFile(spec.photoPath)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <HinglishText text="CLASSIFIED EXHIBIT" sizePx={20} variant="mono" color="#94A3B8" />
        )}

        {/* Crimson hand-drawn SVG highlight circle (`Video 11` effect) */}
        <svg
          viewBox="0 0 120 120"
          style={{ position: "absolute", width: 150, height: 150, pointerEvents: "none" }}
        >
          <ellipse
            cx="60"
            cy="56"
            rx="46"
            ry="42"
            fill="none"
            stroke="#C8321A"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={circleLen}
            strokeDashoffset={Math.round(circleLen * (1 - circleDraw))}
          />
        </svg>
      </div>

      {/* Live Typewriter Identity Reveal */}
      <div style={{ marginTop: 14, minHeight: 54 }}>
        <HinglishText text={typedName || "_"} sizePx={28} variant="mono" weight={900} color="#14110E" />
        {spec.hiddenSub && (
          <div style={{ marginTop: 4 }}>
            <HinglishText text={spec.hiddenSub} sizePx={16} variant="mono" color="#C8321A" />
          </div>
        )}
      </div>

      {/* Physical Sliding Cover Sheet (`FORENSIC REPORT` / sticky note) */}
      <div
        style={{
          position: "absolute",
          inset: "12px 12px 72px 12px",
          backgroundColor: "#FDE047",
          border: "2px solid #14110E",
          boxShadow: "4px 6px 14px rgba(0,0,0,0.35)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: 18,
          transform: `translate3d(${Math.round(slideP * 265)}px, ${Math.round(slideP * -42)}px, 0) rotate(${(slideP * 18).toFixed(1)}deg)`,
          opacity: Math.max(0, 1 - slideP * 0.72),
          pointerEvents: "none",
        }}
      >
        <div style={{ width: 22, height: 22, borderRadius: "50%", backgroundColor: "#C8321A", border: "2px solid #14110E", marginBottom: 12 }} />
        <HinglishText text={spec.coverLabel} sizePx={26} variant="display" align="center" color="#14110E" />
      </div>
    </div>
  );
};

/**
 * Video 3 (`V04` Lantana) & Video 10 (`Zipper`):
 * Polaroid frame whose cutout subject breaks ABOVE/OUTSIDE the ragged white frame border,
 * casting a tilt-aware drop shadow onto the paper desk behind.
 */
export const BreakOutPolaroid: React.FC<{
  photoPath?: string;
  cutoutPath?: string;
  caption?: string;
  breakOut?: boolean;
  blueprintSweep?: boolean;
}> = ({ photoPath, cutoutPath, caption = "EXHIBIT", breakOut = true, blueprintSweep = true }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = getCurveProgress(frame, fps, "SPRING_SLAM", 16, 0);
  const focusGain = harmonicRackFocus(frame, 0, 14, 0.94, 1.0);
  const blueprintFade = blueprintSweep
    ? interpolate(frame, [4, 18], [0.82, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : 0;
  const popOutScale = breakOut ? 1.14 + Math.sin(frame * 0.08) * 0.015 : 1.0;

  return (
    <div
      style={{
        position: "relative",
        width: 340,
        ...LOCAL_PAPER_GRAIN_STYLE,
        border: "2px solid #14110E",
        boxShadow: "10px 12px 0 #14110E",
        padding: "16px 16px 30px",
        transform: `rotate(${(-2.5 + enter * 1.5).toFixed(2)}deg) scale(${((0.92 + enter * 0.08) * focusGain).toFixed(4)})`,
      }}
    >
      <div style={{ position: "relative", height: 260, backgroundColor: "#1E293B", border: "1.5px solid #14110E", overflow: "hidden" }}>
        {photoPath && (
          <Img src={staticFile(photoPath)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        )}
        {blueprintFade > 0.02 && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              opacity: blueprintFade,
              backgroundColor: "#0F2942",
              backgroundImage:
                "linear-gradient(to right, rgba(147,197,253,0.35) 1px, transparent 1px), " +
                "linear-gradient(to bottom, rgba(147,197,253,0.35) 1px, transparent 1px)",
              backgroundSize: "24px 24px",
              transform: `translate3d(${Math.round((1 - blueprintFade) * 340)}px, 0, 0)`,
            }}
          />
        )}
      </div>

      {/* Cutout breaking OUT of top & bottom Polaroid margins */}
      {cutoutPath && (
        <div
          style={{
            position: "absolute",
            left: "8%",
            right: "8%",
            top: breakOut ? -34 : 16,
            height: breakOut ? 320 : 250,
            pointerEvents: "none",
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
            transform: `scale(${popOutScale.toFixed(4)}) translate3d(0, ${Math.round((1 - enter) * 28)}px, 0)`,
          }}
        >
          <Img
            src={staticFile(cutoutPath)}
            style={{
              maxHeight: "100%",
              maxWidth: "100%",
              objectFit: "contain",
              filter: "drop-shadow(0 0 2px #FBF8F0) drop-shadow(6px 12px 14px rgba(0,0,0,0.55))",
            }}
          />
        </div>
      )}

      <div style={{ marginTop: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <HinglishText text={caption} sizePx={18} variant="mono" weight={800} color="#14110E" />
        <HinglishText text="EVIDENCE" sizePx={14} variant="mono" color="#C8321A" />
      </div>
    </div>
  );
};

/**
 * Video 4 (`V26` Adilet Claude Code):
 * Wax-sealed envelope rip -> 6 numbered cards fan-bursting into 2x3 flowchart -> animated SVG trace line `1 -> 6`.
 */
export const EnvelopeFlowchartBurst: React.FC<{
  steps: Array<{ step: string; title: string }>;
  totalBeatFrames: number;
}> = ({ steps, totalBeatFrames }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const ripP = getCurveProgress(frame, fps, "SPRING_SLAM", 14, 4);
  const fanP = getCurveProgress(frame, fps, "EDITORIAL_EASE", 22, 12);
  const traceP = interpolate(frame, [26, Math.max(38, totalBeatFrames - 8)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  const safeSteps = steps.slice(0, 6);
  const activeStep = Math.min(safeSteps.length - 1, Math.floor(traceP * safeSteps.length));

  return (
    <div style={{ position: "relative", width: "100%", maxWidth: isVertical ? 900 : 1080, margin: "0 auto" }}>
      {/* Wax-sealed header strip ripping open */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          backgroundColor: "#D6BE96",
          border: "2px solid #14110E",
          padding: "10px 18px",
          marginBottom: 18,
          boxShadow: "5px 5px 0 #14110E",
          transform: `translate3d(0, ${Math.round((1 - ripP) * -28)}px, 0)`,
        }}
      >
        <HinglishText text="SEALED DOSSIER // CAUSAL CHAIN" sizePx={18} variant="mono" weight={900} color="#14110E" />
        <div
          style={{
            backgroundColor: "#C8321A",
            color: "#FBF8F0",
            borderRadius: "50%",
            width: 34,
            height: 34,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontWeight: 900,
            fontFamily: "V9Mono, monospace",
            border: "2px solid #14110E",
          }}
        >
          {safeSteps.length}
        </div>
      </div>

      {/* 2x3 or 3x2 Connected Flowchart Grid */}
      <div
        style={{
          position: "relative",
          display: "grid",
          gridTemplateColumns: isVertical ? "repeat(2, 1fr)" : "repeat(3, 1fr)",
          gap: isVertical ? 16 : 20,
        }}
      >
        {safeSteps.map((item, idx) => {
          const isCurrent = idx <= activeStep;
          const fanDelay = idx * 2;
          const cardPop = getCurveProgress(frame, fps, "TACTILE_SNAP", 12, 10 + fanDelay);
          const centerSpread = (idx - (safeSteps.length - 1) / 2) * (1 - fanP) * 24;
          return (
            <div
              key={idx}
              style={{
                backgroundColor: isCurrent ? "#FBF8F0" : "#EAE4D5",
                border: `2px solid ${idx === activeStep ? "#C8321A" : "#14110E"}`,
                boxShadow: idx === activeStep ? "6px 6px 0 #C8321A" : "4px 4px 0 #14110E",
                padding: isVertical ? "16px 14px" : "18px 20px",
                transform: `translate3d(${Math.round(centerSpread)}px, ${Math.round((1 - cardPop) * 26)}px, 0) scale(${(0.9 + cardPop * 0.1).toFixed(4)})`,
                opacity: cardPop,
              }}
            >
              <HinglishText
                text={`0${idx + 1} // ${item.step}`}
                sizePx={16}
                variant="mono"
                weight={800}
                color={idx === activeStep ? "#C8321A" : "#475569"}
              />
              <div style={{ marginTop: 6 }}>
                <HinglishText text={item.title} sizePx={isVertical ? 26 : 22} variant="body" weight={800} color="#14110E" />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/**
 * Video 13 (`River Ganga GeoLayers`):
 * Foreground volumetric soft cloud sheets splitting outward from center over map entry (`0..36f`).
 */
export const VolumetricCloudPart: React.FC<{ splitFrames?: number }> = ({ splitFrames = 34 }) => {
  const frame = useCurrentFrame();
  if (frame > splitFrames + 8) return null;
  const p = interpolate(frame, [0, splitFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const op = Math.max(0, 1 - p * 1.12);
  const spread = Math.round(p * 62);

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 22, overflow: "hidden", opacity: op }}>
      <div
        style={{
          position: "absolute",
          left: "-12%",
          top: "-10%",
          width: "68%",
          height: "120%",
          background: "radial-gradient(ellipse at 65% 50%, rgba(248,250,252,0.92) 0%, rgba(226,232,240,0.68) 45%, transparent 78%)",
          transform: `translate3d(-${spread}%, 0, 0) scale(${(1 + p * 0.38).toFixed(3)})`,
        }}
      />
      <div
        style={{
          position: "absolute",
          right: "-12%",
          top: "-10%",
          width: "68%",
          height: "120%",
          background: "radial-gradient(ellipse at 35% 50%, rgba(248,250,252,0.92) 0%, rgba(226,232,240,0.68) 45%, transparent 78%)",
          transform: `translate3d(${spread}%, 0, 0) scale(${(1 + p * 0.38).toFixed(3)})`,
        }}
      />
    </div>
  );
};

/**
 * Video 6 (`V16`) & Video 9 (`V07`):
 * Pulsing concentric radar rings directing viewer attention cleanly onto evidence detail.
 */
export const FocusRadarRings: React.FC<{ color?: string; sizePx?: number }> = ({
  color = "#C8321A",
  sizePx = 150,
}) => {
  const frame = useCurrentFrame();
  const phaseA = (frame % 24) / 24;
  const phaseB = ((frame + 12) % 24) / 24;
  return (
    <div style={{ position: "relative", width: sizePx, height: sizePx, pointerEvents: "none" }}>
      {[phaseA, phaseB].map((ph, idx) => (
        <div
          key={idx}
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: "50%",
            border: `3px solid ${color}`,
            transform: `scale(${(0.3 + ph * 0.85).toFixed(3)})`,
            opacity: Math.max(0, 1 - ph),
          }}
        />
      ))}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: 14,
          height: 14,
          borderRadius: "50%",
          backgroundColor: color,
          border: "2px solid #FFFFFF",
          transform: "translate(-50%, -50%)",
        }}
      />
    </div>
  );
};

/**
 * Video 3 (`V04` at `0:05.5..0:07.5`) & Video 8 (`V23`):
 * Word-by-word rapid slam with `2.5px` decaying red/cyan RGB chromatic split (no SVG blur!).
 */
export const ChromaticWordSlam: React.FC<{
  words: string[];
  stepFrames?: number;
  sizePx?: number;
  baseColor?: string;
}> = ({ words, stepFrames = 13, sizePx = 76, baseColor = "#FBF8F0" }) => {
  const frame = useCurrentFrame();
  const safeWords = words.length ? words : ["PROOF"];
  const activeIdx = Math.min(safeWords.length - 1, Math.floor(frame / stepFrames));
  const hitFrame = activeIdx * stepFrames;
  const split = chromaticAberrationSplit(frame, hitFrame, 2.8);
  const pop = interpolate(frame - hitFrame, [0, 6], [1.14, 1.0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  const currentWord = safeWords[activeIdx];
  return (
    <div style={{ position: "relative", display: "inline-block", transform: `scale(${pop.toFixed(4)})` }}>
      {split > 0.1 && (
        <>
          <div style={{ position: "absolute", inset: 0, transform: `translate3d(-${split.toFixed(2)}px, 0, 0)`, opacity: 0.72, pointerEvents: "none" }}>
            <HinglishText text={currentWord} sizePx={sizePx} variant="display" align="center" color="#EF4444" />
          </div>
          <div style={{ position: "absolute", inset: 0, transform: `translate3d(${split.toFixed(2)}px, 0, 0)`, opacity: 0.72, pointerEvents: "none" }}>
            <HinglishText text={currentWord} sizePx={sizePx} variant="display" align="center" color="#06B6D4" />
          </div>
        </>
      )}
      <div style={{ position: "relative", zIndex: 2 }}>
        <HinglishText text={currentWord} sizePx={sizePx} variant="display" align="center" color={baseColor} />
      </div>
    </div>
  );
};

/**
 * Video 1 (`V08` at `0:40`) & Video 7 (`V10` at `1:30`):
 * Animated translucent yellow/cyan marker highlight sweep across archival evidence headline.
 */
export const AnimatedHighlighterStreak: React.FC<{
  text: string;
  markerColor?: string;
  textColor?: string;
  sizePx?: number;
  startFrame?: number;
}> = ({ text, markerColor = "#FDE047", textColor = "#14110E", sizePx = 22, startFrame = 6 }) => {
  const frame = useCurrentFrame();
  const sweep = interpolate(frame, [startFrame, startFrame + 20], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  return (
    <div style={{ position: "relative", display: "inline-block", padding: "6px 12px", overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 2,
          bottom: 2,
          width: `${sweep.toFixed(1)}%`,
          backgroundColor: markerColor,
          opacity: 0.88,
        }}
      />
      <div style={{ position: "relative", zIndex: 1 }}>
        <HinglishText text={text} sizePx={sizePx} variant="mono" weight={900} color={textColor} />
      </div>
    </div>
  );
};

/**
 * Hand-drawn marker/chalk overshoot loop (`sketch-fx.js` `1.06 * 2π` natural stroke overshoot).
 * Renders crisp double-pass SVG spline with zero Math.random().
 */
export const ProgressiveSketchCircle: React.FC<{
  width?: number;
  height?: number;
  color?: string;
  startFrame?: number;
  durationFrames?: number;
  seed?: number;
}> = ({
  width = 220,
  height = 120,
  color = "#C8321A",
  startFrame = 8,
  durationFrames = 22,
  seed = 19,
}) => {
  const frame = useCurrentFrame();
  const progress = interpolate(frame, [startFrame, startFrame + Math.max(4, durationFrames)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const steps = 40;
  const cx = width * 0.5;
  const cy = height * 0.5;
  const rx = width * 0.42;
  const ry = height * 0.38;
  const buildPath = (passOffset: number) => {
    const pts: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2 * 1.06;
      const wX = Math.sin(a * 5 + seed + passOffset) * 2.2;
      const wY = Math.cos(a * 4 + seed * 1.7 + passOffset) * 2.0;
      const px = (cx + Math.cos(a) * rx + wX).toFixed(1);
      const py = (cy + Math.sin(a) * ry + wY).toFixed(1);
      pts.push(i === 0 ? `M ${px} ${py}` : `L ${px} ${py}`);
    }
    return pts.join(" ");
  };
  const approxLen = Math.round(Math.PI * (rx + ry) * 1.12);
  const dashOff = Math.round(approxLen * (1 - progress));

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ pointerEvents: "none", overflow: "visible" }}>
      <path
        d={buildPath(0)}
        fill="none"
        stroke={color}
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeDasharray={approxLen}
        strokeDashoffset={dashOff}
        opacity={0.92}
      />
      <path
        d={buildPath(1.9)}
        fill="none"
        stroke={color}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeDasharray={approxLen}
        strokeDashoffset={dashOff}
        opacity={0.45}
      />
    </svg>
  );
};
