import React, { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { V9_FONTS } from "../core/fonts";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * High-density 60fps mixed-media kinetic music-video engine synced to the
 * 130 BPM P(doom) chorus sequence (t = 6.0s..36.0s -> 0.0s..30.0s local).
 * Pure deterministic code: Canvas2D 3D projection + multi-layer RGB chromatic
 * aberration + optical bloom + dark<->cream flashbang polarity flips.
 */

const C = {
  bg: "#070708",
  cream: "#F5EFE6",
  creamFlash: "#FFF4E3",
  fg: "#EDEAE4",
  orange: "#FF5A1F",
  orangeHot: "#FF9B5C",
  orangeCore: "#FFF3E8",
  cyan: "#3CF0FF",
  lime: "#B6FF4B",
  red: "#FF2A2A",
  muted: "#6E6E6E",
  dim: "#252527",
} as const;

const BPM = 130.43;
const BEAT_SEC = 60 / BPM; // ~0.460s

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * clamp01(t);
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

function beatPulse(t: number): number {
  const ph = ((t / BEAT_SEC) % 1 + 1) % 1;
  return Math.exp(-ph * 8.2);
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function pad2(n: number): string {
  return String(Math.floor(Math.max(0, n))).padStart(2, "0");
}

function proj3(
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number,
  roll: number,
  dist: number,
  focal: number,
  cx: number,
  cy: number,
): [number, number, number] {
  const cyaw = Math.cos(yaw);
  const syaw = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const x1 = x * cyaw - z * syaw;
  const z1 = x * syaw + z * cyaw;
  const y2 = y * cp - z1 * sp;
  const z2 = y * sp + z1 * cp + dist;
  const x3 = x1 * cr - y2 * sr;
  const y3 = x1 * sr + y2 * cr;
  const inv = focal / Math.max(0.25, z2);
  return [cx + x3 * inv, cy - y3 * inv, z2];
}

/* -------------------------------------------------------------------------- */
/* Procedural Canvas2D Scene Renderers (3D projected, dense, crisp, glowing)  */
/* -------------------------------------------------------------------------- */

function drawPerspectiveGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  accentAlpha = 0.08,
  roll = 0,
): void {
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(roll);
  ctx.translate(-w / 2, -h / 2);
  const step = 64;
  const ox = ((t * 18) % step + step) % step;
  ctx.strokeStyle = `rgba(110,110,110,${accentAlpha})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = -step + ox; x < w + step; x += step) {
    ctx.moveTo(x, -40);
    ctx.lineTo(x, h + 40);
  }
  for (let y = -step; y < h + step; y += step) {
    ctx.moveTo(-40, y);
    ctx.lineTo(w + 40, y);
  }
  ctx.stroke();
  ctx.restore();
}

/** Shot 1 (0.0–3.0s): Wireframe 3D Unicorn + Neural Sparks + Telemetry */
function drawUnicornWireframe(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, pulse: number): void {
  const roll = Math.sin(t * 1.1) * 0.03;
  drawPerspectiveGrid(ctx, w, h, t, 0.11, roll);
  // Sweeping orange radar floor
  const cx = w * 0.34;
  const cy = h * 0.56;
  const yaw = -0.35 + Math.sin(t * 0.9) * 0.38;
  const pitch = 0.16;
  const f = 820;

  // Unicorn 3D anatomical spline skeleton (body, chest, neck, head, horn, legs, tail)
  const strokes: Array<Array<[number, number, number]>> = [
    // Torso spine & belly
    [[-1.6, 0.3, 0], [-0.9, 0.55, 0], [0.1, 0.45, 0], [0.85, 0.65, 0]],
    [[-1.55, -0.35, 0], [-0.75, -0.5, 0], [0.25, -0.45, 0], [0.95, -0.25, 0]],
    // Neck + head + snout
    [[0.85, 0.65, 0], [1.25, 1.35, 0], [1.65, 1.85, 0], [2.15, 1.65, 0], [2.35, 1.32, 0]],
    [[0.95, -0.25, 0], [1.35, 0.5, 0], [1.75, 1.18, 0], [2.25, 1.2, 0], [2.35, 1.32, 0]],
    // Spiral horn
    [[1.82, 1.82, 0], [2.18, 2.52, 0], [2.52, 3.16, 0]],
    // Legs
    [[-1.25, -0.3, 0.35], [-1.35, -1.15, 0.35], [-1.2, -1.95, 0.35]],
    [[-1.15, -0.3, -0.35], [-1.05, -1.1, -0.35], [-1.42, -1.95, -0.35]],
    [[0.65, -0.3, 0.35], [0.82, -1.1, 0.35], [0.65, -1.95, 0.35]],
    [[0.72, -0.3, -0.35], [0.5, -1.05, -0.35], [0.98, -1.95, -0.35]],
    // Mane + tail flow
    [[1.65, 1.85, 0], [1.1, 1.75, 0.15], [0.65, 1.25, -0.15], [0.35, 0.9, 0.1]],
    [[-1.6, 0.3, 0], [-2.15, 0.12, 0.1], [-2.55, -0.55, -0.1], [-2.45, -1.25, 0.1]],
  ];

  // Add volumetric depth ribs along torso
  ctx.lineWidth = 1.4;
  for (let i = -3; i <= 3; i++) {
    const bx = -0.35 + i * 0.32;
    ctx.strokeStyle = `rgba(255,90,31,${0.18 + pulse * 0.12})`;
    ctx.beginPath();
    for (let j = 0; j <= 20; j++) {
      const a = (j / 20) * Math.PI * 2;
      const [sx, sy] = proj3(bx, 0.08 + Math.sin(a) * 0.52, Math.cos(a) * 0.42, yaw, pitch, roll, 6.2, f, cx, cy);
      if (j === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
  }

  // Main wireframe contour skeleton (offset for subtle 3D width + chromatic ghost)
  for (const [zOff, col, lw] of [
    [-0.36, "rgba(110,110,110,0.48)", 1.3],
    [0.36, "rgba(237,234,228,0.88)", 1.9],
    [0.0, `rgba(255,90,31,${0.62 + pulse * 0.35})`, 2.2],
  ] as const) {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    for (const seg of strokes) {
      ctx.beginPath();
      seg.forEach(([x, y, z], idx) => {
        const [sx, sy] = proj3(x, y, z + zOff, yaw, pitch, roll, 6.2, f, cx, cy);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
    }
  }

  // Horn tip optical spark burst
  const [hx, hy] = proj3(2.52, 3.16, 0, yaw, pitch, roll, 6.2, f, cx, cy);
  const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, 90 + pulse * 55);
  g.addColorStop(0, "rgba(255,243,232,0.95)");
  g.addColorStop(0.2, "rgba(255,90,31,0.75)");
  g.addColorStop(1, "rgba(255,90,31,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(hx, hy, 90 + pulse * 55, 0, Math.PI * 2);
  ctx.fill();

  // Orbiting neural dust particles
  for (let i = 0; i < 64; i++) {
    const a = hash(i) * Math.PI * 2 + t * (0.4 + hash(i + 9) * 0.6);
    const rad = 1.6 + hash(i + 21) * 3.8;
    const py = (hash(i + 37) - 0.5) * 4.0;
    const [sx, sy] = proj3(Math.cos(a) * rad, py, Math.sin(a) * rad, yaw, pitch, roll, 6.5, f, cx, cy);
    ctx.fillStyle = i % 4 === 0 ? C.orange : "rgba(237,234,228,0.45)";
    ctx.fillRect(sx - 1.5, sy - 1.5, 3, 3);
  }
}

/** Shot 2 (3.0–10.2s): Loss Curve Drop -> Ultra-Dense 3D Contour Funnel + Jagged SGD Descent */
function drawLossFunnelDense(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  localT: number,
  pulse: number,
  invertBoss: boolean,
): void {
  // 0.0–1.5s: sharp 2D loss curve drop morphing straight into 3D funnel
  const dropPhase = clamp01(localT / 1.55);
  const morph3D = easeInOutCubic(clamp01((localT - 0.85) / 1.15));

  if (dropPhase < 1.0 && morph3D < 0.7) {
    ctx.save();
    ctx.globalAlpha = 1 - morph3D * 0.85;
    drawPerspectiveGrid(ctx, w, h, localT, 0.08, 0);
    // Plot axes
    const ox = w * 0.14;
    const oy = h * 0.76;
    const pw = w * 0.72;
    const ph = h * 0.54;
    ctx.strokeStyle = "rgba(110,110,110,0.6)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(ox, oy - ph);
    ctx.lineTo(ox, oy);
    ctx.lineTo(ox + pw, oy);
    ctx.stroke();

    // Jagged sudden loss drop line
    ctx.strokeStyle = C.orange;
    ctx.lineWidth = 4.2;
    ctx.shadowColor = C.orange;
    ctx.shadowBlur = 18;
    ctx.beginPath();
    const steps = 110;
    const act = Math.max(2, Math.floor(steps * easeOutCubic(dropPhase)));
    let lx = ox;
    let ly = oy - ph;
    for (let i = 0; i <= act; i++) {
      const u = i / steps;
      const x = ox + u * pw * 0.92;
      const cliff = u < 0.45 ? 0.12 : u < 0.62 ? 0.12 + ((u - 0.45) / 0.17) * 0.80 : 0.92;
      const jitter = Math.sin(u * 62) * 0.015 + Math.cos(u * 29) * 0.01;
      const y = oy - ph * (1 - clamp01(cliff + jitter));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      lx = x;
      ly = y;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = C.orangeCore;
    ctx.beginPath();
    ctx.arc(lx, ly, 8 + pulse * 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (morph3D <= 0.02) return;

  ctx.save();
  ctx.globalAlpha = morph3D;
  const cx = w * 0.50;
  const cy = h * (invertBoss ? 0.48 : 0.43);
  const flipRoll = invertBoss ? lerp(0, Math.PI, easeOutExpo(clamp01((localT - 5.2) / 0.42))) : Math.sin(localT * 0.6) * 0.05;
  const yaw = -0.35 + localT * 0.22;
  const pitch = 0.62 + Math.sin(localT * 0.45) * 0.08;
  const dist = lerp(7.2, 4.6, easeOutCubic(clamp01(localT / 6.5)));
  const focal = 1040;

  const syf = (x: number, z: number): number => {
    const r2 = x * x + z * z;
    const r = Math.sqrt(r2);
    const th = Math.atan2(z, x);
    return -3.2 * Math.exp(-r2 / 1.45) + 0.22 * Math.sin(4 * th) * Math.min(1, r * 0.5) * Math.exp(-r2 / 9) + 0.045 * r2;
  };

  // Ambient deep orange pit core
  const [px0, py0] = proj3(0, syf(0, 0), 0, yaw, pitch, flipRoll, dist, focal, cx, cy);
  const pitGlow = ctx.createRadialGradient(px0, py0, 0, px0, py0, 340);
  pitGlow.addColorStop(0, `rgba(255,90,31,${0.32 + pulse * 0.16})`);
  pitGlow.addColorStop(0.45, "rgba(255,90,31,0.08)");
  pitGlow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = pitGlow;
  ctx.beginPath();
  ctx.arc(px0, py0, 340, 0, Math.PI * 2);
  ctx.fill();

  // Ultra-dense 38 radial meridians + 44 contour rings (matching ref_14.jpg visual richness!)
  ctx.lineWidth = 0.85;
  for (let m = 0; m < 38; m++) {
    const th = (m / 38) * Math.PI * 2;
    ctx.strokeStyle = m % 4 === 0 ? "rgba(237,234,228,0.22)" : "rgba(110,110,110,0.14)";
    ctx.beginPath();
    for (let s = 0; s <= 32; s++) {
      const r = 0.10 + (s / 32) * 5.2;
      const [sx, sy] = proj3(r * Math.cos(th), syf(r * Math.cos(th), r * Math.sin(th)), r * Math.sin(th), yaw, pitch, flipRoll, dist, focal, cx, cy);
      if (s === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
  }

  for (let i = 1; i <= 44; i++) {
    const rn = i / 44;
    const r = 0.12 + Math.pow(rn, 1.25) * 5.2;
    const major = i % 6 === 0 || i === 1;
    ctx.strokeStyle = rn < 0.12 ? `rgba(255,90,31,${0.65 + pulse * 0.25})` : major ? "rgba(237,234,228,0.52)" : "rgba(110,110,110,0.25)";
    ctx.lineWidth = major ? 1.45 : 0.8;
    ctx.beginPath();
    for (let j = 0; j <= 84; j++) {
      const th = (j / 84) * Math.PI * 2;
      const x = r * Math.cos(th);
      const z = r * Math.sin(th);
      const [sx, sy] = proj3(x, syf(x, z), z, yaw, pitch, flipRoll, dist, focal, cx, cy);
      if (j === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();

    // Scientific contour labels (1e-6, 1e-7, 1e-8, 3e-9) just like ref_14.jpg!
    if (i === 12 || i === 22 || i === 32 || i === 40) {
      const lbl = i === 12 ? "1e-9" : i === 22 ? "3e-9" : i === 32 ? "1e-8" : "1e-6";
      const th = 0.8 + i * 0.4;
      const [lx, ly] = proj3(r * Math.cos(th), syf(r * Math.cos(th), r * Math.sin(th)), r * Math.sin(th), yaw, pitch, flipRoll, dist, focal, cx, cy);
      ctx.font = `600 13px ${V9_FONTS.mono}`;
      ctx.fillStyle = "rgba(237,234,228,0.72)";
      ctx.fillText(lbl, lx + 4, ly + 4);
    }
  }

  // Jagged glowing orange SGD trajectory spiraling down the funnel
  const trajP = easeOutCubic(clamp01((localT - 0.9) / 4.2));
  const pts = 160;
  const actPts = Math.max(2, Math.floor(pts * trajP));
  let hx = px0;
  let hy = py0;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const [lw, col, blur] of [
    [13, "rgba(255,90,31,0.22)", 0],
    [3.6, C.orange, 16],
    [1.3, C.orangeCore, 0],
  ] as const) {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.shadowColor = C.orange;
    ctx.shadowBlur = blur;
    ctx.beginPath();
    for (let k = 0; k <= actPts; k++) {
      const u = k / pts;
      const r = 4.6 * Math.pow(1 - u * 0.95, 1.32);
      const zig = Math.sin(u * 48) * 0.14 * (1 - u);
      const th = 2.4 + u * 5.2 + zig;
      const x = r * Math.cos(th);
      const z = r * Math.sin(th);
      const [sx, sy] = proj3(x, syf(x, z) + 0.05, z, yaw, pitch, flipRoll, dist, focal, cx, cy);
      if (k === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
      if (k === actPts) {
        hx = sx;
        hy = sy;
      }
    }
    ctx.stroke();
  }
  ctx.shadowBlur = 0;

  // Bright spark lead point + sharp minimum callout
  const spark = ctx.createRadialGradient(hx, hy, 0, hx, hy, 26 + pulse * 14);
  spark.addColorStop(0, "rgba(255,248,238,1)");
  spark.addColorStop(0.35, "rgba(255,90,31,0.85)");
  spark.addColorStop(1, "rgba(255,90,31,0)");
  ctx.fillStyle = spark;
  ctx.beginPath();
  ctx.arc(hx, hy, 26 + pulse * 14, 0, Math.PI * 2);
  ctx.fill();

  if (localT > 2.4) {
    ctx.font = `600 16px ${V9_FONTS.mono}`;
    ctx.fillStyle = "rgba(237,234,228,0.68)";
    ctx.fillText("sharp minimum", px0 + 48, py0 - 22);
    ctx.fillStyle = "rgba(110,110,110,0.8)";
    ctx.fillText("(generalizes poorly)", px0 + 48, py0 - 2);
    ctx.fillStyle = C.orange;
    ctx.fillText(`P(doom) ${(0.04 + clamp01((localT - 2.4) / 4.0) * 0.20).toFixed(2)}`, cx - 120, h * 0.77);
  }
  ctx.restore();
}

/** Shot 3 (10.2–16.8s): Hypnotic 3D Octagonal Orange Tunnel zooming into Terminal */
function drawOctagonalTunnel(ctx: CanvasRenderingContext2D, w: number, h: number, localT: number, pulse: number): void {
  const cx = w * 0.5;
  const cy = h * 0.5;
  const rot = Math.sin(localT * 0.9) * 0.08 + localT * 0.04;
  const sides = 10;
  const ringCount = 26;

  // Radial depth ribs
  for (let s = 0; s < sides; s++) {
    const a = (s / sides) * Math.PI * 2 + rot;
    ctx.strokeStyle = s % 2 === 0 ? "rgba(255,90,31,0.34)" : "rgba(110,110,110,0.22)";
    ctx.lineWidth = s % 2 === 0 ? 1.5 : 1.0;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 60, cy + Math.sin(a) * 40);
    ctx.lineTo(cx + Math.cos(a) * w * 0.85, cy + Math.sin(a) * h * 0.85);
    ctx.stroke();
  }

  // Rushing concentric polygon rings
  for (let i = 0; i < ringCount; i++) {
    const phase = ((i / ringCount + localT * 0.42) % 1 + 1) % 1;
    const scale = Math.pow(phase, 2.2) * 1.45;
    const rx = w * 0.72 * scale;
    const ry = h * 0.72 * scale;
    const alpha = Math.sin(phase * Math.PI) * (i % 3 === 0 ? 0.68 : 0.34);
    ctx.strokeStyle = i % 3 === 0 ? `rgba(255,90,31,${alpha + pulse * 0.14})` : `rgba(140,140,145,${alpha})`;
    ctx.lineWidth = i % 3 === 0 ? 2.0 : 1.0;
    ctx.beginPath();
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2 + rot;
      const x = cx + Math.cos(a) * rx;
      const y = cy + Math.sin(a) * ry;
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Warm orange radial core glow behind terminal prompt
  const cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 460 + pulse * 80);
  cg.addColorStop(0, "rgba(255,90,31,0.34)");
  cg.addColorStop(0.5, "rgba(255,90,31,0.08)");
  cg.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = cg;
  ctx.fillRect(0, 0, w, h);
}

/** Shot 5 (18.0–20.5s): FOOM Explosion — Orbital 3D Rings + Neural Particle Burst */
function drawFoomExplosion(ctx: CanvasRenderingContext2D, w: number, h: number, localT: number, pulse: number): void {
  const cx = w * 0.5;
  const cy = h * 0.5;
  const exp = easeOutExpo(clamp01(localT / 1.1));

  // Branching spark shockwaves (like sheet row 5 col 1-2!)
  ctx.save();
  for (let i = 0; i < 110; i++) {
    const a = hash(i * 3.1) * Math.PI * 2;
    const spd = 0.25 + hash(i * 7.7) * 0.95;
    const r0 = exp * spd * 640 * (0.2 + hash(i + 5) * 0.4);
    const r1 = exp * spd * 780;
    const x0 = cx + Math.cos(a) * r0;
    const y0 = cy + Math.sin(a) * r0;
    const x1 = cx + Math.cos(a) * r1;
    const y1 = cy + Math.sin(a) * r1;
    ctx.strokeStyle = i % 3 === 0 ? `rgba(255,90,31,${0.85 - exp * 0.3})` : `rgba(237,234,228,${0.48 - exp * 0.2})`;
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.1;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  // Triple intersecting 3D orbital rings around FOOM!
  for (let k = 0; k < 3; k++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((k - 1) * 0.48 + localT * (k % 2 === 0 ? 0.35 : -0.28));
    ctx.strokeStyle = k === 1 ? C.orange : "rgba(237,234,228,0.55)";
    ctx.lineWidth = k === 1 ? 3.5 : 1.8;
    ctx.shadowColor = C.orange;
    ctx.shadowBlur = k === 1 ? 26 : 8;
    ctx.beginPath();
    ctx.ellipse(0, 0, (430 + k * 95) * (0.72 + exp * 0.32), (165 + k * 42) * (0.72 + exp * 0.32), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.shadowBlur = 0;

  // Center blinding shockwave bloom
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 290 + pulse * 140);
  g.addColorStop(0, `rgba(255,235,205,${0.55 - exp * 0.25})`);
  g.addColorStop(0.35, "rgba(255,90,31,0.28)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, 290 + pulse * 140, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Shot 6 (20.5–23.5s): 3D Perspective Library Corridor ("Chinese Room") + Shrooms Glow */
function drawChineseRoom(ctx: CanvasRenderingContext2D, w: number, h: number, localT: number, pulse: number): void {
  const isShrooms = localT > 1.75;
  const cx = w * 0.5;
  const cy = h * 0.48;
  const roll = isShrooms ? -0.18 + Math.sin(localT * 6.5) * 0.05 : -0.06 + Math.sin(localT * 1.6) * 0.03;
  const zoomZ = (localT * 2.1) % 2.5;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(roll);
  ctx.translate(-cx, -cy);

  const yaw = Math.sin(localT * 0.8) * 0.09;
  const focal = 720;
  const wallCol = isShrooms ? "rgba(182,255,75,0.42)" : "rgba(237,234,228,0.34)";

  // 3D stacked bookshelves left & right receding deep into z
  for (let side of [-1, 1]) {
    for (let bay = 0; bay < 11; bay++) {
      const z0 = 1.6 + bay * 1.35 - zoomZ * 0.6;
      const z1 = z0 + 1.15;
      if (z0 < 0.35) continue;
      const xW = side * 2.45;
      // Vertical shelf uprights
      ctx.strokeStyle = wallCol;
      ctx.lineWidth = bay < 3 ? 1.8 : 1.1;
      for (const zc of [z0, z1]) {
        const [xA, yA] = proj3(xW, -2.1, zc, yaw, 0, 0, 0, focal, cx, cy);
        const [xB, yB] = proj3(xW, 2.2, zc, yaw, 0, 0, 0, focal, cx, cy);
        ctx.beginPath();
        ctx.moveTo(xA, yA);
        ctx.lineTo(xB, yB);
        ctx.stroke();
      }
      // Horizontal shelf planks + book spines
      for (let shelf = 0; shelf < 6; shelf++) {
        const yS = -1.7 + shelf * 0.72;
        const [x0, y0] = proj3(xW, yS, z0, yaw, 0, 0, 0, focal, cx, cy);
        const [x1, y1] = proj3(xW, yS, z1, yaw, 0, 0, 0, focal, cx, cy);
        ctx.strokeStyle = wallCol;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
        // Book vertical ticks
        for (let b = 1; b < 8; b++) {
          const zb = lerp(z0, z1, b / 8);
          const bh = 0.25 + hash(bay * 13 + shelf * 7 + b) * 0.34;
          const [bx0, by0] = proj3(xW, yS, zb, yaw, 0, 0, 0, focal, cx, cy);
          const [bx1, by1] = proj3(xW, yS + bh, zb, yaw, 0, 0, 0, focal, cx, cy);
          ctx.strokeStyle = isShrooms && (b + bay) % 4 === 0 ? "rgba(255,90,31,0.55)" : "rgba(130,130,135,0.34)";
          ctx.beginPath();
          ctx.moveTo(bx0, by0);
          ctx.lineTo(bx1, by1);
          ctx.stroke();
        }
      }
    }
  }

  // Ceiling + floor corridor perspective grid
  for (let i = 0; i < 12; i++) {
    const zc = 1.6 + i * 1.25 - zoomZ * 0.6;
    if (zc < 0.35) continue;
    for (const yf of [-2.1, 2.2]) {
      const [xl, yl] = proj3(-2.45, yf, zc, yaw, 0, 0, 0, focal, cx, cy);
      const [xr, yr] = proj3(2.45, yf, zc, yaw, 0, 0, 0, focal, cx, cy);
      ctx.strokeStyle = isShrooms ? "rgba(182,255,75,0.22)" : "rgba(255,90,31,0.22)";
      ctx.beginPath();
      ctx.moveTo(xl, yl);
      ctx.lineTo(xr, yr);
      ctx.stroke();
    }
  }

  // Acid spore glow particles on "SHROOMS"
  if (isShrooms) {
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 480);
    glow.addColorStop(0, `rgba(182,255,75,${0.26 + pulse * 0.14})`);
    glow.addColorStop(0.6, "rgba(255,90,31,0.08)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 55; i++) {
      const px = hash(i * 11) * w;
      const py = (hash(i * 17) * h + localT * (60 + hash(i) * 90)) % h;
      ctx.fillStyle = i % 2 === 0 ? "rgba(182,255,75,0.55)" : "rgba(255,90,31,0.45)";
      ctx.beginPath();
      ctx.arc(px, py, 2 + hash(i + 3) * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Shot 8–9 (25.0–30.0s): Procedural Multi-Eyed Shoggoth + Detached Smiley Mask + Targeting Reticles */
function drawShoggoth(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  localT: number,
  pulse: number,
  closeUpEyes: boolean,
): void {
  const zoom = closeUpEyes ? lerp(1.05, 1.52, easeOutCubic(clamp01((localT - 2.3) / 2.6))) : lerp(0.95, 1.06, clamp01(localT / 2.3));
  const cx = w * (closeUpEyes ? 0.62 : 0.56);
  const cy = h * 0.50;

  // Faint dark engineering backdrop grid
  drawPerspectiveGrid(ctx, w, h, localT, 0.07, 0);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(zoom, zoom);

  // Writhing tentacles radiating from core
  for (let i = 0; i < 16; i++) {
    const baseA = (i / 16) * Math.PI * 2 + Math.sin(localT * 0.5) * 0.08;
    const len = 250 + hash(i * 5) * 140;
    const wob1 = Math.sin(localT * 2.8 + i * 1.1) * 58;
    const wob2 = Math.cos(localT * 2.2 + i * 0.9) * 74;
    const x1 = Math.cos(baseA) * len * 0.45 + Math.cos(baseA + 1.5) * wob1;
    const y1 = Math.sin(baseA) * len * 0.45 + Math.sin(baseA + 1.5) * wob1;
    const x2 = Math.cos(baseA) * len + Math.cos(baseA - 1.5) * wob2;
    const y2 = Math.sin(baseA) * len + Math.sin(baseA - 1.5) * wob2;

    ctx.strokeStyle = "#3A3B3D";
    ctx.lineWidth = 34 + hash(i) * 18;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(x1, y1, x2, y2);
    ctx.stroke();

    // Rim-lit ribbed highlight along each tentacle
    ctx.strokeStyle = "rgba(195,192,186,0.28)";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(x1 - 8, y1 - 8, x2 - 4, y2 - 4);
    ctx.stroke();
  }

  // Organic bulbous ribbed main body (radial shading for real 3D sculptural volume!)
  for (const [bx, by, br] of [
    [-85, -35, 138],
    [72, -48, 128],
    [0, 38, 152],
    [-40, -108, 92],
  ] as const) {
    const bg = ctx.createRadialGradient(bx - br * 0.3, by - br * 0.3, br * 0.1, bx, by, br);
    bg.addColorStop(0, "#B8B4AC");
    bg.addColorStop(0.45, "#5A5A5C");
    bg.addColorStop(0.85, "#1E1F21");
    bg.addColorStop(1, "#0B0B0C");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(bx, by, br + Math.sin(localT * 3 + bx) * 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5 Burning Shinigami Eyes with darting cat-slit pupils
  const eyes: Array<[number, number, number, string]> = [
    [-68, -42, 34, "EYE_01"],
    [82, -55, 36, "EYE_02"],
    [-8, 34, 42, "EYE_03"],
    [-118, 42, 22, "EYE_04"],
    [104, 48, 24, "EYE_05"],
  ];

  eyes.forEach(([ex, ey, er, lbl], idx) => {
    // Dark socket cavity
    ctx.fillStyle = "#080808";
    ctx.beginPath();
    ctx.arc(ex, ey, er * 1.18, 0, Math.PI * 2);
    ctx.fill();

    // Glowing fiery iris
    const eg = ctx.createRadialGradient(ex, ey, 0, ex, ey, er * (1.2 + pulse * 0.25));
    eg.addColorStop(0, "#FFF4DD");
    eg.addColorStop(0.32, C.orangeHot);
    eg.addColorStop(0.7, C.orange);
    eg.addColorStop(1, "rgba(255,42,20,0)");
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(ex, ey, er * (1.25 + pulse * 0.25), 0, Math.PI * 2);
    ctx.fill();

    // Solid glowing eyeball core
    ctx.fillStyle = "#FFE8C8";
    ctx.beginPath();
    ctx.arc(ex, ey, er * 0.62, 0, Math.PI * 2);
    ctx.fill();

    // Darting vertical slit pupil
    const px = ex + Math.sin(localT * 2.4 + idx * 1.3) * er * 0.14;
    const py = ey + Math.cos(localT * 1.8 + idx) * er * 0.08;
    ctx.fillStyle = "#120603";
    ctx.beginPath();
    ctx.ellipse(px, py, er * 0.11, er * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();

    // Targeting Reticle Lock Boxes on "SHINIGAMI EYES"
    if (closeUpEyes) {
      const box = er * 1.55;
      ctx.strokeStyle = C.orange;
      ctx.lineWidth = 1.6;
      const arm = 12;
      for (const [dx, dy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const) {
        const cx2 = ex + dx * box;
        const cy2 = ey + dy * box;
        ctx.beginPath();
        ctx.moveTo(cx2, cy2);
        ctx.lineTo(cx2 - dx * arm, cy2);
        ctx.moveTo(cx2, cy2);
        ctx.lineTo(cx2, cy2 - dy * arm);
        ctx.stroke();
      }
      ctx.font = `700 10px ${V9_FONTS.mono}`;
      ctx.fillStyle = C.orangeHot;
      ctx.fillText(`${lbl} · ${(0.88 + idx * 0.02).toFixed(2)}`, ex - box, ey - box - 6);
    }
  });

  // Detached white smiley mask floating off the upper-right cheek (exact ref_122 / sheet row 6!)
  if (!closeUpEyes || localT < 3.6) {
    const mx = 235 + (closeUpEyes ? (localT - 2.3) * 90 : 0);
    const my = -155 - Math.sin(localT * 2.2) * 10;
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(0.14 + Math.sin(localT * 1.6) * 0.05);
    ctx.fillStyle = C.cream;
    ctx.shadowColor = "rgba(255,244,227,0.4)";
    ctx.shadowBlur = 22;
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    // Eyes + smile
    ctx.fillStyle = "#161616";
    ctx.beginPath();
    ctx.arc(-24, -14, 7.5, 0, Math.PI * 2);
    ctx.arc(24, -14, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#161616";
    ctx.lineWidth = 7.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, 6, 36, 0.25, Math.PI - 0.25);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/* Reusable Optical Chromatic-Split Headline Helper                           */
/* -------------------------------------------------------------------------- */
const ChromaticText: React.FC<{
  text: string;
  size: number;
  font: string;
  color?: string;
  strokeOnly?: boolean;
  splitPx?: number;
  letterSpacing?: string;
  lineHeight?: number;
  glow?: string;
  style?: React.CSSProperties;
}> = ({
  text,
  size,
  font,
  color = C.fg,
  strokeOnly = false,
  splitPx = 3,
  letterSpacing = "0.02em",
  lineHeight = 0.92,
  glow,
  style,
}) => {
  const base: React.CSSProperties = {
    fontFamily: font,
    fontSize: size,
    lineHeight,
    letterSpacing,
    whiteSpace: "nowrap",
    userSelect: "none",
  };
  return (
    <div style={{ position: "relative", display: "inline-block", ...style }}>
      {splitPx > 0.3 && (
        <>
          <span
            style={{
              ...base,
              position: "absolute",
              left: -splitPx,
              top: 0,
              color: C.orange,
              opacity: 0.42,
              mixBlendMode: "screen",
            }}
          >
            {text}
          </span>
          <span
            style={{
              ...base,
              position: "absolute",
              left: splitPx,
              top: 0,
              color: C.cyan,
              opacity: 0.28,
              mixBlendMode: "screen",
            }}
          >
            {text}
          </span>
        </>
      )}
      <span
        style={{
          ...base,
          position: "relative",
          color: strokeOnly ? "transparent" : color,
          WebkitTextStroke: strokeOnly ? `2.5px rgba(237,234,228,0.68)` : undefined,
          textShadow: glow,
        }}
      >
        {text}
      </span>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Root 60fps Music Video Sequence (t = 0.00s..30.00s -> 1,800 frames @60fps) */
/* -------------------------------------------------------------------------- */
export const PDoomMusicVideo60: React.FC<SceneModuleProps> = ({ globalFrame }) => {
  const { fps, width, height } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const t = globalFrame / Math.max(1, fps);
  const pulse = beatPulse(t);

  // Exact cut schedule matching full.mp4 (offset -6.0s -> 0..30s local)
  const isUnicorn = t < 3.0;
  const isFunnel = t >= 3.0 && t < 10.2;
  const isServant = t >= 6.2 && t < 8.2;
  const isBoss = t >= 8.2 && t < 10.2;
  const isTunnel = t >= 10.2 && t < 16.8;
  const isFlashMy = t >= 16.8 && t < 18.0;
  const isFoom = t >= 18.0 && t < 20.5;
  const isChineseRoom = t >= 20.5 && t < 23.5;
  const isShrooms = t >= 22.25 && t < 23.5;
  const isSmiley = t >= 23.5 && t < 25.0;
  const isShoggoth = t >= 25.0;
  const isShinigami = t >= 27.3;

  // Dynamic hard-cut micro-shake + RGB chromatic spike on every scene boundary
  const cutTimes = [0, 3.0, 6.2, 8.2, 10.2, 16.8, 18.0, 20.5, 22.25, 23.5, 25.0, 27.3];
  let sinceCut = 10;
  for (const ct of cutTimes) {
    if (t >= ct) sinceCut = Math.min(sinceCut, t - ct);
  }
  const hitEnv = Math.exp(-sinceCut * 18);
  const shakeX = hitEnv * Math.sin(t * 210) * 14;
  const shakeY = hitEnv * Math.cos(t * 175) * 9;
  const rgbSplit = 2.0 + pulse * 2.2 + hitEnv * 9.0;

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = isFlashMy ? C.creamFlash : C.bg;
    ctx.fillRect(0, 0, width, height);

    if (isUnicorn) {
      drawUnicornWireframe(ctx, width, height, t, pulse);
    } else if (isFunnel) {
      drawLossFunnelDense(ctx, width, height, t - 3.0, pulse, isBoss);
    } else if (isTunnel) {
      drawOctagonalTunnel(ctx, width, height, t - 10.2, pulse);
    } else if (isFlashMy) {
      // Blinding warm optical flash peaking at 16.8s and cooling into stark cream #F5EFE6
      const flash = Math.exp(-(t - 16.8) * 5.0);
      const rg = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, width * 0.65);
      rg.addColorStop(0, `rgba(255,255,255,${0.95})`);
      rg.addColorStop(0.5, `rgba(255,220,175,${0.4 + flash * 0.5})`);
      rg.addColorStop(1, "rgba(245,239,230,1)");
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, width, height);
    } else if (isFoom) {
      drawFoomExplosion(ctx, width, height, t - 18.0, pulse);
    } else if (isChineseRoom) {
      drawChineseRoom(ctx, width, height, t - 20.5, pulse);
    } else if (isSmiley) {
      const mP = easeOutExpo(clamp01((t - 23.5) / 0.25));
      const rad = 290 * (0.72 + mP * 0.30) + pulse * 14;
      const g = ctx.createRadialGradient(width / 2, height / 2, rad * 0.4, width / 2, height / 2, rad * 1.45);
      g.addColorStop(0, "rgba(245,239,230,0.98)");
      g.addColorStop(0.65, "rgba(245,239,230,0.16)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);

      ctx.fillStyle = C.cream;
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#161616";
      ctx.beginPath();
      ctx.arc(width / 2 - rad * 0.30, height / 2 - rad * 0.20, rad * 0.085, 0, Math.PI * 2);
      ctx.arc(width / 2 + rad * 0.30, height / 2 - rad * 0.20, rad * 0.085, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#161616";
      ctx.lineWidth = rad * 0.085;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(width / 2, height / 2 + rad * 0.04, rad * 0.46, 0.26, Math.PI - 0.26);
      ctx.stroke();
    } else if (isShoggoth) {
      drawShoggoth(ctx, width, height, t - 25.0, pulse, isShinigami);
    }

    // Subtle procedural film grain / CRT speckles (zero flat freeze!)
    ctx.fillStyle = isFlashMy ? "rgba(0,0,0,0.035)" : "rgba(255,255,255,0.035)";
    for (let i = 0; i < 42; i++) {
      const gx = hash(globalFrame * 17 + i * 31) * width;
      const gy = hash(globalFrame * 23 + i * 47) * height;
      ctx.fillRect(gx, gy, 2, 2);
    }
  }, [globalFrame, width, height, t, pulse, isUnicorn, isFunnel, isBoss, isTunnel, isFlashMy, isFoom, isChineseRoom, isSmiley, isShoggoth, isShinigami]);

  // Terminal typing schedule for Shot 3 (10.2–16.8s)
  const chatPhase = t - 10.2;
  const chatFull = "ChatGPT, please don't eat me alive";
  const chatChars = Math.max(0, Math.min(chatFull.length, Math.floor((chatPhase / 5.4) * chatFull.length)));
  const chatVisible = chatFull.slice(0, chatChars);

  return (
    <AbsoluteFill style={{ backgroundColor: isFlashMy ? C.creamFlash : C.bg, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          transform: `translate3d(${shakeX.toFixed(1)}px, ${shakeY.toFixed(1)}px, 0) scale(${(1 + hitEnv * 0.035).toFixed(4)})`,
        }}
      >
        <canvas ref={canvasRef} width={width} height={height} style={{ width: "100%", height: "100%", display: "block" }} />

        {/* === SHOT 1 OVERLAY: Unicorn + "Your circuits make me nervous" === */}
        {isUnicorn && (
          <div style={{ position: "absolute", right: 120, top: 280, maxWidth: 680 }}>
            <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 16, letterSpacing: "0.2em", color: C.orange, marginBottom: 14 }}>
              CIRCUIT_AUDIT // NERVOUS_SYS
            </div>
            {t < 1.9 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <ChromaticText text="Your circuits" size={102} font={V9_FONTS.stackDisplay} splitPx={rgbSplit} />
                <ChromaticText text="make me" size={102} font={V9_FONTS.stackDisplay} splitPx={rgbSplit} />
                <ChromaticText text="nervous" size={118} font={V9_FONTS.stackDisplay} color={C.orange} splitPx={rgbSplit * 1.4} glow="0 0 38px rgba(255,90,31,0.55)" />
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <ChromaticText text="that's no" size={126} font={V9_FONTS.stackDisplay} splitPx={rgbSplit} />
                <ChromaticText text="surprise." size={138} font={V9_FONTS.stackEditorial} strokeOnly splitPx={rgbSplit * 1.3} />
              </div>
            )}
          </div>
        )}

        {/* === SHOT 2A OVERLAY: "There was a sudden drop in your training loss" === */}
        {isFunnel && !isServant && !isBoss && (
          <div style={{ position: "absolute", left: 106, top: 215 }}>
            {t < 4.9 ? (
              <ChromaticText text="There was a sudden drop" size={84} font={V9_FONTS.stackEditorial} splitPx={rgbSplit} glow="0 0 28px rgba(255,90,31,0.35)" />
            ) : (
              <ChromaticText
                text="in your training loss"
                size={98}
                font={V9_FONTS.stackEditorial}
                color={C.orangeCore}
                splitPx={rgbSplit}
                style={{ transform: "rotate(-6deg)" }}
                glow="0 0 36px rgba(255,90,31,0.55)"
              />
            )}
          </div>
        )}

        {/* === SHOT 2B OVERLAY: Giant SER (solid) + VANT (hollow stroke)! === */}
        {isServant && (
          <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
            <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 22, letterSpacing: "0.26em", color: C.fg, marginBottom: 18, alignSelf: "flex-start", marginLeft: 170 }}>
              NOW I&apos;M YOUR <span style={{ display: "inline-block", width: 16, height: 22, backgroundColor: C.fg, verticalAlign: "middle" }} />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 0, transform: `scale(${(0.95 + easeOutExpo((t - 6.2) / 0.3) * 0.08).toFixed(4)})` }}>
              <ChromaticText text="SER" size={320} font={V9_FONTS.stackDisplay} color={C.fg} splitPx={rgbSplit} glow="0 0 32px rgba(255,255,255,0.22)" />
              <ChromaticText text="VANT" size={320} font={V9_FONTS.stackDisplay} strokeOnly splitPx={rgbSplit * 1.2} />
            </div>
          </div>
        )}

        {/* === SHOT 2C OVERLAY: Inverted Flip -> BOSS! === */}
        {isBoss && (
          <AbsoluteFill>
            <div style={{ position: "absolute", left: 120, top: 150 }}>
              <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 22, letterSpacing: "0.26em", color: C.orange, marginBottom: 10 }}>
                AND YOU&apos;RE MY
              </div>
              <ChromaticText text="BOSS" size={265} font={V9_FONTS.stackDisplay} color={C.fg} splitPx={rgbSplit * 1.3} glow="0 0 42px rgba(255,90,31,0.35)" />
            </div>
            <div style={{ position: "absolute", right: 110, bottom: 130, transform: "rotate(180deg)", opacity: 0.68 }}>
              <ChromaticText text="SERVANT" size={160} font={V9_FONTS.stackDisplay} strokeOnly splitPx={2} />
            </div>
          </AbsoluteFill>
        )}

        {/* === SHOT 3 OVERLAY: Octagonal Tunnel + Live ChatGPT Terminal === */}
        {isTunnel && (
          <AbsoluteFill style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div
              style={{
                width: 1460,
                padding: "36px 52px",
                backgroundColor: "rgba(9,9,11,0.82)",
                border: `1.5px solid rgba(255,90,31,${0.55 + pulse * 0.3})`,
                boxShadow: `0 0 80px rgba(255,90,31,0.22)`,
                fontFamily: V9_FONTS.stackMono,
                position: "relative",
              }}
            >
              {/* Floating mini logits strip above prompt */}
              <div style={{ position: "absolute", right: 32, top: -82, width: 320, backgroundColor: "#0B0B0D", border: `1px solid ${C.orange}`, padding: "10px 14px", fontSize: 12, color: C.muted }}>
                <div style={{ display: "flex", justifyContent: "space-between", color: C.orange, marginBottom: 4 }}><span>NEXT_TOK</span><span>p(i)</span></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span>&quot;alive&quot;</span><span style={{ color: C.fg }}>0.61</span></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span>&quot;comply&quot;</span><span>0.24</span></div>
              </div>
              <div style={{ fontSize: 15, letterSpacing: "0.22em", color: C.muted, marginBottom: 18 }}>
                PROMPT 01 &nbsp;·&nbsp; <span style={{ color: C.orange }}>CTX 131K</span> &nbsp;·&nbsp; P(doom) {(0.04 + clamp01(chatPhase / 6.0) * 0.41).toFixed(2)}
              </div>
              <div style={{ fontSize: 54, fontWeight: 700, color: C.fg, letterSpacing: "-0.01em", minHeight: 74, display: "flex", alignItems: "center" }}>
                <span style={{ color: C.orange, marginRight: 20 }}>&gt;</span>
                <span>{chatVisible}</span>
                <span style={{ display: "inline-block", width: 22, height: 50, backgroundColor: C.orange, marginLeft: 8, opacity: Math.floor(t * 6) % 2 === 0 ? 1 : 0.25 }} />
              </div>
            </div>
          </AbsoluteFill>
        )}

        {/* === SHOT 4 OVERLAY: BLINDING CREAM FLASHBANG "MY" === */}
        {isFlashMy && (
          <AbsoluteFill style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div
              style={{
                fontFamily: V9_FONTS.stackDisplay,
                fontSize: 640,
                lineHeight: 0.85,
                color: "#090909",
                letterSpacing: "-0.02em",
                transform: `scale(${(0.88 + easeOutExpo((t - 16.8) / 0.22) * 0.16).toFixed(4)})`,
              }}
            >
              MY
            </div>
          </AbsoluteFill>
        )}

        {/* === SHOT 5 OVERLAY: FUTURE GOES -> FOOM! === */}
        {isFoom && (
          <AbsoluteFill style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
            {t < 19.35 ? (
              <div style={{ position: "absolute", left: 130, top: 290, display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 22, letterSpacing: "0.24em", color: C.muted }}>&apos;CAUSE THE</div>
                <ChromaticText text="FUTURE" size={210} font={V9_FONTS.stackDisplay} splitPx={rgbSplit * 1.2} />
                <ChromaticText text="GOES" size={210} font={V9_FONTS.stackDisplay} color={C.orange} splitPx={rgbSplit * 1.5} glow="0 0 46px rgba(255,90,31,0.55)" />
              </div>
            ) : (
              <ChromaticText
                text="FOOM"
                size={380}
                font={V9_FONTS.stackDisplay}
                color={C.fg}
                splitPx={rgbSplit * 2.2}
                letterSpacing="0.06em"
                glow="0 0 70px rgba(255,90,31,0.75)"
                style={{ transform: `scale(${(0.82 + easeOutExpo((t - 19.35) / 0.25) * 0.24).toFixed(4)})` }}
              />
            )}
          </AbsoluteFill>
        )}

        {/* === SHOT 6 OVERLAY: TRAPPED IN THE CHINESE ROOM / SHROOMS === */}
        {isChineseRoom && (
          <AbsoluteFill style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
            {!isShrooms ? (
              <div style={{ transform: "rotate(-4deg)", textAlign: "left" }}>
                <ChromaticText text="TRAPPED IN THE" size={96} font={V9_FONTS.stackDisplay} splitPx={rgbSplit} />
                <div style={{ marginTop: 6 }}>
                  <ChromaticText text="CHINESE ROOM" size={168} font={V9_FONTS.stackDisplay} color={C.orange} splitPx={rgbSplit * 1.4} glow="0 0 44px rgba(255,90,31,0.65)" />
                </div>
              </div>
            ) : (
              <div style={{ transform: `rotate(${(-10 + Math.sin(t * 9) * 3).toFixed(1)}deg)`, textAlign: "center" }}>
                <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 32, letterSpacing: "0.26em", color: C.fg, marginBottom: 8 }}>
                  WITH A BAG OF
                </div>
                <ChromaticText
                  text="SHROOMS"
                  size={240}
                  font={V9_FONTS.stackDisplay}
                  color={C.lime}
                  splitPx={rgbSplit * 1.8}
                  glow="0 0 58px rgba(182,255,75,0.65)"
                />
              </div>
            )}
          </AbsoluteFill>
        )}

        {/* === SHOT 7 OVERLAY: SMILEY MASK "see through the" === */}
        {isSmiley && (
          <div style={{ position: "absolute", left: 0, right: 0, top: 280, textAlign: "center", fontFamily: V9_FONTS.stackEditorial, fontSize: 64, fontWeight: 700, color: "#1B1B1B", letterSpacing: "0.02em" }}>
            see through the
          </div>
        )}

        {/* === SHOT 8–9 OVERLAY: SHOGGOTH'S LIES / SHINIGAMI EYES === */}
        {isShoggoth && !isShinigami && (
          <div style={{ position: "absolute", left: 108, bottom: 185, transform: "rotate(-3deg)" }}>
            <ChromaticText text="SHOGGOTH'S" size={126} font={V9_FONTS.stackDisplay} splitPx={rgbSplit * 1.3} />
            <div>
              <ChromaticText text="LIES," size={168} font={V9_FONTS.stackDisplay} color={C.orange} splitPx={rgbSplit * 1.8} glow="0 0 46px rgba(255,90,31,0.65)" />
            </div>
          </div>
        )}

        {isShinigami && (
          <div style={{ position: "absolute", left: 104, top: 220, display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 28, letterSpacing: "0.24em", color: C.fg }}>WITH</div>
            <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 28, letterSpacing: "0.24em", color: C.fg }}>YOUR</div>
            <ChromaticText text="SHINIGAMI" size={128} font={V9_FONTS.stackDisplay} color={C.orange} splitPx={rgbSplit * 1.6} glow="0 0 42px rgba(255,90,31,0.65)" />
            <ChromaticText text="EYES" size={186} font={V9_FONTS.stackDisplay} color={C.fg} splitPx={rgbSplit * 1.4} glow="0 0 38px rgba(255,255,255,0.28)" />
          </div>
        )}
      </AbsoluteFill>

      {/* Subtle CRT scanlines + vignette */}
      {!isFlashMy && (
        <>
          <div
            style={{
              position: "absolute",
              inset: 0,
              backgroundImage: "repeating-linear-gradient(to bottom, rgba(255,255,255,0.025) 0px, rgba(255,255,255,0.025) 1px, transparent 1px, transparent 3px)",
              pointerEvents: "none",
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 54%, rgba(0,0,0,0.62) 100%)",
              pointerEvents: "none",
            }}
          />
        </>
      )}

      {/* Razor Corner Crop Marks + Micro Telemetry */}
      <svg width={width} height={height} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
        {[
          [26, 26, 1, 1],
          [width - 26, 26, -1, 1],
          [26, height - 26, 1, -1],
          [width - 26, height - 26, -1, -1],
        ].map(([x, y, dx, dy], i) => (
          <g key={i} stroke={isFlashMy ? "#111111" : C.muted} strokeWidth={1.6} strokeOpacity={0.85}>
            <line x1={x} y1={y} x2={x + dx * 32} y2={y} />
            <line x1={x} y1={y} x2={x} y2={y + dy * 32} />
          </g>
        ))}
      </svg>

      <div
        style={{
          position: "absolute",
          left: 66,
          top: 22,
          fontFamily: V9_FONTS.stackMono,
          fontSize: 12,
          letterSpacing: "0.18em",
          color: isFlashMy ? "#222" : "rgba(237,234,228,0.65)",
          pointerEvents: "none",
        }}
      >
        <span style={{ color: C.orange }}>●</span> P(DOOM) MV-60 &nbsp;|&nbsp; 130.4 BPM &nbsp;|&nbsp; {pad2(Math.floor(t))}:{pad2((t % 1) * 60)}
      </div>
    </AbsoluteFill>
  );
};
