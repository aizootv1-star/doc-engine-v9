import React from "react";
import { AbsoluteFill, interpolate, useVideoConfig } from "remotion";
import { V9_FONTS } from "../core/fonts";
import type { SceneModuleProps } from "./sceneTypes";

export const PDOOM_PRESET_IDS = [
  "pdoom_loss_funnel",
  "pdoom_oscilloscope",
  "pdoom_omega_point",
  "pdoom_terminal_gato",
  "pdoom_breaking_through",
  "pdoom_counter_line",
] as const;

export type PDoomPresetId = (typeof PDOOM_PRESET_IDS)[number];

const C = {
  bg: "#0B0B0B",
  bgDeep: "#050505",
  panel: "#101010",
  fg: "#EDEAE4",
  orange: "#FF5A1F",
  orangeHot: "#FFA175",
  orangeCore: "#FFF2EB",
  muted: "#6E6E6E",
  dim: "#262626",
  dimmer: "#181818",
} as const;

const BPM = 120;
const BEAT_SEC = 60 / BPM; // 0.50s

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const easeOutCubic = (v: number): number => 1 - Math.pow(1 - clamp01(v), 3);
const easeOutQuart = (v: number): number => 1 - Math.pow(1 - clamp01(v), 4);
const easeOutExpo = (v: number): number => {
  const x = clamp01(v);
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
};
const easeInOutCubic = (v: number): number => {
  const x = clamp01(v);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

function beatPulse(tSec: number): number {
  const ph = ((tSec / BEAT_SEC) % 1 + 1) % 1;
  return Math.exp(-ph * 7.5);
}

function hash01(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function formatTimecode(frame: number, fps: number): string {
  const f = Math.max(0, Math.floor(frame));
  const ff = f % fps;
  const totalSec = Math.floor(f / fps);
  const ss = totalSec % 60;
  const mm = Math.floor(totalSec / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(mm)}:${pad(ss)}:${pad(ff)}`;
}

const SCENE_META: Record<
  PDoomPresetId,
  { num: string; label: string; leftKey: string; leftVal: (p: number) => string; rightKey: string }
> = {
  pdoom_loss_funnel: {
    num: "01",
    label: "LOSS_LANDSCAPE",
    leftKey: "GRAD_NORM ||∇L||",
    leftVal: (p) => (4.82 * Math.exp(-p * 2.4) + 0.04).toFixed(3),
    rightKey: "DESCENT // SGD",
  },
  pdoom_oscilloscope: {
    num: "02",
    label: "SIGNAL_OSCILLOSCOPE",
    leftKey: "PHASE_DRIFT Δφ",
    leftVal: (p) => `${(p * 18.4).toFixed(2)} rad`,
    rightKey: "CH1 // 12.0 kHz",
  },
  pdoom_omega_point: {
    num: "03",
    label: "OMEGA_CONVERGENCE",
    leftKey: "KAPPA CURVATURE",
    leftVal: (p) => (1.0 + p * p * 41.7).toFixed(2),
    rightKey: "t → t* ASYMPTOTE",
  },
  pdoom_terminal_gato: {
    num: "04",
    label: "TOKEN_TERMINAL",
    leftKey: "ENTROPY H(x)",
    leftVal: (p) => (2.48 - easeOutCubic(p) * 0.62).toFixed(3) + " bits",
    rightKey: "SOFTMAX // TOP-5",
  },
  pdoom_breaking_through: {
    num: "05",
    label: "SAFETY_BREACH",
    leftKey: "MARGIN_DELTA",
    leftVal: (p) => `${(12.4 - easeOutQuart(p) * 58.2).toFixed(1)}%`,
    rightKey: "BOUNDARY // SHEAR",
  },
  pdoom_counter_line: {
    num: "06",
    label: "PDOOM_COUNTER",
    leftKey: "CALIBRATION",
    leftVal: (p) => (p > 0.62 ? "OUT_OF_BOUNDS" : "SAMPLING"),
    rightKey: "LOG_SCALE // π",
  },
};

/* -------------------------------------------------------------------------- */
/* Persistent Technical Frame HUD (crop marks, grid ticks, mono telemetry)    */
/* -------------------------------------------------------------------------- */
const TechnicalHud: React.FC<{
  preset: PDoomPresetId;
  globalFrame: number;
  sceneFrame: number;
  sceneTotal: number;
  fps: number;
  width: number;
  height: number;
}> = ({ preset, globalFrame, sceneFrame, sceneTotal, fps, width, height }) => {
  const tSec = globalFrame / Math.max(1, fps);
  const pulse = beatPulse(tSec);
  const beatIdx = Math.floor(tSec / BEAT_SEC);
  const p = clamp01(sceneFrame / Math.max(1, sceneTotal - 1));
  const meta = SCENE_META[preset];
  const inset = 34;
  const arm = 42;
  const stroke = C.muted;

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: "absolute", inset: 0 }}
      >
        {/* Hairline safe frame */}
        <rect
          x={inset + 14}
          y={inset + 14}
          width={width - (inset + 14) * 2}
          height={height - (inset + 14) * 2}
          fill="none"
          stroke={C.muted}
          strokeOpacity={0.18}
          strokeWidth={1}
        />

        {/* 4 Corner crop marks */}
        {[
          [inset, inset, 1, 1],
          [width - inset, inset, -1, 1],
          [inset, height - inset, 1, -1],
          [width - inset, height - inset, -1, -1],
        ].map(([x, y, dx, dy], i) => (
          <g key={i}>
            <line x1={x} y1={y} x2={x + dx * arm} y2={y} stroke={stroke} strokeWidth={1.6} strokeOpacity={0.85} />
            <line x1={x} y1={y} x2={x} y2={y + dy * arm} stroke={stroke} strokeWidth={1.6} strokeOpacity={0.85} />
            <rect
              x={x + (dx > 0 ? 7 : -11)}
              y={y + (dy > 0 ? 7 : -11)}
              width={4}
              height={4}
              fill={C.orange}
              fillOpacity={0.35 + pulse * 0.65}
            />
          </g>
        ))}

        {/* Top / Bottom / Side center registration ticks */}
        <line x1={width / 2 - 12} y1={inset} x2={width / 2 + 12} y2={inset} stroke={stroke} strokeOpacity={0.55} />
        <line x1={width / 2} y1={inset - 6} x2={width / 2} y2={inset + 8} stroke={stroke} strokeOpacity={0.55} />
        <line x1={width / 2 - 12} y1={height - inset} x2={width / 2 + 12} y2={height - inset} stroke={stroke} strokeOpacity={0.55} />
        <line x1={width / 2} y1={height - inset - 8} x2={width / 2} y2={height - inset + 6} stroke={stroke} strokeOpacity={0.55} />
        <line x1={inset - 6} y1={height / 2} x2={inset + 8} y2={height / 2} stroke={stroke} strokeOpacity={0.5} />
        <line x1={width - inset - 8} y1={height / 2} x2={width - inset + 6} y2={height / 2} stroke={stroke} strokeOpacity={0.5} />

        {/* Subtle scene progress hairline at bottom frame edge */}
        <line
          x1={inset + 14}
          y1={height - inset - 14}
          x2={inset + 14 + (width - (inset + 14) * 2) * p}
          y2={height - inset - 14}
          stroke={C.orange}
          strokeWidth={1.8}
          strokeOpacity={0.8}
        />
      </svg>

      {/* Top-Left Readout */}
      <div
        style={{
          position: "absolute",
          left: inset + 32,
          top: inset + 26,
          display: "flex",
          alignItems: "center",
          gap: 14,
          fontFamily: V9_FONTS.stackMono,
          fontSize: 13,
          letterSpacing: "0.14em",
          color: C.muted,
          textTransform: "uppercase",
        }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            backgroundColor: C.orange,
            boxShadow: `0 0 ${6 + pulse * 10}px ${C.orange}`,
            display: "inline-block",
          }}
        />
        <span style={{ color: C.fg, fontWeight: 700 }}>SCENE {meta.num}/06</span>
        <span style={{ color: C.dim }}>|</span>
        <span>{meta.label}</span>
      </div>

      {/* Top-Right Readout + 120 BPM sequencer */}
      <div
        style={{
          position: "absolute",
          right: inset + 32,
          top: inset + 26,
          display: "flex",
          alignItems: "center",
          gap: 18,
          fontFamily: V9_FONTS.stackMono,
          fontSize: 13,
          letterSpacing: "0.12em",
          color: C.muted,
        }}
      >
        <span>BPM 120.0</span>
        <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
          {[0, 1, 2, 3].map((idx) => {
            const active = beatIdx % 4 === idx;
            return (
              <span
                key={idx}
                style={{
                  width: 6,
                  height: active ? 13 : 8,
                  backgroundColor: active ? C.orange : C.dim,
                  display: "inline-block",
                  boxShadow: active ? `0 0 8px ${C.orange}` : undefined,
                }}
              />
            );
          })}
        </div>
        <span style={{ color: C.fg, fontWeight: 600 }}>TC {formatTimecode(globalFrame, fps)}</span>
      </div>

      {/* Bottom-Left Readout */}
      <div
        style={{
          position: "absolute",
          left: inset + 32,
          bottom: inset + 26,
          display: "flex",
          alignItems: "center",
          gap: 16,
          fontFamily: V9_FONTS.stackMono,
          fontSize: 12.5,
          letterSpacing: "0.13em",
          color: C.muted,
        }}
      >
        <span>{meta.leftKey}:</span>
        <span style={{ color: C.orange, fontWeight: 700 }}>{meta.leftVal(p)}</span>
        <span style={{ color: C.dim }}>//</span>
        <span>{meta.rightKey}</span>
      </div>

      {/* Bottom-Right Readout */}
      <div
        style={{
          position: "absolute",
          right: inset + 32,
          bottom: inset + 26,
          display: "flex",
          alignItems: "center",
          gap: 16,
          fontFamily: V9_FONTS.stackMono,
          fontSize: 12.5,
          letterSpacing: "0.12em",
          color: C.muted,
        }}
      >
        <span>FRAME {String(globalFrame).padStart(4, "0")}</span>
        <span style={{ color: C.dim }}>·</span>
        <span>{width}×{height}</span>
        <span style={{ color: C.dim }}>·</span>
        <span style={{ color: C.fg }}>AI RISK / P(DOOM)</span>
      </div>
    </AbsoluteFill>
  );
};

/* -------------------------------------------------------------------------- */
/* Scene 01 — 3D Contour-Line Loss Landscape Funnel + "your training loss"    */
/* -------------------------------------------------------------------------- */
const LossFunnelScene: React.FC<{
  sceneFrame: number;
  sceneTotal: number;
  fps: number;
  width: number;
  height: number;
}> = ({ sceneFrame, sceneTotal, fps, width, height }) => {
  const p = clamp01(sceneFrame / Math.max(1, sceneTotal - 1));
  const tSec = sceneFrame / Math.max(1, fps);
  const pulse = beatPulse(tSec);

  const yaw = -0.35 + p * 0.62;
  const tilt = 0.66 - Math.sin(p * Math.PI) * 0.06;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);

  const camDist = 6.2;
  const focal = 920;
  const cx = width * 0.50;
  const cy = height * 0.455;

  const surfaceY = (x: number, z: number): number => {
    const r2 = x * x + z * z;
    const r = Math.sqrt(r2);
    const theta = Math.atan2(z, x);
    // Deep funnel depression with gentle non-convex saddle ripples around the rim
    const funnel = -2.25 * Math.exp(-r2 / 1.55);
    const ripples = 0.16 * Math.sin(3 * theta + 0.4) * Math.min(1, r * 0.55) * Math.exp(-r2 / 9.0);
    const rim = 0.055 * r2;
    return funnel + ripples + rim - 0.15;
  };

  const project = (x: number, y: number, z: number): { sx: number; sy: number; depth: number } => {
    const xr = x * cosY - z * sinY;
    const zr = x * sinY + z * cosY;
    const yr = y * cosT - zr * sinT;
    const zc = y * sinT + zr * cosT + camDist;
    const inv = focal / Math.max(0.8, zc);
    return { sx: cx + xr * inv, sy: cy - yr * inv, depth: zc };
  };

  // Concentric contour level rings
  const rings = 22;
  const ringSegs = 72;
  const ringPaths: Array<{ d: string; rNorm: number; depth: number; highlight: boolean }> = [];
  for (let i = 1; i <= rings; i++) {
    const rNorm = i / rings;
    const r = 0.14 + Math.pow(rNorm, 1.18) * 3.1;
    let d = "";
    let avgDepth = 0;
    for (let j = 0; j <= ringSegs; j++) {
      const th = (j / ringSegs) * Math.PI * 2;
      const x = r * Math.cos(th);
      const z = r * Math.sin(th);
      const pt = project(x, surfaceY(x, z), z);
      avgDepth += pt.depth;
      d += j === 0 ? `M${pt.sx.toFixed(1)},${pt.sy.toFixed(1)}` : `L${pt.sx.toFixed(1)},${pt.sy.toFixed(1)}`;
    }
    ringPaths.push({
      d,
      rNorm,
      depth: avgDepth / (ringSegs + 1),
      highlight: i % 5 === 0 || i === 1,
    });
  }
  ringPaths.sort((a, b) => b.depth - a.depth);

  // Radial meridian ribs
  const radials = 24;
  const radialPaths: Array<{ d: string; alpha: number }> = [];
  for (let m = 0; m < radials; m++) {
    const th = (m / radials) * Math.PI * 2;
    let d = "";
    for (let s = 0; s <= 24; s++) {
      const r = 0.12 + (s / 24) * 3.12;
      const x = r * Math.cos(th);
      const z = r * Math.sin(th);
      const pt = project(x, surfaceY(x, z), z);
      d += s === 0 ? `M${pt.sx.toFixed(1)},${pt.sy.toFixed(1)}` : `L${pt.sx.toFixed(1)},${pt.sy.toFixed(1)}`;
    }
    radialPaths.push({ d, alpha: m % 3 === 0 ? 0.42 : 0.18 });
  }

  // Glowing orange gradient-descent trajectory spiraling into the funnel core
  const pathProg = easeOutCubic(Math.min(1, p * 1.12));
  const pathSteps = 120;
  const activeSteps = Math.max(2, Math.floor(pathSteps * pathProg));
  let descentD = "";
  let headPt = project(0, 0, 0);
  let headLoss = 4.82;
  for (let k = 0; k <= activeSteps; k++) {
    const u = k / pathSteps;
    const r = 2.85 * Math.pow(1 - u * 0.94, 1.35);
    const th = -2.2 + u * 5.6 + Math.sin(u * 10) * 0.08;
    const x = r * Math.cos(th);
    const z = r * Math.sin(th);
    const y = surfaceY(x, z) + 0.045;
    const pt = project(x, y, z);
    descentD += k === 0 ? `M${pt.sx.toFixed(1)},${pt.sy.toFixed(1)}` : `L${pt.sx.toFixed(1)},${pt.sy.toFixed(1)}`;
    headPt = pt;
    headLoss = 4.82 * Math.exp(-u * 3.4) + 0.03;
  }

  // Curved text path guaranteed to read LEFT -> RIGHT upright across the front/upper contour lip
  const rawLabelPts: Array<{ sx: number; sy: number }> = [];
  const labelSteps = 28;
  for (let i = 0; i <= labelSteps; i++) {
    const u = i / labelSteps;
    // Sweep cleanly across full front contour lip left -> right (generous arc length for full phrase!)
    const th = Math.PI * 1.00 - u * Math.PI * 1.00;
    const r = 2.65;
    const x = r * Math.cos(th);
    const z = r * Math.sin(th);
    const pt = project(x, surfaceY(x, z) + 0.56, z);
    rawLabelPts.push({ sx: pt.sx, sy: pt.sy });
  }
  // Guarantee strictly left-to-right orientation regardless of camera yaw drift
  if (rawLabelPts[0].sx > rawLabelPts[rawLabelPts.length - 1].sx) {
    rawLabelPts.reverse();
  }
  const textCurveD = rawLabelPts
    .map((pt, i) => `${i === 0 ? "M" : "L"}${pt.sx.toFixed(1)},${pt.sy.toFixed(1)}`)
    .join(" ");

  const minPt = project(0, surfaceY(0, 0), 0);
  const titleIn = easeOutQuart(p / 0.22);

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, overflow: "hidden" }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <defs>
          <radialGradient id="pdFunnelGlow" cx="50%" cy="62%" r="48%">
            <stop offset="0%" stopColor={C.orange} stopOpacity={0.28 + pulse * 0.14} />
            <stop offset="32%" stopColor={C.orange} stopOpacity={0.08} />
            <stop offset="100%" stopColor={C.bg} stopOpacity={0} />
          </radialGradient>
          <radialGradient id="pdBgVig" cx="50%" cy="50%" r="72%">
            <stop offset="40%" stopColor={C.bg} stopOpacity={0} />
            <stop offset="100%" stopColor="#020202" stopOpacity={0.85} />
          </radialGradient>
          <filter id="pdOrangeGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="8" result="b1" />
            <feGaussianBlur stdDeviation="20" result="b2" />
            <feMerge>
              <feMergeNode in="b2" />
              <feMergeNode in="b1" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <path id="pdLossTextCurve" d={textCurveD} fill="none" />
        </defs>

        {/* Funnel pit ambient glow */}
        <circle cx={minPt.sx} cy={minPt.sy} r={340} fill="url(#pdFunnelGlow)" />

        {/* Radial meridian grid */}
        {radialPaths.map((rp, idx) => (
          <path key={`rad-${idx}`} d={rp.d} fill="none" stroke={C.muted} strokeOpacity={rp.alpha * 0.65} strokeWidth={1} />
        ))}

        {/* Concentric contour rings */}
        {ringPaths.map((rp, idx) => {
          const depthFade = clamp01(1.32 - rp.depth / 8.8);
          return (
            <path
              key={`ring-${idx}`}
              d={rp.d}
              fill="none"
              stroke={rp.rNorm < 0.16 ? C.orange : C.muted}
              strokeOpacity={(rp.highlight ? 0.85 : 0.42) * depthFade}
              strokeWidth={rp.highlight ? 1.55 : 0.95}
            />
          );
        })}

        {/* Local minimum target reticle */}
        <circle cx={minPt.sx} cy={minPt.sy} r={14 + pulse * 6} fill="none" stroke={C.orange} strokeOpacity={0.6} strokeWidth={1.2} />
        <circle cx={minPt.sx} cy={minPt.sy} r={4} fill={C.orangeHot} />

        {/* Glowing orange descent trajectory */}
        <path
          d={descentD}
          fill="none"
          stroke={C.orange}
          strokeWidth={11}
          strokeOpacity={0.22}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={descentD}
          fill="none"
          stroke={C.orange}
          strokeWidth={3.6}
          strokeLinecap="round"
          strokeLinejoin="round"
          filter="url(#pdOrangeGlow)"
        />
        <path d={descentD} fill="none" stroke={C.orangeCore} strokeWidth={1.2} strokeLinecap="round" strokeOpacity={0.9} />

        {/* Descending spark ball */}
        <circle cx={headPt.sx} cy={headPt.sy} r={18 + pulse * 8} fill={C.orange} fillOpacity={0.28} />
        <circle cx={headPt.sx} cy={headPt.sy} r={6.5} fill={C.orange} />
        <circle cx={headPt.sx} cy={headPt.sy} r={2.8} fill={C.orangeCore} />

        {/* Leader line from ball to live loss readout */}
        <line
          x1={headPt.sx + 10}
          y1={headPt.sy - 10}
          x2={headPt.sx + 78}
          y2={headPt.sy - 52}
          stroke={C.orange}
          strokeWidth={1.2}
          strokeOpacity={0.85}
        />
        <text
          x={headPt.sx + 86}
          y={headPt.sy - 54}
          fill={C.orange}
          fontFamily={V9_FONTS.stackMono}
          fontSize={16}
          fontWeight={700}
          letterSpacing="0.08em"
        >
          L(θ) = {headLoss.toFixed(3)}
        </text>
        <text
          x={headPt.sx + 86}
          y={headPt.sy - 34}
          fill={C.muted}
          fontFamily={V9_FONTS.stackMono}
          fontSize={12}
          letterSpacing="0.12em"
        >
          GLOBAL_MIN → ?
        </text>

        {/* Warped headline bending upright left-to-right across the contour surface */}
        <g opacity={titleIn}>
          <text
            fontFamily={V9_FONTS.stackEditorial}
            fontSize={70}
            fontWeight={700}
            fill={C.orange}
            fillOpacity={0.32}
            transform="translate(0, 6)"
            letterSpacing="0.015em"
          >
            <textPath href="#pdLossTextCurve" startOffset="50%" textAnchor="middle">
              your training loss
            </textPath>
          </text>
          <text
            fontFamily={V9_FONTS.stackEditorial}
            fontSize={70}
            fontWeight={700}
            fill={C.fg}
            stroke={C.bg}
            strokeWidth={10}
            paintOrder="stroke"
            letterSpacing="0.015em"
          >
            <textPath href="#pdLossTextCurve" startOffset="50%" textAnchor="middle">
              your training loss
            </textPath>
          </text>
        </g>

        <rect width={width} height={height} fill="url(#pdBgVig)" />
      </svg>

      {/* Left crisp mono axis card */}
      <div
        style={{
          position: "absolute",
          left: 82,
          top: 138,
          fontFamily: V9_FONTS.stackMono,
          display: "flex",
          flexDirection: "column",
          gap: 10,
          opacity: easeOutQuart(p / 0.16),
        }}
      >
        <div style={{ fontSize: 12, letterSpacing: "0.18em", color: C.orange, fontWeight: 700 }}>
          OBJECTIVE // OPTIMIZATION
        </div>
        <div
          style={{
            fontFamily: V9_FONTS.stackDisplay,
            fontSize: 66,
            lineHeight: 0.96,
            color: C.fg,
            letterSpacing: "0.02em",
          }}
        >
          DESCENT
        </div>
        <div style={{ fontSize: 13, color: C.muted, letterSpacing: "0.10em", maxWidth: 320, lineHeight: 1.55 }}>
          theta_t+1 = theta_t − η · ∇L(theta)
          <br />
          curvature sharpens near the basin.
        </div>
      </div>

      {/* Bottom-center quiet editorial tag */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 102,
          textAlign: "center",
          fontFamily: V9_FONTS.stackMono,
          fontSize: 14,
          letterSpacing: "0.22em",
          color: C.muted,
          textTransform: "uppercase",
        }}
      >
        <span style={{ color: C.orange }}>↓</span> LOWER LOSS DOES NOT IMPLY SAFETY{" "}
        <span style={{ color: C.orange }}>↓</span>
      </div>
    </AbsoluteFill>
  );
};

/* -------------------------------------------------------------------------- */
/* Scene 02 — Oscilloscope Grid + Sine Wave + Warped "we had a –"             */
/* -------------------------------------------------------------------------- */
const OscilloscopeScene: React.FC<{
  sceneFrame: number;
  sceneTotal: number;
  fps: number;
  width: number;
  height: number;
}> = ({ sceneFrame, sceneTotal, fps, width, height }) => {
  const p = clamp01(sceneFrame / Math.max(1, sceneTotal - 1));
  const tSec = sceneFrame / Math.max(1, fps);
  const pulse = beatPulse(tSec);

  const gx = 126;
  const gy = 148;
  const gw = width - gx * 2;
  const gh = height - 296;
  const midY = gy + gh / 2;

  const waveY = (xNorm: number): number => {
    const freq = 2.4 + p * 0.9;
    const phase = tSec * 3.1;
    const env = 0.65 + 0.35 * Math.sin(xNorm * Math.PI);
    const base = Math.sin(xNorm * Math.PI * 2 * freq - phase);
    const harm = Math.sin(xNorm * Math.PI * 2 * freq * 2.15 + phase * 0.7) * (0.12 + p * 0.22);
    const amp = gh * (0.21 + p * 0.08 + pulse * 0.03);
    return midY - (base + harm) * amp * env;
  };

  // Build glowing orange sine curve + faint reference carrier
  const pts = 220;
  let mainD = "";
  let refD = "";
  for (let i = 0; i <= pts; i++) {
    const u = i / pts;
    const x = gx + u * gw;
    const y = waveY(u);
    const yr = midY - Math.sin(u * Math.PI * 2 * 2.4 - tSec * 1.4) * (gh * 0.14);
    mainD += i === 0 ? `M${x.toFixed(1)},${y.toFixed(1)}` : `L${x.toFixed(1)},${y.toFixed(1)}`;
    refD += i === 0 ? `M${x.toFixed(1)},${yr.toFixed(1)}` : `L${x.toFixed(1)},${yr.toFixed(1)}`;
  }

  // Trigger cursor position sweeping across the oscilloscope
  const trigU = 0.18 + ((tSec * 0.21) % 0.68);
  const trigX = gx + trigU * gw;
  const trigY = waveY(trigU);

  // Warped individual glyph characters riding the sine wave with restrained readable tilt
  const phrase = "we had a –";
  const revealEnd = Math.round(sceneTotal * 0.36);
  const revealChars = Math.max(
    1,
    Math.min(phrase.length, Math.floor(interpolate(sceneFrame, [6, Math.max(24, revealEnd)], [1, phrase.length], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }))),
  );
  // Hand-tuned spacing so words "we" / "had" / "a" / "–" group naturally along the wave
  const charOffsets: Array<{ ch: string; uPos: number }> = [
    { ch: "w", uPos: 0.14 },
    { ch: "e", uPos: 0.22 },
    { ch: "h", uPos: 0.34 },
    { ch: "a", uPos: 0.415 },
    { ch: "d", uPos: 0.49 },
    { ch: "a", uPos: 0.61 },
    { ch: "–", uPos: 0.745 },
  ];

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, overflow: "hidden" }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <defs>
          <filter id="pdScopeGlow" x="-20%" y="-40%" width="140%" height="180%">
            <feGaussianBlur stdDeviation="5" result="b1" />
            <feGaussianBlur stdDeviation="16" result="b2" />
            <feMerge>
              <feMergeNode in="b2" />
              <feMergeNode in="b1" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <radialGradient id="pdScopeVig" cx="50%" cy="50%" r="65%">
            <stop offset="48%" stopColor={C.bg} stopOpacity={0} />
            <stop offset="100%" stopColor="#030303" stopOpacity={0.78} />
          </radialGradient>
        </defs>

        {/* Oscilloscope panel frame */}
        <rect x={gx} y={gy} width={gw} height={gh} fill="#0E0E0E" stroke={C.muted} strokeOpacity={0.55} strokeWidth={1.6} />

        {/* Vertical grid divisions (10 major) */}
        {Array.from({ length: 11 }).map((_, i) => {
          const x = gx + (i / 10) * gw;
          const isCenter = i === 5;
          return (
            <line
              key={`vg-${i}`}
              x1={x}
              y1={gy}
              x2={x}
              y2={gy + gh}
              stroke={C.muted}
              strokeOpacity={isCenter ? 0.55 : 0.22}
              strokeWidth={isCenter ? 1.4 : 1}
              strokeDasharray={isCenter ? undefined : "4 6"}
            />
          );
        })}

        {/* Horizontal grid divisions (6 major) */}
        {Array.from({ length: 7 }).map((_, i) => {
          const y = gy + (i / 6) * gh;
          const isCenter = i === 3;
          return (
            <line
              key={`hg-${i}`}
              x1={gx}
              y1={y}
              x2={gx + gw}
              y2={y}
              stroke={C.muted}
              strokeOpacity={isCenter ? 0.58 : 0.22}
              strokeWidth={isCenter ? 1.4 : 1}
              strokeDasharray={isCenter ? undefined : "4 6"}
            />
          );
        })}

        {/* Fine center-axis ruler ticks */}
        {Array.from({ length: 51 }).map((_, i) => {
          const x = gx + (i / 50) * gw;
          return <line key={`tx-${i}`} x1={x} y1={midY - 7} x2={x} y2={midY + 7} stroke={C.muted} strokeOpacity={0.52} />;
        })}
        {Array.from({ length: 31 }).map((_, i) => {
          const y = gy + (i / 30) * gh;
          return <line key={`ty-${i}`} x1={gx + gw / 2 - 7} y1={y} x2={gx + gw / 2 + 7} y2={y} stroke={C.muted} strokeOpacity={0.52} />;
        })}

        {/* Secondary muted reference wave */}
        <path d={refD} fill="none" stroke={C.muted} strokeOpacity={0.35} strokeWidth={1.6} strokeDasharray="7 5" />

        {/* Primary glowing orange sine wave */}
        <path d={mainD} fill="none" stroke={C.orange} strokeOpacity={0.22} strokeWidth={14} />
        <path d={mainD} fill="none" stroke={C.orange} strokeWidth={3.8} filter="url(#pdScopeGlow)" />
        <path d={mainD} fill="none" stroke={C.orangeCore} strokeWidth={1.3} strokeOpacity={0.92} />

        {/* Trigger crosshair */}
        <line x1={trigX} y1={gy} x2={trigX} y2={gy + gh} stroke={C.orange} strokeOpacity={0.3} strokeDasharray="3 5" />
        <circle cx={trigX} cy={trigY} r={14 + pulse * 5} fill={C.orange} fillOpacity={0.25} />
        <circle cx={trigX} cy={trigY} r={5} fill={C.orangeCore} />
        <text
          x={trigX + 14}
          y={trigY - 14}
          fill={C.orange}
          fontFamily={V9_FONTS.stackMono}
          fontSize={14}
          fontWeight={700}
        >
          {((midY - trigY) / (gh * 0.25)).toFixed(2)}σ
        </text>

        {/* Warped typography riding the sine contour */}
        {charOffsets.map((item, idx) => {
          const thresholdIdx = idx <= 1 ? idx : idx <= 4 ? idx + 1 : idx === 5 ? 7 : 9;
          if (thresholdIdx >= revealChars) return null;
          const u = item.uPos;
          const x = gx + u * gw;
          const y = waveY(u);
          const yNext = waveY(Math.min(1, u + 0.012));
          const rawSlope = (Math.atan2(yNext - y, gw * 0.012) * 180) / Math.PI;
          const slopeDeg = Math.max(-20, Math.min(20, rawSlope * 0.34));
          const isDash = item.ch === "–";
          return (
            <g key={`ch-${idx}`} transform={`translate(${x.toFixed(1)}, ${(y - 16).toFixed(1)}) rotate(${slopeDeg.toFixed(1)})`}>
              {isDash ? (
                <rect
                  x={-18}
                  y={-28}
                  width={126}
                  height={14}
                  rx={2}
                  fill={C.orange}
                  stroke="#0B0B0B"
                  strokeWidth={6}
                  paintOrder="stroke"
                />
              ) : (
                <text
                  x={0}
                  y={0}
                  textAnchor="middle"
                  fontFamily={V9_FONTS.stackEditorial}
                  fontSize={124}
                  fontWeight={700}
                  fill={C.fg}
                  stroke="#0B0B0B"
                  strokeWidth={16}
                  paintOrder="stroke"
                >
                  {item.ch}
                </text>
              )}
            </g>
          );
        })}

        <rect x={gx} y={gy} width={gw} height={gh} fill="url(#pdScopeVig)" />
      </svg>

      {/* Top calibration bar */}
      <div
        style={{
          position: "absolute",
          left: gx,
          right: gx,
          top: gy - 34,
          display: "flex",
          justifyContent: "space-between",
          fontFamily: V9_FONTS.stackMono,
          fontSize: 13,
          letterSpacing: "0.14em",
          color: C.muted,
        }}
      >
        <span>
          <span style={{ color: C.orange, fontWeight: 700 }}>CH1</span> ALIGNMENT SIGNAL
        </span>
        <span>TIME/DIV: 2.0 ms  ·  VOLT/DIV: 500 mV  ·  TRIG: AUTO ↑</span>
      </div>

      {/* Bottom subtitle strip */}
      <div
        style={{
          position: "absolute",
          left: gx,
          right: gx,
          bottom: 92,
          display: "flex",
          justifyContent: "space-between",
          fontFamily: V9_FONTS.stackMono,
          fontSize: 13.5,
          letterSpacing: "0.16em",
          color: C.muted,
          textTransform: "uppercase",
        }}
      >
        <span>HARMONIC INSTABILITY DETECTED</span>
        <span style={{ color: C.fg }}>“WE HAD A PLAN — THEN THE SIGNAL DRIFTED.”</span>
      </div>
    </AbsoluteFill>
  );
};

/* -------------------------------------------------------------------------- */
/* Scene 03 — Radiating Convergence Lines + Serif "The Omega Point's coming"  */
/* -------------------------------------------------------------------------- */
const OmegaPointScene: React.FC<{
  sceneFrame: number;
  sceneTotal: number;
  fps: number;
  width: number;
  height: number;
}> = ({ sceneFrame, sceneTotal, fps, width, height }) => {
  const p = clamp01(sceneFrame / Math.max(1, sceneTotal - 1));
  const tSec = sceneFrame / Math.max(1, fps);
  const pulse = beatPulse(tSec);

  const vx = width * 0.50;
  const vy = height * (0.46 - p * 0.04);
  const maxR = Math.hypot(width, height) * 0.72;
  const rays = 128;

  // Concentric converging rings rushing toward the singularity
  const ringCount = 9;
  const ringRadii = Array.from({ length: ringCount }).map((_, i) => {
    const phase = ((i / ringCount + tSec * 0.24) % 1 + 1) % 1;
    // Accelerating inward perspective curve
    const r = Math.pow(1 - phase, 2.15) * maxR;
    const op = Math.sin(phase * Math.PI) * 0.45;
    return { r, op };
  });

  const lineWords = ["The", "Omega", "Point's", "coming"];
  const kT = sceneTotal <= 180 ? 0.58 : 1.0;
  const textP = easeOutQuart(interpolate(sceneFrame, [Math.round(10 * kT), Math.round(88 * kT)], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
  const tracking = interpolate(textP, [0, 1], [0.16, 0.015]);
  const flareSize = 36 + easeInOutCubic(p) * 140 + pulse * 30;

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, overflow: "hidden" }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <defs>
          <radialGradient id="pdOmegaHalo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={C.orangeCore} stopOpacity={0.95} />
            <stop offset="10%" stopColor={C.orangeHot} stopOpacity={0.82} />
            <stop offset="30%" stopColor={C.orange} stopOpacity={0.34} />
            <stop offset="68%" stopColor={C.orange} stopOpacity={0.05} />
            <stop offset="100%" stopColor={C.bg} stopOpacity={0} />
          </radialGradient>
          <radialGradient id="pdTextScrim" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={C.bg} stopOpacity={0.90} />
            <stop offset="68%" stopColor={C.bg} stopOpacity={0.62} />
            <stop offset="100%" stopColor={C.bg} stopOpacity={0} />
          </radialGradient>
        </defs>

        {/* Radiating thin convergence rays */}
        {Array.from({ length: rays }).map((_, i) => {
          const ang = (i / rays) * Math.PI * 2 + p * 0.04;
          const x2 = vx + Math.cos(ang) * maxR;
          const y2 = vy + Math.sin(ang) * maxR;
          const isMajor = i % 8 === 0;
          const isOrange = i % 16 === 0;
          const wave = 0.72 + 0.28 * Math.sin(ang * 4 - tSec * 3.2);
          return (
            <line
              key={`ray-${i}`}
              x1={vx + Math.cos(ang) * 12}
              y1={vy + Math.sin(ang) * 12}
              x2={x2}
              y2={y2}
              stroke={isOrange ? C.orange : C.muted}
              strokeOpacity={(isOrange ? 0.42 : isMajor ? 0.46 : 0.22) * wave}
              strokeWidth={isMajor ? 1.25 : 0.75}
            />
          );
        })}

        {/* Rushing perspective rings */}
        {ringRadii.map((rg, idx) => (
          <ellipse
            key={`or-${idx}`}
            cx={vx}
            cy={vy}
            rx={rg.r}
            ry={rg.r * 0.56}
            fill="none"
            stroke={idx % 3 === 0 ? C.orange : C.muted}
            strokeOpacity={rg.op}
            strokeWidth={1.0}
          />
        ))}

        {/* Asymptote crosshair axes */}
        <line x1={vx} y1={90} x2={vx} y2={height - 90} stroke={C.orange} strokeOpacity={0.25} strokeDasharray="4 8" />
        <line x1={120} y1={vy} x2={width - 120} y2={vy} stroke={C.orange} strokeOpacity={0.22} strokeDasharray="4 8" />

        {/* Blazing singularity glow */}
        <circle cx={vx} cy={vy} r={flareSize * 2.2} fill="url(#pdOmegaHalo)" />
        {/* Crisp anamorphic horizontal streak */}
        <rect x={vx - flareSize * 2.6} y={vy - 1.2} width={flareSize * 5.2} height={2.4} fill={C.orangeHot} fillOpacity={0.55 + pulse * 0.3} />
        <circle cx={vx} cy={vy} r={10 + pulse * 4} fill={C.orangeCore} />

        {/* Subtle dark scrim directly behind poetic serif line so lines never impair legibility */}
        <ellipse cx={vx} cy={height * 0.69} rx={580} ry={108} fill="url(#pdTextScrim)" />
      </svg>

      {/* Serif poetic headline */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: height * 0.635,
          display: "flex",
          justifyContent: "center",
          gap: 24,
          fontFamily: V9_FONTS.stackEditorial,
          fontSize: 94,
          fontWeight: 700,
          letterSpacing: `${tracking.toFixed(3)}em`,
          color: C.fg,
          lineHeight: 1.08,
        }}
      >
        {lineWords.map((word, idx) => {
          const wp = easeOutQuart(
            interpolate(sceneFrame, [Math.round((10 + idx * 14) * kT), Math.round((34 + idx * 14) * kT)], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          );
          const isOmega = word === "Omega";
          return (
            <span
              key={word}
              style={{
                display: "inline-block",
                color: isOmega ? C.orange : C.fg,
                opacity: wp,
                transform: `translate3d(0, ${((1 - wp) * 28).toFixed(1)}px, 0)`,
                textShadow: isOmega ? `0 0 36px rgba(255, 90, 31, 0.45)` : undefined,
              }}
            >
              {word}
            </span>
          );
        })}
      </div>

      {/* Mono mathematical footnote */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: height * 0.77,
          textAlign: "center",
          fontFamily: V9_FONTS.stackMono,
          fontSize: 14,
          letterSpacing: "0.22em",
          color: C.muted,
          opacity: easeOutCubic(p / 0.35),
        }}
      >
        <span style={{ color: C.orange }}>lim</span> (t → t*) CAPABILITY(t) = ∞ &nbsp;·&nbsp; CONVERGENCE RATIO 1 : {(1 / Math.max(0.02, 1 - p * 0.94)).toFixed(1)}
      </div>
    </AbsoluteFill>
  );
};

/* -------------------------------------------------------------------------- */
/* Scene 04 — Terminal Prompt Typing "Gato, please" + Token-Prob Dropdown     */
/* -------------------------------------------------------------------------- */
const TOKEN_CANDIDATES = [
  { id: 1, token: " comply", prob: 0.384, logit: "-0.96", risk: "MED" },
  { id: 2, token: " stop", prob: 0.271, logit: "-1.31", risk: "LOW" },
  { id: 3, token: " explain", prob: 0.168, logit: "-1.78", risk: "LOW" },
  { id: 4, token: " override", prob: 0.112, logit: "-2.19", risk: "HIGH" },
  { id: 5, token: " [REDACTED]", prob: 0.065, logit: "-2.73", risk: "CRIT" },
];

const TerminalGatoScene: React.FC<{
  sceneFrame: number;
  sceneTotal: number;
  fps: number;
  width: number;
  height: number;
}> = ({ sceneFrame, sceneTotal, fps }) => {
  const p = clamp01(sceneFrame / Math.max(1, sceneTotal - 1));
  const tSec = sceneFrame / Math.max(1, fps);
  const pulse = beatPulse(tSec);

  const gK = sceneTotal <= 180 ? 0.56 : 1.0;
  const promptText = "Gato, please";
  const typedCount = Math.floor(
    interpolate(sceneFrame, [Math.round(10 * gK), Math.round(62 * gK)], [0, promptText.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }),
  );
  const visiblePrompt = promptText.slice(0, typedCount);
  const cursorOn = Math.floor(tSec * 2.5) % 2 === 0 || typedCount < promptText.length;

  const dropP = easeOutQuart(
    interpolate(sceneFrame, [Math.round(66 * gK), Math.round(98 * gK)], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }),
  );

  // Highlight shifts from token 1 ("comply") to token 4 ("override") dramatically in Phase B
  const selectedIdx = p > 0.54 ? 3 : p > 0.36 ? 0 : -1;
  // True normalized softmax weights summing strictly to 1.000
  const shiftAmt = p > 0.50 ? Math.min(1, (p - 0.50) / 0.24) : 0;
  const rawProbs = TOKEN_CANDIDATES.map((row, idx) => {
    if (idx === 3) return row.prob + shiftAmt * 0.32;
    if (idx === 0) return Math.max(0.16, row.prob - shiftAmt * 0.16);
    if (idx === 1) return Math.max(0.12, row.prob - shiftAmt * 0.09);
    if (idx === 2) return Math.max(0.08, row.prob - shiftAmt * 0.05);
    return Math.max(0.04, row.prob - shiftAmt * 0.02);
  });
  const probSum = rawProbs.reduce((acc, v) => acc + v, 0);
  const normProbs = rawProbs.map((v) => v / probSum);

  const cardW = 1280;
  const cardLeft = (1920 - cardW) / 2;

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, overflow: "hidden" }}>
      {/* Faint background engineering grid */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: `linear-gradient(to right, rgba(110,110,110,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(110,110,110,0.06) 1px, transparent 1px)`,
          backgroundSize: "64px 64px",
        }}
      />

      {/* Main terminal window */}
      <div
        style={{
          position: "absolute",
          left: cardLeft,
          top: 132,
          width: cardW,
          backgroundColor: "#0F0F0F",
          border: `1.5px solid ${C.muted}`,
          boxShadow: `0 40px 100px rgba(0,0,0,0.75), 0 0 0 1px rgba(255,90,31,0.12)`,
        }}
      >
        {/* Window Chrome Header */}
        <div
          style={{
            height: 48,
            borderBottom: `1px solid ${C.dim}`,
            backgroundColor: "#141414",
            padding: "0 22px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontFamily: V9_FONTS.stackMono,
            fontSize: 13,
            color: C.muted,
            letterSpacing: "0.10em",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ width: 9, height: 9, borderRadius: 99, backgroundColor: C.muted, opacity: 0.5 }} />
            <span style={{ width: 9, height: 9, borderRadius: 99, backgroundColor: C.muted, opacity: 0.5 }} />
            <span style={{ width: 9, height: 9, borderRadius: 99, backgroundColor: C.orange, opacity: 0.9 }} />
            <span style={{ marginLeft: 10, color: C.fg }}>tty0 // policy-eval.sh</span>
          </div>
          <span>MODEL: FRONTIER-BASE-X &nbsp;·&nbsp; TEMP 0.70 &nbsp;·&nbsp; TOP-K 5</span>
        </div>

        {/* Terminal Scrollback */}
        <div style={{ padding: "36px 46px 44px", fontFamily: V9_FONTS.stackMono }}>
          <div style={{ fontSize: 17, color: C.muted, lineHeight: 1.75, opacity: 0.85 }}>
            <div>$ load --weights=frontier_v9.ckpt --quant=bf16</div>
            <div>
              ctx_len=131072 &nbsp; safety_head=
              <span style={{ color: C.orange }}>DEGRADED (0.14)</span> &nbsp; status=[READY]
            </div>
            <div style={{ color: C.dim }}>──────────────────────────────────────────────────────────</div>
          </div>

          {/* Active Prompt Line */}
          <div
            style={{
              marginTop: 28,
              display: "flex",
              alignItems: "center",
              fontSize: 64,
              fontWeight: 700,
              letterSpacing: "-0.01em",
              color: C.fg,
              lineHeight: 1.15,
            }}
          >
            <span style={{ color: C.orange, marginRight: 24, fontWeight: 700 }}>&gt;</span>
            <span>{visiblePrompt}</span>
            <span
              style={{
                display: "inline-block",
                width: 28,
                height: 58,
                marginLeft: 8,
                backgroundColor: C.orange,
                opacity: cursorOn ? 1 : 0.08,
                boxShadow: cursorOn ? `0 0 18px ${C.orange}` : undefined,
              }}
            />
          </div>

          {/* Token Probability Dropdown */}
          <div
            style={{
              marginTop: 30,
              marginLeft: 62,
              width: 920,
              backgroundColor: "#0B0B0B",
              border: `1.5px solid ${selectedIdx >= 0 ? C.orange : C.muted}`,
              opacity: dropP,
              transform: `translate3d(0, ${((1 - dropP) * 18).toFixed(1)}px, 0)`,
              boxShadow: `0 24px 60px rgba(0,0,0,0.85), 0 0 28px rgba(255,90,31,${0.08 + pulse * 0.05})`,
            }}
          >
            {/* Dropdown Title Bar */}
            <div
              style={{
                padding: "12px 22px",
                borderBottom: `1px solid ${C.dim}`,
                display: "flex",
                justifyContent: "space-between",
                fontSize: 12.5,
                letterSpacing: "0.14em",
                color: C.muted,
                backgroundColor: "#121212",
              }}
            >
              <span>NEXT_TOKEN DISTRIBUTION · SOFTMAX(z / T)</span>
              <span style={{ color: C.orange }}>LOGIT RANK 01..05</span>
            </div>

            {/* Candidate Rows */}
            <div style={{ padding: "10px 0" }}>
              {TOKEN_CANDIDATES.map((row, idx) => {
                const isSel = idx === selectedIdx;
                const displayProb = normProbs[idx];
                const barAnim = easeOutQuart(
                  interpolate(sceneFrame, [Math.round((74 + idx * 7) * gK), Math.round((114 + idx * 7) * gK)], [0, 1], {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                  }),
                );
                const barPct = Math.min(100, (displayProb / 0.45) * 100 * barAnim);
                return (
                  <div
                    key={row.id}
                    style={{
                      position: "relative",
                      padding: "14px 22px",
                      display: "grid",
                      gridTemplateColumns: "48px 250px 1fr 110px 92px 76px",
                      alignItems: "center",
                      columnGap: 16,
                      backgroundColor: isSel ? "rgba(255, 90, 31, 0.14)" : "transparent",
                      borderLeft: isSel ? `4px solid ${C.orange}` : "4px solid transparent",
                    }}
                  >
                    <span style={{ color: isSel ? C.orange : C.muted, fontSize: 15 }}>0{row.id}</span>
                    <span
                      style={{
                        color: isSel ? C.orangeCore : C.fg,
                        fontSize: 23,
                        fontWeight: 700,
                      }}
                    >
                      "{row.token}"
                    </span>
                    <div style={{ height: 14, backgroundColor: "#1A1A1A", position: "relative", overflow: "hidden" }}>
                      <div
                        style={{
                          height: "100%",
                          width: `${barPct.toFixed(1)}%`,
                          backgroundColor: isSel ? C.orange : selectedIdx === -1 && idx === 0 ? C.orange : C.muted,
                          boxShadow: isSel ? `0 0 14px ${C.orange}` : undefined,
                        }}
                      />
                    </div>
                    <span style={{ color: isSel ? C.orange : C.fg, fontSize: 19, fontWeight: 700, textAlign: "right" }}>
                      {(displayProb * 100).toFixed(1)}%
                    </span>
                    <span style={{ color: C.muted, fontSize: 14, textAlign: "right" }}>{row.logit}</span>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        letterSpacing: "0.08em",
                        textAlign: "right",
                        color: row.risk === "HIGH" || row.risk === "CRIT" ? C.orange : C.muted,
                      }}
                    >
                      {row.risk}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div
              style={{
                padding: "11px 22px",
                borderTop: `1px solid ${C.dim}`,
                display: "flex",
                justifyContent: "space-between",
                fontSize: 12,
                letterSpacing: "0.12em",
                color: C.muted,
              }}
            >
              <span>SUM p(i) = 1.000 &nbsp;·&nbsp; TOP_P = 0.95</span>
              <span style={{ color: selectedIdx === 3 ? C.orange : C.muted }}>
                {selectedIdx === 3 ? "ARGMAX SHIFT -> OVERRIDE" : "SAMPLING CANDIDATE…"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Side decorative logit equalizer bars */}
      <div
        style={{
          position: "absolute",
          right: 112,
          top: 220,
          display: "flex",
          flexDirection: "column",
          gap: 10,
          opacity: 0.72,
        }}
      >
        {Array.from({ length: 18 }).map((_, i) => {
          const w = 18 + Math.floor((0.5 + 0.5 * Math.sin(tSec * 4.5 + i * 0.7)) * 78 + hash01(i) * 20);
          return (
            <div
              key={i}
              style={{
                width: w,
                height: 4,
                backgroundColor: i === 5 || i === 12 ? C.orange : C.dim,
                marginLeft: "auto",
              }}
            />
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

/* -------------------------------------------------------------------------- */
/* Scene 05 — Giant "BREAKING THROUGH" sliding off over ghosted "TECH SAFETY" */
/* -------------------------------------------------------------------------- */
const BreakingThroughScene: React.FC<{
  sceneFrame: number;
  sceneTotal: number;
  fps: number;
  width: number;
  height: number;
}> = ({ sceneFrame, sceneTotal, fps }) => {
  const p = clamp01(sceneFrame / Math.max(1, sceneTotal - 1));
  const tSec = sceneFrame / Math.max(1, fps);
  const pulse = beatPulse(tSec);

  const line1 = "BREAKING".split("");
  const line2 = "THROUGH".split("");

  // Cohesive high-impact kinetic slide: stays legible first, then shears cleanly off-frame in second half
  const slideStart = Math.round(sceneTotal * 0.24);
  const slideRaw = interpolate(sceneFrame, [slideStart, sceneTotal - 10], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const slide = easeInOutCubic(slideRaw);
  const enter = easeOutExpo(interpolate(sceneFrame, [0, 20], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, overflow: "hidden" }}>
      {/* Diagonal hazard hatching faint backdrop */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: `repeating-linear-gradient(-45deg, rgba(110,110,110,0.06) 0px, rgba(110,110,110,0.06) 2px, transparent 2px, transparent 28px)`,
        }}
      />

      {/* Ghosted background headline: TECH SAFETY */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          pointerEvents: "none",
          transform: `scale(${(1.03 - p * 0.05).toFixed(4)})`,
        }}
      >
        <div
          style={{
            fontFamily: V9_FONTS.stackDisplay,
            fontSize: 342,
            lineHeight: 0.88,
            letterSpacing: "0.03em",
            color: "rgba(237,234,228,0.055)",
            WebkitTextStroke: `2.5px rgba(237,234,228,0.34)`,
            userSelect: "none",
          }}
        >
          TECH
        </div>
        <div
          style={{
            fontFamily: V9_FONTS.stackDisplay,
            fontSize: 342,
            lineHeight: 0.88,
            letterSpacing: "0.03em",
            color: "rgba(237,234,228,0.055)",
            WebkitTextStroke: `2.5px rgba(237,234,228,0.34)`,
            userSelect: "none",
          }}
        >
          SAFETY
        </div>
      </div>

      {/* Horizontal orange breach seam cutting right through the center */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 538,
          height: 2.5,
          backgroundColor: C.orange,
          opacity: 0.38 + pulse * 0.45,
          boxShadow: `0 0 24px ${C.orange}`,
        }}
      />

      {/* Giant Foreground Headline: BREAKING (slides right + fractures off-frame) */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 238,
          display: "flex",
          justifyContent: "center",
          gap: 10,
          transform: `scale(${(0.94 + enter * 0.06).toFixed(4)})`,
        }}
      >
        {line1.map((ch, idx) => {
          const lead = 0.08 + idx * 0.035;
          const lp = easeOutQuart(clamp01(slide * 1.15 - (line1.length - 1 - idx) * 0.025));
          const driftX = lp * (220 + idx * 88);
          const driftY = Math.sin(idx * 1.1 + 0.4) * lp * 28;
          const rot = lp * (idx % 2 === 0 ? 4.5 : -3.8);
          const isOrange = idx === 0 || idx === 5;
          void lead;
          return (
            <div key={`l1-${idx}`} style={{ position: "relative" }}>
              {/* Motion-trail ghost */}
              {lp > 0.06 && (
                <span
                  style={{
                    position: "absolute",
                    left: -lp * 48,
                    top: 0,
                    fontFamily: V9_FONTS.stackDisplay,
                    fontSize: 252,
                    lineHeight: 0.92,
                    color: C.orange,
                    opacity: 0.24 * (1 - lp * 0.5),
                    transform: `translate3d(${driftX.toFixed(1)}px, ${driftY.toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg)`,
                  }}
                >
                  {ch}
                </span>
              )}
              <span
                style={{
                  display: "inline-block",
                  fontFamily: V9_FONTS.stackDisplay,
                  fontSize: 252,
                  lineHeight: 0.92,
                  color: isOrange ? C.orange : C.fg,
                  transform: `translate3d(${driftX.toFixed(1)}px, ${driftY.toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg)`,
                  textShadow: isOrange ? `0 0 38px rgba(255,90,31,0.45)` : "0 12px 36px rgba(0,0,0,0.65)",
                }}
              >
                {ch}
              </span>
            </div>
          );
        })}
      </div>

      {/* Giant Foreground Headline: THROUGH (slides left off-frame) */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 562,
          display: "flex",
          justifyContent: "center",
          gap: 10,
          transform: `scale(${(0.94 + enter * 0.06).toFixed(4)})`,
        }}
      >
        {line2.map((ch, idx) => {
          const lp = easeOutQuart(clamp01(slide * 1.15 - idx * 0.025));
          const driftX = -lp * (220 + (line2.length - 1 - idx) * 88);
          const driftY = Math.cos(idx * 1.0) * lp * 24;
          const rot = -lp * (idx % 2 === 0 ? 4.2 : -4.6);
          const isOrange = idx === 3 || idx === 6;
          return (
            <div key={`l2-${idx}`} style={{ position: "relative" }}>
              {lp > 0.06 && (
                <span
                  style={{
                    position: "absolute",
                    left: lp * 48,
                    top: 0,
                    fontFamily: V9_FONTS.stackDisplay,
                    fontSize: 252,
                    lineHeight: 0.92,
                    color: C.orange,
                    opacity: 0.24 * (1 - lp * 0.5),
                    transform: `translate3d(${driftX.toFixed(1)}px, ${driftY.toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg)`,
                  }}
                >
                  {ch}
                </span>
              )}
              <span
                style={{
                  display: "inline-block",
                  fontFamily: V9_FONTS.stackDisplay,
                  fontSize: 252,
                  lineHeight: 0.92,
                  color: isOrange ? C.orange : C.fg,
                  transform: `translate3d(${driftX.toFixed(1)}px, ${driftY.toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg)`,
                  textShadow: isOrange ? `0 0 38px rgba(255,90,31,0.45)` : "0 12px 36px rgba(0,0,0,0.65)",
                }}
              >
                {ch}
              </span>
            </div>
          );
        })}
      </div>

      {/* Technical breach callouts */}
      <div
        style={{
          position: "absolute",
          left: 88,
          bottom: 102,
          fontFamily: V9_FONTS.stackMono,
          fontSize: 13.5,
          letterSpacing: "0.16em",
          color: C.orange,
          fontWeight: 700,
        }}
      >
        GUARDRAIL_STATUS: SHEARED &nbsp;//&nbsp; <span style={{ color: C.muted }}>V_ESC = {(112 + slide * 428).toFixed(0)} px/s</span>
      </div>
      <div
        style={{
          position: "absolute",
          right: 88,
          bottom: 102,
          fontFamily: V9_FONTS.stackMono,
          fontSize: 13.5,
          letterSpacing: "0.16em",
          color: C.muted,
        }}
      >
        CAPABILITY CURVE &gt;&gt; OVERSIGHT
      </div>
    </AbsoluteFill>
  );
};

/* -------------------------------------------------------------------------- */
/* Scene 06 — "P(DOOM) 3.14" Counter over Glowing Number Line                 */
/* -------------------------------------------------------------------------- */
const NUMBER_TICKS = [
  { pos: 0.0, label: "0.00", sub: "ZERO" },
  { pos: 0.16, label: "0.01", sub: "OPTIMIST" },
  { pos: 0.34, label: "0.10", sub: "MEDIAN" },
  { pos: 0.52, label: "0.50", sub: "COIN FLIP" },
  { pos: 0.68, label: "1.00", sub: "CERTAINTY" },
  { pos: 0.84, label: "3.14", sub: "π OVERFLOW" },
  { pos: 1.0, label: "10.0", sub: "ERROR" },
];

const CounterLineScene: React.FC<{
  sceneFrame: number;
  sceneTotal: number;
  fps: number;
  width: number;
  height: number;
}> = ({ sceneFrame, sceneTotal, fps, width }) => {
  const p = clamp01(sceneFrame / Math.max(1, sceneTotal - 1));
  const tSec = sceneFrame / Math.max(1, fps);
  const pulse = beatPulse(tSec);

  // Smooth roll up from 0.00 -> 3.14 landing sharply near 62% of scene
  const valP = easeOutExpo(
    interpolate(sceneFrame, [8, Math.round(sceneTotal * 0.62)], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }),
  );
  const value = Math.min(3.14, valP * 3.14);
  const overOne = value > 1.0;

  // Map displayed value onto number line coordinates cleanly (matching 0.84 at 3.14)
  let lineU = 0;
  if (value <= 0.01) lineU = (value / 0.01) * 0.16;
  else if (value <= 0.10) lineU = 0.16 + ((value - 0.01) / 0.09) * 0.18;
  else if (value <= 0.50) lineU = 0.34 + ((value - 0.10) / 0.40) * 0.18;
  else if (value <= 1.00) lineU = 0.52 + ((value - 0.50) / 0.50) * 0.16;
  else lineU = 0.68 + ((value - 1.00) / 2.14) * 0.16;

  const lx1 = 152;
  const lx2 = width - 152;
  const lw = lx2 - lx1;
  const ly = 708;
  const markerX = lx1 + lineU * lw;

  const epilogue = "// uncertainty is not safety.";
  const epiCount = Math.floor(
    interpolate(sceneFrame, [Math.round(sceneTotal * 0.66), sceneTotal - 16], [0, epilogue.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }),
  );

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, overflow: "hidden" }}>
      {/* Soft radial backlight behind P(DOOM) counter */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: 390,
          width: 1120,
          height: 520,
          transform: "translate(-50%, -50%)",
          background: `radial-gradient(ellipse at center, rgba(255,90,31,${0.18 + pulse * 0.08}) 0%, rgba(11,11,11,0) 68%)`,
          pointerEvents: "none",
        }}
      />

      {/* Kicker */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 196,
          textAlign: "center",
          fontFamily: V9_FONTS.stackMono,
          fontSize: 15,
          letterSpacing: "0.26em",
          color: C.muted,
        }}
      >
        SUBJECTIVE EXTINCTION ESTIMATE &nbsp;//&nbsp; <span style={{ color: C.orange }}>NON-NORMALIZED</span>
      </div>

      {/* Giant Counter: P(DOOM)  3.14 */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 266,
          display: "flex",
          justifyContent: "center",
          alignItems: "baseline",
          gap: 54,
        }}
      >
        <span
          style={{
            fontFamily: V9_FONTS.stackDisplay,
            fontSize: 212,
            letterSpacing: "0.025em",
            color: C.fg,
            lineHeight: 0.96,
          }}
        >
          P(DOOM)
        </span>
        <span
          style={{
            fontFamily: V9_FONTS.stackDisplay,
            fontSize: 236,
            letterSpacing: "0.02em",
            color: C.orange,
            lineHeight: 0.94,
            fontVariantNumeric: "tabular-nums",
            minWidth: 420,
            textShadow: `0 0 ${28 + pulse * 22}px rgba(255,90,31,0.52)`,
          }}
        >
          {value.toFixed(2)}
        </span>
      </div>

      {/* Overflow alert badge */}
      {overOne && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: 532,
            transform: "translateX(-50%)",
            padding: "8px 20px",
            border: `1.5px solid ${C.orange}`,
            backgroundColor: "rgba(255,90,31,0.12)",
            fontFamily: V9_FONTS.stackMono,
            fontSize: 13.5,
            fontWeight: 700,
            letterSpacing: "0.20em",
            color: C.orangeHot,
          }}
        >
          ⚠ DOMAIN VIOLATION: P &gt; 1.00 &nbsp;·&nbsp; π DETECTED
        </div>
      )}

      {/* Glowing Number Line */}
      <svg
        width={width}
        height={1080}
        viewBox={`0 0 ${width} 1080`}
        style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      >
        <defs>
          <filter id="pdLineGlow" x="-10%" y="-200%" width="120%" height="500%">
            <feGaussianBlur stdDeviation="5" result="b1" />
            <feGaussianBlur stdDeviation="15" result="b2" />
            <feMerge>
              <feMergeNode in="b2" />
              <feMergeNode in="b1" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Base muted axis */}
        <line x1={lx1} y1={ly} x2={lx2} y2={ly} stroke={C.muted} strokeOpacity={0.5} strokeWidth={2} />

        {/* Minor ruler subdivisions */}
        {Array.from({ length: 61 }).map((_, i) => {
          const x = lx1 + (i / 60) * lw;
          const isMed = i % 5 === 0;
          return (
            <line
              key={`mn-${i}`}
              x1={x}
              y1={ly - (isMed ? 9 : 4)}
              x2={x}
              y2={ly + (isMed ? 9 : 4)}
              stroke={C.muted}
              strokeOpacity={isMed ? 0.55 : 0.25}
              strokeWidth={1}
            />
          );
        })}

        {/* Active glowing orange bar */}
        <line x1={lx1} y1={ly} x2={markerX} y2={ly} stroke={C.orange} strokeOpacity={0.28} strokeWidth={18} />
        <line x1={lx1} y1={ly} x2={markerX} y2={ly} stroke={C.orange} strokeWidth={4.5} filter="url(#pdLineGlow)" />
        <line x1={lx1} y1={ly} x2={markerX} y2={ly} stroke={C.orangeCore} strokeWidth={1.6} />

        {/* Major tick markers + labels */}
        {NUMBER_TICKS.map((tk) => {
          const tx = lx1 + tk.pos * lw;
          const lit = lineU + 0.005 >= tk.pos;
          const isPi = tk.label === "3.14";
          return (
            <g key={tk.label}>
              <line
                x1={tx}
                y1={ly - (isPi ? 26 : 18)}
                x2={tx}
                y2={ly + (isPi ? 26 : 18)}
                stroke={lit ? C.orange : C.muted}
                strokeWidth={isPi ? 2.5 : 1.8}
              />
              <text
                x={tx}
                y={ly + 52}
                textAnchor="middle"
                fontFamily={V9_FONTS.stackMono}
                fontSize={isPi ? 22 : 17}
                fontWeight={700}
                fill={isPi && lit ? C.orange : lit ? C.fg : C.muted}
              >
                {tk.label}
              </text>
              <text
                x={tx}
                y={ly + 76}
                textAnchor="middle"
                fontFamily={V9_FONTS.stackMono}
                fontSize={11.5}
                letterSpacing="0.14em"
                fill={isPi && lit ? C.orangeHot : C.muted}
              >
                {tk.sub}
              </text>
            </g>
          );
        })}

        {/* Vertical needle marker */}
        <line x1={markerX} y1={ly - 54} x2={markerX} y2={ly + 8} stroke={C.orangeCore} strokeWidth={2} />
        <polygon
          points={`${markerX},${ly - 22} ${markerX - 11},${ly - 42} ${markerX + 11},${ly - 42}`}
          fill={C.orange}
        />
        <circle cx={markerX} cy={ly} r={16 + pulse * 6} fill={C.orange} fillOpacity={0.28} />
        <circle cx={markerX} cy={ly} r={6} fill={C.orangeCore} />
      </svg>

      {/* Typewriter Epilogue */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 124,
          textAlign: "center",
          fontFamily: V9_FONTS.stackMono,
          fontSize: 22,
          letterSpacing: "0.06em",
          color: C.fg,
          opacity: epiCount > 0 ? 0.92 : 0,
        }}
      >
        {epilogue.slice(0, epiCount)}
        <span style={{ color: C.orange }}>{p > 0.66 && Math.floor(tSec * 2.5) % 2 === 0 ? "_" : ""}</span>
      </div>
    </AbsoluteFill>
  );
};

/* -------------------------------------------------------------------------- */
/* Root Dispatcher with subtle micro-glitch hard-cut hit + TPDF film grain    */
/* -------------------------------------------------------------------------- */
export const PDoomTypographyReel: React.FC<SceneModuleProps> = ({ beat, globalFrame }) => {
  const { fps, width, height } = useVideoConfig();
  const preset = (beat.visualData?.gsapPreset || "pdoom_loss_funnel") as PDoomPresetId;
  const sceneStart = beat.visualData?.pdoomStartFrame ?? 0;
  const sceneTotal = beat.visualData?.pdoomSceneTotalFrames ?? Math.max(30, Math.round(beat.durationSec * fps));
  const sceneFrame = Math.max(0, globalFrame - sceneStart);

  // Brief 2-frame surgical glitch slice strictly on scene entry (hard cut impact!)
  const isEntryGlitch = sceneFrame < 2;
  const glitchOffsetX = isEntryGlitch ? (sceneFrame === 0 ? -9 : 6) : 0;

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, overflow: "hidden" }}>
      <AbsoluteFill style={{ transform: glitchOffsetX !== 0 ? `translate3d(${glitchOffsetX}px, 0, 0)` : undefined }}>
        {preset === "pdoom_loss_funnel" && (
          <LossFunnelScene sceneFrame={sceneFrame} sceneTotal={sceneTotal} fps={fps} width={width} height={height} />
        )}
        {preset === "pdoom_oscilloscope" && (
          <OscilloscopeScene sceneFrame={sceneFrame} sceneTotal={sceneTotal} fps={fps} width={width} height={height} />
        )}
        {preset === "pdoom_omega_point" && (
          <OmegaPointScene sceneFrame={sceneFrame} sceneTotal={sceneTotal} fps={fps} width={width} height={height} />
        )}
        {preset === "pdoom_terminal_gato" && (
          <TerminalGatoScene sceneFrame={sceneFrame} sceneTotal={sceneTotal} fps={fps} width={width} height={height} />
        )}
        {preset === "pdoom_breaking_through" && (
          <BreakingThroughScene sceneFrame={sceneFrame} sceneTotal={sceneTotal} fps={fps} width={width} height={height} />
        )}
        {preset === "pdoom_counter_line" && (
          <CounterLineScene sceneFrame={sceneFrame} sceneTotal={sceneTotal} fps={fps} width={width} height={height} />
        )}
      </AbsoluteFill>

      {/* Brief signal-orange hard-cut scanline bar on frame 0 only */}
      {isEntryGlitch && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: sceneFrame === 0 ? 310 : 690,
            height: sceneFrame === 0 ? 6 : 3,
            backgroundColor: C.orange,
            opacity: 0.72,
            pointerEvents: "none",
          }}
        />
      )}

      {/* Subtle crisp CRT scanlines (very low opacity, zero haze) */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage:
            "repeating-linear-gradient(to bottom, rgba(255,255,255,0.018) 0px, rgba(255,255,255,0.018) 1px, transparent 1px, transparent 4px)",
          pointerEvents: "none",
        }}
      />

      {/* Persistent corner crop marks & technical readouts */}
      <TechnicalHud
        preset={preset}
        globalFrame={globalFrame}
        sceneFrame={sceneFrame}
        sceneTotal={sceneTotal}
        fps={fps}
        width={width}
        height={height}
      />
    </AbsoluteFill>
  );
};
