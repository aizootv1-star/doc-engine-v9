import React, { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { V9_FONTS } from "../core/fonts";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * PDoomMusicVideo60 v3 — High-density 60fps engraved-contour mixed-media engine.
 * Exact ±0.05s timestamp parity with reference 130.4 BPM chorus (orig 6.0s..36.0s -> 0.0s..30.0s):
 *   0.00- 3.00  Double-contour 3D Unicorn + telemetry table + wide bold "Your circuits make me nervous,"
 *   3.00- 5.18  Loss drop curve -> ultra-dense 58-ring 3D contour funnel ("in your training loss")
 *   5.18- 9.70  SERVANT wide extended solid->hollow wipe over spiraling orange SGD + contour tags
 *   9.70-10.62  180° inverted BOSS flip slam
 *  10.62-16.52  Ultra-dense 54-ring organic vortex + ChatGPT prompt + softmax card
 *  16.52-16.95  Supernova collapse -> stark cream flash
 *  16.95-17.55  I'M -> 3D extruded stacked-shadow UPPING
 *  17.55-18.25  Cream flash P(DOOM) 0.02 -> dissolving particle P(DOOM)
 *  18.25-19.35  'CAUSE THE FUTURE GOES + exponential fractal binary branching tree (0001..0032)
 *  19.35-20.16  FOOM (solid F, hollow neon OO, solid M) + full-screen shattered glass fracture web
 *  20.16-22.88  True 3D solid Chinese Room (ceiling vents, packed books, diegetic hanging sign) -> SHROOMS
 *  22.88-23.92  Luminous cream RLHF smiley mask ("see through the" cleanly inside forehead)
 *  23.92-26.98  110-row 3D engraved contour-scanline Shoggoth + glossy amber eyes + floating mask
 *  26.98-30.00  Close-up Shoggoth + thin leader lines ("WITH / YOUR / SHINIGAMI / EYES")
 */

const C = {
  bg: "#101013",
  bgWarm: "#171312",
  cream: "#F2EBE0",
  creamBright: "#FFF7EA",
  fg: "#EDEAE4",
  orange: "#FF5A1F",
  orangeHot: "#FFA35E",
  orangeCore: "#FFF4E6",
  amber: "#FF7B2C",
  cyan: "#44E8FF",
  lime: "#B6FF4B",
  muted: "#8C8B92",
  dim: "#2B2B30",
} as const;

const BPM = 130.43;
const BEAT_SEC = 60 / BPM;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * clamp01(t);
const easeOutCubic = (v: number): number => 1 - Math.pow(1 - clamp01(v), 3);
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
  return Math.exp(-ph * 8.0);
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
  const inv = focal / Math.max(0.22, z2);
  return [cx + x3 * inv, cy - y3 * inv, z2];
}

/* Pre-built subtle atmospheric background wash + fine grid (lifts luma to 38-52 like full.mp4!) */
function drawWarmGridBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  warmAlpha = 0.22,
  gridAlpha = 0.14,
  roll = 0,
): void {
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.48, 40, w * 0.5, h * 0.5, w * 0.68);
  bg.addColorStop(0, `rgba(56,42,36,${warmAlpha + 0.25})`);
  bg.addColorStop(0.55, "rgba(26,24,28,0.88)");
  bg.addColorStop(1, "rgba(14,13,16,1)");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(roll);
  ctx.translate(-w / 2, -h / 2);
  const step = 48;
  const ox = ((t * 22) % step + step) % step;
  ctx.strokeStyle = `rgba(175,168,162,${gridAlpha})`;
  ctx.lineWidth = 0.9;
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

/* -------------------------------------------------------------------------- */
/* SHOT 1 (0.00-3.00s): Double-Contour Sculpted Unicorn + Data Table          */
/* -------------------------------------------------------------------------- */
function drawUnicornRich(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, pulse: number): void {
  drawWarmGridBackdrop(ctx, w, h, t, 0.22, 0.14, Math.sin(t * 0.9) * 0.02);
  const cx = w * 0.27;
  const cy = h * 0.44;
  const yaw = -0.18 + Math.sin(t * 1.1) * 0.22;
  const pitch = 0.08;
  const f = 920;

  // Dense organic unicorn silhouette + anatomical contour curves
  const bodyPoly: Array<[number, number, number]> = [
    [-1.4, 0.52, 0], [-1.05, 0.72, 0], [-0.45, 0.65, 0], [0.22, 0.78, 0],
    [0.62, 1.32, 0], [0.85, 1.95, 0], [1.18, 2.25, 0], [1.55, 2.02, 0],
    [1.82, 1.65, 0], [1.96, 1.32, 0], [1.68, 1.24, 0], [1.35, 1.38, 0],
    [1.12, 0.92, 0], [0.98, 0.22, 0], [0.78, -0.35, 0], [0.18, -0.45, 0],
    [-0.55, -0.42, 0], [-1.25, -0.36, 0], [-1.52, 0.1, 0], [-1.4, 0.52, 0],
  ];
  const legs: Array<Array<[number, number, number]>> = [
    [[-1.22, -0.25, 0.22], [-1.35, -1.02, 0.22], [-1.18, -1.85, 0.22], [-1.02, -1.88, 0.22]],
    [[-1.08, -0.25, -0.22], [-0.92, -0.98, -0.22], [-1.16, -1.82, -0.22]],
    [[0.62, -0.22, 0.24], [0.74, -1.02, 0.24], [0.58, -1.86, 0.24], [0.76, -1.88, 0.24]],
    [[0.78, -0.22, -0.24], [0.46, -0.96, -0.24], [0.86, -1.84, -0.24]],
  ];

  // Layered double-contour offset wireframe for sculpted engraved depth
  for (let layer = -3; layer <= 3; layer++) {
    const zOff = layer * 0.16;
    const isHero = layer === 3 || layer === -3;
    const isMid = layer === 0;
    ctx.strokeStyle = isMid
      ? `rgba(255,90,31,${0.75 + pulse * 0.22})`
      : isHero
        ? "rgba(237,234,228,0.88)"
        : "rgba(200,150,120,0.30)";
    ctx.lineWidth = isMid ? 2.4 : isHero ? 1.8 : 1.05;

    ctx.beginPath();
    bodyPoly.forEach(([x, y, z], i) => {
      const [sx, sy] = proj3(x, y, z + zOff, yaw, pitch, 0, 6.0, f, cx, cy);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.stroke();

    if (layer % 2 === 0 || isHero) {
      for (const leg of legs) {
        ctx.beginPath();
        leg.forEach(([x, y, z], i) => {
          const [sx, sy] = proj3(x, y, z + zOff * 0.4, yaw, pitch, 0, 6.0, f, cx, cy);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.stroke();
      }
    }
  }

  // Flowing mane & tail ribbon waves
  for (let r = 0; r < 7; r++) {
    const off = r * 0.08;
    ctx.strokeStyle = r % 2 === 0 ? "rgba(255,110,50,0.58)" : "rgba(237,234,228,0.44)";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (let s = 0; s <= 18; s++) {
      const u = s / 18;
      const mx = 1.15 - u * 0.92;
      const my = 2.15 - u * 1.38 + Math.sin(u * 8 + t * 4 + r) * 0.09 + off;
      const [sx, sy] = proj3(mx, my, (r - 3) * 0.09, yaw, pitch, 0, 6.0, f, cx, cy);
      if (s === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();

    ctx.beginPath();
    for (let s = 0; s <= 22; s++) {
      const u = s / 22;
      const tx = -1.45 - u * 1.15;
      const ty = 0.45 - u * 1.2 + Math.sin(u * 10 - t * 4.5 + r) * 0.16 + off * 0.7;
      const [sx, sy] = proj3(tx, ty, (r - 3) * 0.07, yaw, pitch, 0, 6.0, f, cx, cy);
      if (s === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
  }

  // Spiral horn + refined optical flare (subtle, NOT giant blob)
  const hornBase = proj3(1.36, 2.16, 0, yaw, pitch, 0, 6.0, f, cx, cy);
  const hornTip = proj3(2.12, 3.05, 0, yaw, pitch, 0, 6.0, f, cx, cy);
  ctx.strokeStyle = C.orangeCore;
  ctx.lineWidth = 3.0;
  ctx.shadowColor = C.orange;
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.moveTo(hornBase[0], hornBase[1]);
  ctx.lineTo(hornTip[0], hornTip[1]);
  ctx.stroke();
  ctx.shadowBlur = 0;
  // Crosshair star glint
  ctx.strokeStyle = C.orangeHot;
  ctx.lineWidth = 1.4;
  const gLen = 28 + pulse * 18;
  ctx.beginPath();
  ctx.moveTo(hornTip[0] - gLen, hornTip[1]);
  ctx.lineTo(hornTip[0] + gLen, hornTip[1]);
  ctx.moveTo(hornTip[0], hornTip[1] - gLen * 0.7);
  ctx.lineTo(hornTip[0], hornTip[1] + gLen * 0.7);
  ctx.stroke();

  // Telemetry table bottom-left (exact orig 7.2s detail!)
  const tx = 72;
  const ty = h - 186;
  ctx.font = `600 14px ${V9_FONTS.mono}`;
  ctx.fillStyle = "rgba(237,234,228,0.52)";
  ctx.fillText("ckpt    step      legs   P(doom)", tx, ty);
  ctx.strokeStyle = "rgba(255,90,31,0.45)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(tx, ty + 8);
  ctx.lineTo(tx + 320, ty + 8);
  ctx.stroke();
  const rows = [
    ["1", "100", "4", "0.01"],
    ["2", "4,000", "5", "0.02"],
    ["3", "32,000", "4", (0.02 + clamp01(t / 3) * 0.02).toFixed(2)],
  ];
  rows.forEach((r, idx) => {
    ctx.fillStyle = idx === 2 ? C.orangeHot : "rgba(237,234,228,0.72)";
    ctx.fillText(`${r[0]}       ${r[1].padEnd(8)}  ${r[2]}      ${r[3]}`, tx, ty + 30 + idx * 24);
  });
}

/* -------------------------------------------------------------------------- */
/* SHOT 2 (3.00-10.62s): Ultra-Dense 58-Ring Engraved 3D Loss Funnel          */
/* -------------------------------------------------------------------------- */
function drawLossFunnelUltra(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  localT: number,
  pulse: number,
  isBoss: boolean,
): void {
  // Base warm charcoal ambient glow (matches orig mean luma ~42-56!)
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 40, w * 0.5, h * 0.48, w * 0.72);
  bg.addColorStop(0, "rgba(74,56,48,0.92)");
  bg.addColorStop(0.5, "rgba(38,35,38,0.96)");
  bg.addColorStop(1, "rgba(18,17,20,1)");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.50;
  const cy = h * (isBoss ? 0.50 : 0.40);
  const flipRoll = isBoss ? lerp(0, Math.PI, easeOutExpo(clamp01((localT - 6.7) / 0.42))) : -0.05 + Math.sin(localT * 0.55) * 0.04;
  const yaw = -0.45 + localT * 0.14;
  const pitch = isBoss ? 0.68 : lerp(0.56, 0.78, easeInOutCubic(clamp01(localT / 4.2)));
  const dist = lerp(6.8, 4.9, easeOutCubic(clamp01(localT / 4.5)));
  const focal = 1140;

  const syf = (x: number, z: number): number => {
    const r2 = x * x + z * z;
    const r = Math.sqrt(r2);
    const th = Math.atan2(z, x);
    const lobe = 0.28 * Math.sin(3 * th + 0.5) * Math.min(1, r * 0.45) * Math.exp(-r2 / 14);
    const saddle = 0.18 * Math.cos(2 * th - 0.3) * Math.exp(-((r - 3.6) ** 2) / 3.5);
    return -3.6 * Math.exp(-r2 / 1.85) + lobe + saddle + 0.032 * r2;
  };

  const [px0, py0] = proj3(0, syf(0, 0), 0, yaw, pitch, flipRoll, dist, focal, cx, cy);

  // Volumetric pit shadow & subtle warm rim halo
  const pit = ctx.createRadialGradient(px0, py0, 0, px0, py0, 320);
  pit.addColorStop(0, "rgba(12,10,10,0.95)");
  pit.addColorStop(0.28, `rgba(255,90,31,${0.26 + pulse * 0.12})`);
  pit.addColorStop(0.7, "rgba(255,110,60,0.06)");
  pit.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = pit;
  ctx.beginPath();
  ctx.arc(px0, py0, 320, 0, Math.PI * 2);
  ctx.fill();

  // 54 dense radial meridian ribs
  for (let m = 0; m < 54; m++) {
    const th = (m / 54) * Math.PI * 2;
    ctx.strokeStyle = m % 6 === 0 ? "rgba(237,234,228,0.30)" : "rgba(165,162,168,0.16)";
    ctx.lineWidth = m % 6 === 0 ? 1.1 : 0.7;
    ctx.beginPath();
    for (let s = 0; s <= 30; s++) {
      const r = 0.10 + (s / 30) * 6.8;
      const [sx, sy] = proj3(r * Math.cos(th), syf(r * Math.cos(th), r * Math.sin(th)), r * Math.sin(th), yaw, pitch, flipRoll, dist, focal, cx, cy);
      if (s === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
  }

  // 58 ultra-crisp topographic contour rings filling 95% of the frame!
  for (let i = 1; i <= 58; i++) {
    const rn = i / 58;
    const r = 0.12 + Math.pow(rn, 1.24) * 6.8;
    const major = i % 5 === 0 || i === 1;
    const inner = rn < 0.14;
    ctx.strokeStyle = inner
      ? `rgba(255,110,55,${0.72 + pulse * 0.24})`
      : major
        ? "rgba(242,238,230,0.68)"
        : "rgba(182,178,184,0.32)";
    ctx.lineWidth = major ? 1.5 : 0.85;
    ctx.beginPath();
    for (let j = 0; j <= 88; j++) {
      const th = (j / 88) * Math.PI * 2;
      const x = r * Math.cos(th);
      const z = r * Math.sin(th);
      const [sx, sy] = proj3(x, syf(x, z), z, yaw, pitch, flipRoll, dist, focal, cx, cy);
      if (j === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();

    if (i === 14 || i === 24 || i === 34 || i === 44 || i === 52) {
      const lbl = i === 14 ? "1e-9" : i === 24 ? "3e-9" : i === 34 ? "1e-8" : i === 44 ? "1e-7" : "1e-6";
      const th = 0.55 + i * 0.31;
      const [lx, ly] = proj3(r * Math.cos(th), syf(r * Math.cos(th), r * Math.sin(th)), r * Math.sin(th), yaw, pitch, flipRoll, dist, focal, cx, cy);
      ctx.font = `700 14px ${V9_FONTS.mono}`;
      ctx.fillStyle = "rgba(242,238,230,0.86)";
      ctx.fillText(lbl, lx + 4, ly + 4);
    }
  }

  // Jagged hot-orange SGD descent path curving sharply into the basin
  const trajP = easeOutCubic(clamp01(localT / 3.8));
  const steps = 190;
  const act = Math.max(2, Math.floor(steps * trajP));
  let hx = px0;
  let hy = py0;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const [lw, col, blur] of [
    [15, "rgba(255,90,31,0.28)", 0],
    [4.0, C.orange, 18],
    [1.6, C.orangeCore, 0],
  ] as const) {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.shadowColor = C.orange;
    ctx.shadowBlur = blur;
    ctx.beginPath();
    for (let k = 0; k <= act; k++) {
      const u = k / steps;
      const r = 5.4 * Math.pow(1 - u * 0.96, 1.38);
      const zig = Math.sin(u * 68) * 0.16 * (1 - u * 0.65);
      const th = 2.65 + u * 5.0 + zig;
      const x = r * Math.cos(th);
      const z = r * Math.sin(th);
      const [sx, sy] = proj3(x, syf(x, z) + 0.06, z, yaw, pitch, flipRoll, dist, focal, cx, cy);
      if (k === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
      if (k === act) {
        hx = sx;
        hy = sy;
      }
    }
    ctx.stroke();
  }
  ctx.shadowBlur = 0;

  // Bright head spark + scientific callouts
  const sp = ctx.createRadialGradient(hx, hy, 0, hx, hy, 28 + pulse * 14);
  sp.addColorStop(0, "rgba(255,250,240,1)");
  sp.addColorStop(0.32, "rgba(255,110,45,0.88)");
  sp.addColorStop(1, "rgba(255,90,31,0)");
  ctx.fillStyle = sp;
  ctx.beginPath();
  ctx.arc(hx, hy, 28 + pulse * 14, 0, Math.PI * 2);
  ctx.fill();

  if (localT > 2.0) {
    ctx.font = `600 17px ${V9_FONTS.mono}`;
    ctx.fillStyle = "rgba(242,238,230,0.84)";
    ctx.fillText("sharp minimum", px0 + 42, py0 - 20);
    ctx.fillStyle = "rgba(180,176,180,0.78)";
    ctx.fillText("(generalizes poorly)", px0 + 42, py0 + 2);
    ctx.fillStyle = C.orangeHot;
    ctx.fillText(`P(doom) ${(0.04 + clamp01((localT - 2.0) / 5.0) * 0.08).toFixed(2)}`, w * 0.42, h * 0.84);
  }
}

/* -------------------------------------------------------------------------- */
/* SHOT 3 (10.62-16.95s): Ultra-Dense 54-Ring Organic Contour Tunnel          */
/* -------------------------------------------------------------------------- */
function drawDenseVortex(ctx: CanvasRenderingContext2D, w: number, h: number, localT: number, pulse: number): void {
  const cx = w * 0.5;
  const cy = h * 0.5;
  const collapse = clamp01((localT - 5.9) / 0.42);
  const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.7);
  bg.addColorStop(0, `rgba(115,62,42,${0.72 + collapse * 0.28})`);
  bg.addColorStop(0.45, "rgba(38,32,34,0.96)");
  bg.addColorStop(1, "rgba(18,17,20,1)");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const ringCount = 54;
  const sides = 36;
  for (let i = 0; i < ringCount; i++) {
    const ph = ((i / ringCount + localT * 0.36) % 1 + 1) % 1;
    const sc = Math.pow(ph, 1.95) * (1.52 + collapse * 0.4);
    const rx = w * 0.68 * sc;
    const ry = h * 0.68 * sc;
    const alpha = Math.sin(ph * Math.PI) * (i % 4 === 0 ? 0.85 : 0.44);
    ctx.strokeStyle = i % 5 === 0 ? `rgba(255,95,38,${alpha + pulse * 0.14})` : `rgba(218,214,210,${alpha})`;
    ctx.lineWidth = i % 5 === 0 ? 1.85 : 0.95;
    ctx.beginPath();
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2 + localT * 0.12 + i * 0.04;
      const wob = 1 + 0.055 * Math.sin(a * 6 + i * 0.35 + localT * 1.4);
      const x = cx + Math.cos(a) * rx * wob;
      const y = cy + Math.sin(a) * ry * wob;
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Collapse supernova burst at 16.52-16.95s
  if (collapse > 0.01) {
    const fg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 120 + collapse * w * 0.65);
    fg.addColorStop(0, `rgba(255,250,240,${0.95 * collapse})`);
    fg.addColorStop(0.45, `rgba(255,140,70,${0.75 * collapse})`);
    fg.addColorStop(1, "rgba(255,90,31,0)");
    ctx.fillStyle = fg;
    ctx.fillRect(0, 0, w, h);
  }
}

/* -------------------------------------------------------------------------- */
/* SHOT 5 (18.25-20.16s): Fractal Binary Branching Tree -> Shatter FOOM!      */
/* -------------------------------------------------------------------------- */
function drawFractalAndFoom(ctx: CanvasRenderingContext2D, w: number, h: number, localT: number, pulse: number): void {
  const isFoom = localT >= 1.10;
  const cx = w * 0.5;
  const cy = h * 0.5;

  const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.68);
  bg.addColorStop(0, isFoom ? `rgba(115,38,24,${0.86 + pulse * 0.12})` : "rgba(42,32,30,0.95)");
  bg.addColorStop(1, "rgba(14,13,16,1)");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Recursive exponential binary tree (grows fast across 18.25->19.35s!)
  const depthProg = Math.min(5, Math.floor(1 + clamp01(localT / 1.05) * 4.5));
  const branch = (x: number, y: number, ang: number, len: number, d: number) => {
    if (d <= 0) return;
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    ctx.strokeStyle = d === 1 ? "rgba(255,115,48,0.85)" : "rgba(255,155,100,0.48)";
    ctx.lineWidth = Math.max(1.0, d * 0.9);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.fillStyle = C.orangeCore;
    ctx.beginPath();
    ctx.arc(x2, y2, Math.max(2, d), 0, Math.PI * 2);
    ctx.fill();
    branch(x2, y2, ang - 0.88, len * 0.72, d - 1);
    branch(x2, y2, ang + 0.88, len * 0.72, d - 1);
  };
  for (let root = 0; root < 3; root++) {
    branch(cx, cy, (root / 3) * Math.PI * 2 - 0.5 + localT * 0.15, 190, depthProg);
  }

  if (isFoom) {
    const ft = localT - 1.10;
    // Double interlocking thick neon red-orange radar rings
    for (const [ox, rad, lw] of [
      [-145, 315 + ft * 42, 4.5],
      [145, 315 + ft * 42, 4.5],
      [0, 480 + ft * 65, 2.2],
    ] as const) {
      ctx.strokeStyle = lw > 3 ? `rgba(255,80,35,${0.86})` : "rgba(242,238,230,0.42)";
      ctx.lineWidth = lw;
      ctx.shadowColor = C.orange;
      ctx.shadowBlur = lw > 3 ? 22 : 6;
      ctx.beginPath();
      ctx.arc(cx + ox, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;

    // FULL-SCREEN SHATTERED GLASS CRACK WEB (exact ref sbs_board_2 row 1!)
    ctx.strokeStyle = "rgba(245,239,230,0.68)";
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + hash(i) * 0.18;
      ctx.lineWidth = i % 3 === 0 ? 1.8 : 0.9;
      ctx.beginPath();
      let px = cx;
      let py = cy;
      ctx.moveTo(px, py);
      for (let s = 1; s <= 7; s++) {
        const step = 110 + hash(i * 19 + s) * 85;
        const j = (hash(i * 31 + s * 7) - 0.5) * 0.22;
        px += Math.cos(a + j) * step;
        py += Math.sin(a + j) * step;
        ctx.lineTo(px, py);
        if (s % 2 === 0 && i % 2 === 0) {
          // Cross fracture connecting adjacent rays
          const na = a + (Math.PI * 2) / 24;
          const dist = Math.hypot(px - cx, py - cy);
          ctx.moveTo(px, py);
          ctx.lineTo(cx + Math.cos(na) * dist, cy + Math.sin(na) * dist);
          ctx.moveTo(px, py);
        }
      }
      ctx.stroke();
    }
  }
}

/* -------------------------------------------------------------------------- */
/* SHOT 6 (20.16-22.88s): True 3D Solid Chinese Room w/ Vents & Packed Books  */
/* -------------------------------------------------------------------------- */
function drawChineseRoomSolid(ctx: CanvasRenderingContext2D, w: number, h: number, localT: number, pulse: number): void {
  const isShrooms = localT > 1.72;
  const cx = w * 0.5;
  const cy = h * 0.49;
  const roll = isShrooms ? -0.15 + Math.sin(localT * 8) * 0.04 : -0.09 + Math.sin(localT * 1.4) * 0.025;
  const moveZ = (localT * 1.65) % 1.4;

  // Ambient foggy charcoal room (exact ref mean luma ~41!)
  const bg = ctx.createRadialGradient(cx, cy, 20, cx, cy, w * 0.72);
  bg.addColorStop(0, isShrooms ? "rgba(74,98,42,0.88)" : "rgba(72,68,78,0.88)");
  bg.addColorStop(0.55, "rgba(38,36,42,0.96)");
  bg.addColorStop(1, "rgba(22,21,26,1)");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(roll);
  ctx.translate(-cx, -cy);

  const yaw = Math.sin(localT * 0.75) * 0.06;
  const focal = 790;
  const roomW = 2.65;
  const floorY = -2.15;
  const ceilY = 2.25;

  // Far back architectural wall + EXIT door
  const backZ = 14.0;
  const [bTLx, bTLy] = proj3(-roomW, ceilY, backZ, yaw, 0, 0, 0, focal, cx, cy);
  const [bBRx, bBRy] = proj3(roomW, floorY, backZ, yaw, 0, 0, 0, focal, cx, cy);
  ctx.fillStyle = isShrooms ? "rgba(28,36,20,0.92)" : "rgba(30,28,34,0.94)";
  ctx.fillRect(bTLx, bTLy, bBRx - bTLx, bBRy - bTLy);
  ctx.strokeStyle = "rgba(235,232,228,0.52)";
  ctx.lineWidth = 1.6;
  ctx.strokeRect(bTLx, bTLy, bBRx - bTLx, bBRy - bTLy);

  // Far door rectangle + handle
  const [dTLx, dTLy] = proj3(-0.62, 0.35, backZ - 0.05, yaw, 0, 0, 0, focal, cx, cy);
  const [dBRx, dBRy] = proj3(0.62, floorY, backZ - 0.05, yaw, 0, 0, 0, focal, cx, cy);
  ctx.strokeRect(dTLx, dTLy, dBRx - dTLx, dBRy - dTLy);

  // Ceiling rectangular skylight/AC vent grids
  for (let v = 0; v < 5; v++) {
    const z0 = 2.4 + v * 2.4 - moveZ * 0.7;
    const z1 = z0 + 1.35;
    if (z0 < 0.6) continue;
    const pts = [
      proj3(-0.92, ceilY, z0, yaw, 0, 0, 0, focal, cx, cy),
      proj3(0.92, ceilY, z0, yaw, 0, 0, 0, focal, cx, cy),
      proj3(0.92, ceilY, z1, yaw, 0, 0, 0, focal, cx, cy),
      proj3(-0.92, ceilY, z1, yaw, 0, 0, 0, focal, cx, cy),
    ];
    ctx.fillStyle = "rgba(240,238,235,0.08)";
    ctx.strokeStyle = "rgba(240,238,235,0.56)";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Inner louver slats
    for (let l = 1; l <= 4; l++) {
      const zl = lerp(z0, z1, l / 5);
      const [xl, yl] = proj3(-0.92, ceilY, zl, yaw, 0, 0, 0, focal, cx, cy);
      const [xr, yr] = proj3(0.92, ceilY, zl, yaw, 0, 0, 0, focal, cx, cy);
      ctx.beginPath();
      ctx.moveTo(xl, yl);
      ctx.lineTo(xr, yr);
      ctx.stroke();
    }
  }

  // Towering packed bookshelves on LEFT & RIGHT filled edge-to-edge with individual wireframe books!
  for (const side of [-1, 1]) {
    const xW = side * roomW;
    for (let bay = 9; bay >= 0; bay--) {
      const z0 = 1.4 + bay * 1.25 - moveZ * 0.7;
      const z1 = z0 + 1.15;
      if (z0 < 0.45) continue;
      // Back cabinet wall fill for solid 3D occlusion
      const q = [
        proj3(xW, floorY, z0, yaw, 0, 0, 0, focal, cx, cy),
        proj3(xW, ceilY, z0, yaw, 0, 0, 0, focal, cx, cy),
        proj3(xW, ceilY, z1, yaw, 0, 0, 0, focal, cx, cy),
        proj3(xW, floorY, z1, yaw, 0, 0, 0, focal, cx, cy),
      ];
      ctx.fillStyle = `rgba(${28 + bay * 2},${28 + bay * 2},${34 + bay * 2},0.92)`;
      ctx.beginPath();
      q.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.closePath();
      ctx.fill();

      // 7 dense packed book rows per bay
      for (let shelf = 0; shelf < 7; shelf++) {
        const yS = floorY + 0.12 + shelf * 0.60;
        const [sx0, sy0] = proj3(xW, yS, z0, yaw, 0, 0, 0, focal, cx, cy);
        const [sx1, sy1] = proj3(xW, yS, z1, yaw, 0, 0, 0, focal, cx, cy);
        ctx.strokeStyle = isShrooms ? "rgba(182,255,75,0.65)" : "rgba(235,232,226,0.72)";
        ctx.lineWidth = bay < 3 ? 1.8 : 1.1;
        ctx.beginPath();
        ctx.moveTo(sx0, sy0);
        ctx.lineTo(sx1, sy1);
        ctx.stroke();

        // 14 packed wireframe books per shelf!
        for (let b = 0; b < 14; b++) {
          const zb0 = lerp(z0 + 0.02, z1 - 0.02, b / 14);
          const zb1 = lerp(z0 + 0.02, z1 - 0.02, (b + 0.85) / 14);
          const bh = 0.34 + hash(bay * 29 + shelf * 13 + b) * 0.22;
          const [x0, y0] = proj3(xW - side * 0.12, yS, zb0, yaw, 0, 0, 0, focal, cx, cy);
          const [x1, y1] = proj3(xW - side * 0.12, yS + bh, zb0, yaw, 0, 0, 0, focal, cx, cy);
          const [x2, y2] = proj3(xW - side * 0.12, yS + bh, zb1, yaw, 0, 0, 0, focal, cx, cy);
          const [x3, y3] = proj3(xW - side * 0.12, yS, zb1, yaw, 0, 0, 0, focal, cx, cy);
          ctx.fillStyle = isShrooms && (b + bay + shelf) % 5 === 0 ? "rgba(182,255,75,0.22)" : "rgba(220,218,212,0.08)";
          ctx.strokeStyle = isShrooms ? "rgba(182,255,75,0.45)" : "rgba(230,228,224,0.44)";
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.lineTo(x3, y3);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
    }
  }

  // Diegetic 3D tilted hanging overhead billboard sign INSIDE the room (text coupled to EXACT projected sign geometry!)
  if (!isShrooms) {
    const sz = 4.2 - localT * 0.35;
    const sPts = [
      proj3(-1.85, 1.38, sz, yaw, 0, 0, 0, focal, cx, cy),
      proj3(1.85, 1.38, sz, yaw, 0, 0, 0, focal, cx, cy),
      proj3(1.85, 0.25, sz, yaw, 0, 0, 0, focal, cx, cy),
      proj3(-1.85, 0.25, sz, yaw, 0, 0, 0, focal, cx, cy),
    ];
    ctx.fillStyle = "rgba(14,13,16,0.94)";
    ctx.strokeStyle = "rgba(237,234,228,0.68)";
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    sPts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Hanging rods
    const [rLx, rLy] = proj3(-1.4, ceilY, sz, yaw, 0, 0, 0, focal, cx, cy);
    const [rRx, rRy] = proj3(1.4, ceilY, sz, yaw, 0, 0, 0, focal, cx, cy);
    ctx.beginPath();
    ctx.moveTo(rLx, rLy);
    ctx.lineTo(lerp(sPts[0][0], sPts[1][0], 0.12), sPts[0][1]);
    ctx.moveTo(rRx, rRy);
    ctx.lineTo(lerp(sPts[0][0], sPts[1][0], 0.88), sPts[1][1]);
    ctx.stroke();

    // Render sign typography INSIDE exact projected sign center/scale/angle (zero drift/overhang ever!)
    const signW = Math.hypot(sPts[1][0] - sPts[0][0], sPts[1][1] - sPts[0][1]);
    const signH = Math.hypot(sPts[3][0] - sPts[0][0], sPts[3][1] - sPts[0][1]);
    const signCx = (sPts[0][0] + sPts[1][0] + sPts[2][0] + sPts[3][0]) * 0.25;
    const signCy = (sPts[0][1] + sPts[1][1] + sPts[2][1] + sPts[3][1]) * 0.25;
    const signAng = Math.atan2(sPts[1][1] - sPts[0][1], sPts[1][0] - sPts[0][0]);
    ctx.save();
    ctx.beginPath();
    sPts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.clip();
    ctx.translate(signCx, signCy);
    ctx.rotate(signAng);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const line1Px = Math.max(18, signH * 0.28);
    const line2Px = Math.max(26, signH * 0.44);
    ctx.font = `800 ${line1Px.toFixed(1)}px ${V9_FONTS.wide}, ${V9_FONTS.sans}, sans-serif`;
    ctx.fillStyle = C.fg;
    ctx.fillText("TRAPPED IN THE", 0, -signH * 0.19, signW * 0.88);
    ctx.font = `800 ${line2Px.toFixed(1)}px ${V9_FONTS.wide}, ${V9_FONTS.sans}, sans-serif`;
    ctx.shadowColor = C.orange;
    ctx.shadowBlur = 18;
    ctx.fillStyle = C.orange;
    ctx.fillText("CHINESE ROOM", 0, signH * 0.19, signW * 0.88);
    ctx.shadowBlur = 0;
    ctx.restore();
  } else {
    // Acid spore haze on SHROOMS
    for (let i = 0; i < 65; i++) {
      const px = hash(i * 11) * w;
      const py = (hash(i * 17) * h + localT * (95 + hash(i) * 90)) % h;
      ctx.fillStyle = i % 2 === 0 ? `rgba(182,255,75,${0.55 + pulse * 0.2})` : "rgba(255,110,45,0.48)";
      ctx.beginPath();
      ctx.arc(px, py, 2.5 + hash(i + 3) * 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/* SHOT 8-9 (23.92-30.00s): 110-Row ENGRAVED 3D CONTOUR-SCANLINE SHOGGOTH!    */
/* True Joy-Division / woodcut topographic shading over 3D organic metaballs  */
/* + writhing tentacles + glossy multi-fiber amber 3D eyes + detached mask    */
/* -------------------------------------------------------------------------- */
function drawShoggothEngraved3D(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  localT: number,
  pulse: number,
  isShinigami: boolean,
): void {
  drawWarmGridBackdrop(ctx, w, h, localT, 0.24, 0.08, 0);

  const zoom = isShinigami ? lerp(1.04, 1.32, easeOutCubic(clamp01((localT - 3.06) / 2.8))) : 1.0;
  const cx = w * (isShinigami ? 0.62 : 0.56);
  const cy = h * 0.50;

  // Define 3D organic metaball lobes (skull + folds + cheek ridges)
  const lobes: Array<[number, number, number]> = [
    [-95, -40, 148],
    [82, -52, 138],
    [8, 42, 168],
    [-42, -128, 102],
    [138, 65, 92],
    [-148, 82, 98],
  ];

  // Organic writhing tentacles radiating far across the frame
  const tentacles: Array<{ pts: Array<[number, number, number]> }> = [];
  for (let i = 0; i < 9; i++) {
    const baseA = (i / 9) * Math.PI * 2 + 0.35;
    const pts: Array<[number, number, number]> = [];
    for (let s = 0; s <= 12; s++) {
      const u = s / 12;
      const rad = 110 + u * (290 + (i % 3) * 140);
      const sway = Math.sin(u * 5.2 + localT * 2.1 + i * 1.4) * (28 + u * 62);
      const px = Math.cos(baseA) * rad + Math.cos(baseA + 1.57) * sway;
      const py = Math.sin(baseA) * rad + Math.sin(baseA + 1.57) * sway;
      const tr = 44 * (1 - u * 0.78);
      pts.push([px, py, tr]);
    }
    tentacles.push({ pts });
  }

  // Eye socket depressions (x, y, radius, label)
  const eyes: Array<[number, number, number, string, number, number]> = [
    [-72, -46, 36, "EYE_01", 0.94, -0.02],
    [94, -64, 40, "EYE_02", 0.91, 0.03],
    [4, 44, 46, "EYE_03", 0.97, 0.01],
    [-122, 62, 24, "EYE_04", 0.88, -0.04],
    [118, 72, 26, "EYE_05", 0.89, 0.02],
  ];

  // Continuous tapered capsule distance-to-segment SDF (zero detached tentacle islands!)
  const sampleZ = (x: number, y: number): number => {
    let field = 0;
    for (const [lx, ly, lr] of lobes) {
      const d2 = (x - lx) ** 2 + (y - ly) ** 2;
      field += (lr * lr) / Math.max(400, d2 + lr * lr * 0.32);
    }
    for (const tent of tentacles) {
      const pts = tent.pts;
      for (let seg = 0; seg < pts.length - 1; seg++) {
        const [ax, ay, ar] = pts[seg];
        const [bx, by, br] = pts[seg + 1];
        const abx = bx - ax;
        const aby = by - ay;
        const abLen2 = abx * abx + aby * aby;
        const tSeg = abLen2 > 1e-4 ? clamp01(((x - ax) * abx + (y - ay) * aby) / abLen2) : 0;
        const qx = ax + abx * tSeg;
        const qy = ay + aby * tSeg;
        const qr = ar + (br - ar) * tSeg;
        const d2 = (x - qx) ** 2 + (y - qy) ** 2;
        const capR = Math.max(10, qr);
        if (d2 < capR * capR * 4.5) {
          field += (capR * capR * 1.15) / Math.max(90, d2 + capR * capR * 0.34);
        }
      }
    }
    if (field < 0.72) return 0;
    // Sculpted anatomical wrinkle/muscle striations
    const wrinkle =
      0.16 * Math.sin(x * 0.055 + Math.cos(y * 0.04) * 2.2) +
      0.12 * Math.cos(y * 0.065 - x * 0.02 + localT * 0.6);
    let hVal = Math.min(2.8, Math.pow(field - 0.72, 0.65) * 1.9 + wrinkle);
    // Carve concave sockets around the 5 eyes
    for (const [ex, ey, er] of eyes) {
      const de = Math.hypot(x - ex, y - ey);
      if (de < er * 1.55) {
        hVal *= 0.25 + 0.75 * clamp01((de - er * 0.6) / (er * 0.95));
      }
    }
    return Math.max(0, hVal);
  };

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(zoom, zoom);

  // Soft dramatic ambient rim behind creature
  const rim = ctx.createRadialGradient(0, -40, 60, 0, 0, 440);
  rim.addColorStop(0, "rgba(255,120,60,0.18)");
  rim.addColorStop(0.6, "rgba(70,66,72,0.16)");
  rim.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(0, 0, 440, 0, Math.PI * 2);
  ctx.fill();

  // 110 engraved horizontal topographic scanline ridges (top -> bottom painter occlusion!)
  const minX = -520;
  const maxX = 520;
  const minY = -360;
  const maxY = 360;
  const rows = 112;
  const stepX = 7;

  for (let r = 0; r < rows; r++) {
    const y0 = minY + (r / (rows - 1)) * (maxY - minY);
    let inSolid = false;
    let segPts: Array<[number, number, number]> = [];

    const flush = () => {
      if (segPts.length < 2) {
        segPts = [];
        return;
      }
      // 1. Opaque black occlusion ribbon under deflected ridge so rear scanlines hide naturally!
      ctx.fillStyle = "#101013";
      ctx.beginPath();
      ctx.moveTo(segPts[0][0], segPts[0][1] + 10);
      for (const [sx, sy] of segPts) ctx.lineTo(sx, sy);
      ctx.lineTo(segPts[segPts.length - 1][0], segPts[segPts.length - 1][1] + 10);
      ctx.closePath();
      ctx.fill();

      // 2. Crisp white-silver engraved contour ridge modulated by 3D lighting normal!
      let avgZ = 0;
      for (const p of segPts) avgZ += p[2];
      avgZ /= segPts.length;
      const lit = clamp01(0.32 + avgZ * 0.34 + Math.max(0, -y0 / 480) * 0.25);
      ctx.strokeStyle = `rgba(240,236,230,${lit.toFixed(2)})`;
      ctx.lineWidth = 1.05 + lit * 0.95;
      ctx.beginPath();
      segPts.forEach(([sx, sy], i) => (i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy)));
      ctx.stroke();
      segPts = [];
    };

    for (let x = minX; x <= maxX; x += stepX) {
      const z = sampleZ(x, y0);
      if (z > 0.04) {
        inSolid = true;
        segPts.push([x, y0 - z * 28, z]);
      } else if (inSolid) {
        flush();
        inSolid = false;
      }
    }
    if (inSolid) flush();
  }

  // Glossy realistic burning amber 3D eyeballs inside recessed sockets
  eyes.forEach(([ex, ey, er, lbl, conf], idx) => {
    const syOff = -sampleZ(ex, ey) * 14;
    const ey2 = ey + syOff;
    // Deep shadow socket rim
    ctx.fillStyle = "#090808";
    ctx.beginPath();
    ctx.ellipse(ex, ey2, er * 1.18, er * 1.08, 0, 0, Math.PI * 2);
    ctx.fill();

    // Multi-layer fiery glowing amber iris
    const ig = ctx.createRadialGradient(ex, ey2, er * 0.1, ex, ey2, er * (1.28 + pulse * 0.22));
    ig.addColorStop(0, "#FFF6DC");
    ig.addColorStop(0.28, "#FFBE5C");
    ig.addColorStop(0.62, C.orange);
    ig.addColorStop(0.9, "rgba(180,35,10,0.65)");
    ig.addColorStop(1, "rgba(255,40,10,0)");
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.arc(ex, ey2, er * (1.28 + pulse * 0.22), 0, Math.PI * 2);
    ctx.fill();

    // Crisp eyeball orb + radial amber iris fibers
    ctx.fillStyle = "#FFB44F";
    ctx.beginPath();
    ctx.arc(ex, ey2, er * 0.72, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(140,32,0,0.45)";
    ctx.lineWidth = 0.9;
    for (let f = 0; f < 28; f++) {
      const a = (f / 28) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(ex + Math.cos(a) * er * 0.22, ey2 + Math.sin(a) * er * 0.22);
      ctx.lineTo(ex + Math.cos(a) * er * 0.70, ey2 + Math.sin(a) * er * 0.70);
      ctx.stroke();
    }

    // Dark glossy pupil (darting softly!)
    const px = ex + Math.sin(localT * 2.5 + idx * 1.4) * er * 0.12;
    const py = ey2 + Math.cos(localT * 1.9 + idx) * er * 0.08;
    ctx.fillStyle = "#160602";
    ctx.beginPath();
    ctx.ellipse(px, py, er * 0.14, er * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp glass specular window reflection!
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.beginPath();
    ctx.ellipse(ex - er * 0.24, ey2 - er * 0.26, er * 0.17, er * 0.10, -0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + er * 0.22, ey2 + er * 0.24, er * 0.05, 0, Math.PI * 2);
    ctx.fill();

    // Thin clean targeting box + leader lines on SHINIGAMI EYES (non-overlapping!)
    if (isShinigami) {
      const box = er * 1.42;
      ctx.strokeStyle = "rgba(255,110,55,0.88)";
      ctx.lineWidth = 1.25;
      const arm = 10;
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const cx2 = ex + dx * box;
        const cy2 = ey2 + dy * box;
        ctx.beginPath();
        ctx.moveTo(cx2, cy2);
        ctx.lineTo(cx2 - dx * arm, cy2);
        ctx.moveTo(cx2, cy2);
        ctx.lineTo(cx2, cy2 - dy * arm);
        ctx.stroke();
      }
      // Clean thin leader line out to outer margin (zero overlap between labels!)
      const sideDir = idx === 1 || idx === 4 ? 1 : -1;
      const lx = ex + sideDir * (box + 76);
      const ly = ey2 + (idx === 0 ? -48 : idx === 2 ? 78 : idx === 3 ? 34 : -24);
      ctx.strokeStyle = "rgba(242,238,230,0.68)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ex + sideDir * box, ey2);
      ctx.lineTo(lx, ly);
      ctx.lineTo(lx + sideDir * 44, ly);
      ctx.stroke();
      ctx.font = `700 10.5px ${V9_FONTS.mono}`;
      ctx.fillStyle = C.fg;
      ctx.fillText(`${lbl} ${conf.toFixed(2)}`, sideDir > 0 ? lx + 2 : lx - 66, ly - 5);
    }
  });

  // Floating soft-shadow detached cream smiley mask upper-right
  const mx = isShinigami ? 285 + (localT - 3.06) * 42 : 258;
  const my = -168 - Math.sin(localT * 1.9) * 8;
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(0.10 + Math.sin(localT * 1.4) * 0.04);
  ctx.fillStyle = C.cream;
  ctx.shadowColor = "rgba(255,245,230,0.34)";
  ctx.shadowBlur = 28;
  ctx.beginPath();
  ctx.arc(0, 0, 92, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#18181A";
  ctx.beginPath();
  ctx.arc(-28, -14, 8.5, 0, Math.PI * 2);
  ctx.arc(28, -14, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#18181A";
  ctx.lineWidth = 8.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(0, 6, 44, 0.25, Math.PI - 0.25);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/* True Extended Wide Geometric Display Type (Montserrat ExtraBold / Inter)   */
/* with GENUINE transparent hollow outlines (no bleed inside strokeOnly!)     */
/* -------------------------------------------------------------------------- */
const WideText: React.FC<{
  text: string;
  size: number;
  color?: string;
  strokeOnly?: boolean;
  strokeColor?: string;
  strokeWidth?: number;
  splitPx?: number;
  stretchX?: number;
  font?: string;
  letterSpacing?: string;
  glow?: string;
  style?: React.CSSProperties;
  origin?: string;
}> = ({
  text,
  size,
  color = C.fg,
  strokeOnly = false,
  strokeColor = "rgba(242,238,230,0.82)",
  strokeWidth = 2.6,
  splitPx = 2.5,
  stretchX = 1.12,
  font = V9_FONTS.stackWide,
  letterSpacing = "-0.015em",
  glow,
  style,
  origin = "center center",
}) => {
  const base: React.CSSProperties = {
    fontFamily: font,
    fontWeight: 800,
    fontSize: size,
    lineHeight: 0.94,
    letterSpacing,
    whiteSpace: "nowrap",
    userSelect: "none",
  };
  return (
    <div style={{ position: "relative", display: "inline-block", transform: `scaleX(${stretchX})`, transformOrigin: origin, ...style }}>
      {!strokeOnly && splitPx > 0.3 && (
        <>
          <span style={{ ...base, position: "absolute", left: -splitPx, top: 0, color: C.orange, opacity: 0.36, mixBlendMode: "screen" }}>
            {text}
          </span>
          <span style={{ ...base, position: "absolute", left: splitPx, top: 0, color: C.cyan, opacity: 0.26, mixBlendMode: "screen" }}>
            {text}
          </span>
        </>
      )}
      <span
        style={{
          ...base,
          position: "relative",
          color: strokeOnly ? "transparent" : color,
          WebkitTextStroke: strokeOnly ? `${strokeWidth}px ${strokeColor}` : undefined,
          textShadow: glow,
        }}
      >
        {text}
      </span>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Root 60fps Engine (Exact frame-locked cuts to full.mp4 6.0s..36.0s)        */
/* -------------------------------------------------------------------------- */
export const PDoomMusicVideo60: React.FC<SceneModuleProps> = ({ globalFrame }) => {
  const { fps, width, height } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const t = globalFrame / Math.max(1, fps);
  const pulse = beatPulse(t);

  // Exact cut schedule mapped from ffmpeg scene detect + 4fps contact sheets (orig_t - 6.0s):
  const isUnicorn = t < 3.00;
  const isFunnel = t >= 3.00 && t < 10.62;
  const isServant = t >= 5.18 && t < 9.70;
  const isBoss = t >= 9.70 && t < 10.62;
  const isTunnel = t >= 10.62 && t < 16.95;
  const isImUpping = t >= 16.95 && t < 17.55;
  const isCreamPdoom = t >= 17.55 && t < 17.95;
  const isDarkPdoom = t >= 17.95 && t < 18.25;
  const isFutureTree = t >= 18.25 && t < 19.35;
  const isFoom = t >= 19.35 && t < 20.16;
  const isChineseRoom = t >= 20.16 && t < 22.88;
  const isShrooms = t >= 21.88 && t < 22.88;
  const isSmiley = t >= 22.88 && t < 23.92;
  const isShoggoth = t >= 23.92;
  const isShinigami = t >= 26.98;

  const isLightMode = isCreamPdoom;

  // Hard-cut micro-shake + chromatic aberration punch on every vocal cut!
  const cuts = [0, 3.0, 5.18, 9.70, 10.62, 16.52, 16.95, 17.55, 17.95, 18.25, 19.35, 20.16, 21.88, 22.88, 23.92, 26.98];
  let since = 10;
  for (const c of cuts) if (t >= c) since = Math.min(since, t - c);
  const hit = Math.exp(-since * 19);
  const camBreath = 1.0 + 0.016 * Math.sin(t * 2.15) + pulse * 0.022;
  const shakeX = hit * Math.sin(t * 230) * 18 + Math.sin(t * 3.4) * 5.5;
  const shakeY = hit * Math.cos(t * 185) * 12 + Math.cos(t * 2.7) * 4.0;
  const rgb = 1.8 + pulse * 2.2 + hit * 9.0;

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = isLightMode ? C.creamBright : C.bg;
    ctx.fillRect(0, 0, width, height);

    if (isUnicorn) {
      drawUnicornRich(ctx, width, height, t, pulse);
    } else if (isFunnel) {
      drawLossFunnelUltra(ctx, width, height, t - 3.0, pulse, isBoss);
    } else if (isTunnel) {
      drawDenseVortex(ctx, width, height, t - 10.62, pulse);
    } else if (isImUpping || isDarkPdoom) {
      drawWarmGridBackdrop(ctx, width, height, t, 0.16, 0.12, 0);
    } else if (isCreamPdoom) {
      const rg = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, width * 0.7);
      rg.addColorStop(0, "#FFFBF4");
      rg.addColorStop(1, "#ECE4D6");
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, width, height);
    } else if (isFutureTree || isFoom) {
      drawFractalAndFoom(ctx, width, height, t - 18.25, pulse);
    } else if (isChineseRoom) {
      drawChineseRoomSolid(ctx, width, height, t - 20.16, pulse);
    } else if (isSmiley) {
      drawWarmGridBackdrop(ctx, width, height, t, 0.18, 0.08, 0);
      const mp = easeOutExpo(clamp01((t - 22.88) / 0.22));
      const rad = 310 * (0.76 + mp * 0.26) + pulse * 14;
      const halo = ctx.createRadialGradient(width / 2, height / 2, rad * 0.5, width / 2, height / 2, rad * 1.55);
      halo.addColorStop(0, "rgba(242,235,224,0.98)");
      halo.addColorStop(0.55, "rgba(242,235,224,0.22)");
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, rad * 1.55, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = C.cream;
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#171719";
      ctx.beginPath();
      ctx.arc(width / 2 - rad * 0.28, height / 2 - rad * 0.08, rad * 0.075, 0, Math.PI * 2);
      ctx.arc(width / 2 + rad * 0.28, height / 2 - rad * 0.08, rad * 0.075, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#171719";
      ctx.lineWidth = rad * 0.075;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(width / 2, height / 2 + rad * 0.08, rad * 0.44, 0.24, Math.PI - 0.24);
      ctx.stroke();
    } else if (isShoggoth) {
      drawShoggothEngraved3D(ctx, width, height, t - 23.92, pulse, isShinigami);
    }

    // Fine 35mm film grain speckles (deterministic, keeps motion energy alive!)
    ctx.fillStyle = isLightMode ? "rgba(0,0,0,0.035)" : "rgba(255,248,238,0.055)";
    for (let i = 0; i < 140; i++) {
      const gx = hash(globalFrame * 19 + i * 31) * width;
      const gy = hash(globalFrame * 29 + i * 43) * height;
      ctx.fillRect(gx, gy, 2, 2);
    }
  }, [globalFrame, width, height, t, pulse, isLightMode, isUnicorn, isFunnel, isBoss, isTunnel, isImUpping, isCreamPdoom, isDarkPdoom, isFutureTree, isFoom, isChineseRoom, isSmiley, isShoggoth, isShinigami]);

  // Terminal live typing schedule (10.62s..16.52s)
  const chatFull = "ChatGPT, please don't eat me alive";
  const chatP = clamp01((t - 10.62) / 5.4);
  const chatVis = chatFull.slice(0, Math.floor(chatP * chatFull.length));

  // SERVANT smooth solid-over-hollow clip-path wipe across 5.18s..9.00s!
  const servWipePct = clamp01((t - 5.18) / 2.2) * 100;

  // Counter 0001..0032 exponential for FUTURE GOES
  const foomCounter = Math.min(4064, Math.round(Math.pow(2, clamp01((t - 18.25) / 1.1) * 12)));

  return (
    <AbsoluteFill style={{ backgroundColor: isLightMode ? C.creamBright : C.bg, overflow: "hidden" }}>
      <AbsoluteFill style={{ transform: `translate3d(${shakeX.toFixed(1)}px, ${shakeY.toFixed(1)}px, 0) scale(${(camBreath + hit * 0.036).toFixed(4)})` }}>
        <canvas ref={canvasRef} width={width} height={height} style={{ width: "100%", height: "100%", display: "block" }} />

        {/* === SHOT 1: Wide Bold Unicorn Headlines === */}
        {isUnicorn && (
          <div style={{ position: "absolute", left: 930, top: 300 }}>
            {t < 2.0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <WideText text="Your circuits" size={88} stretchX={1.06} splitPx={rgb} origin="left center" />
                <WideText text="make me" size={96} stretchX={1.06} splitPx={rgb} origin="left center" />
                <WideText text="nervous," size={108} stretchX={1.08} color={C.orange} splitPx={rgb * 1.3} glow="0 0 36px rgba(255,90,31,0.55)" origin="left center" />
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <WideText text="that's no" size={98} stretchX={1.06} splitPx={rgb} origin="left center" />
                <WideText text="surprise." size={118} font={V9_FONTS.stackEditorial} stretchX={1.0} strokeOnly strokeWidth={2.4} origin="left center" />
              </div>
            )}
          </div>
        )}

        {/* === SHOT 2A: Loss Drop Text === */}
        {isFunnel && !isServant && !isBoss && (
          <div style={{ position: "absolute", left: 112, top: 280, transform: "rotate(22deg)" }}>
            <WideText
              text={t < 4.1 ? "There was a sudden drop" : "in your training loss"}
              size={72}
              stretchX={1.04}
              color={C.orangeCore}
              splitPx={rgb}
              glow="0 0 32px rgba(255,90,31,0.55)"
            />
          </div>
        )}

        {/* === SHOT 2B: SERVANT (Wide Extended, Exact clip-path Solid over Pure Hollow!) === */}
        {isServant && (
          <AbsoluteFill style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
            <div style={{ alignSelf: "flex-start", marginLeft: 132, marginBottom: 18, fontFamily: V9_FONTS.stackMono, fontSize: 24, letterSpacing: "0.24em", color: C.fg }}>
              NOW I&apos;M YOUR <span style={{ display: "inline-block", width: 15, height: 22, backgroundColor: C.fg, verticalAlign: "middle" }} />
            </div>
            <div style={{ position: "relative", display: "inline-block", transform: "scaleX(1.22)", transformOrigin: "center center" }}>
              <WideText
                text="SERVANT"
                size={232}
                stretchX={1.0}
                strokeOnly
                strokeColor="rgba(242,238,230,0.78)"
                strokeWidth={2.6}
              />
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  clipPath: `inset(-30px ${(100 - servWipePct).toFixed(1)}% -30px -20px)`,
                }}
              >
                <WideText
                  text="SERVANT"
                  size={232}
                  stretchX={1.0}
                  color={C.fg}
                  splitPx={rgb}
                  glow="0 0 28px rgba(255,255,255,0.22)"
                />
              </div>
            </div>
          </AbsoluteFill>
        )}

        {/* === SHOT 2C: BOSS 180° Flip === */}
        {isBoss && (
          <AbsoluteFill>
            <div style={{ position: "absolute", left: 108, top: 130 }}>
              <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 22, letterSpacing: "0.24em", color: C.orange, marginBottom: 8 }}>AND YOU&apos;RE MY</div>
              <WideText text="BOSS" size={220} stretchX={1.18} splitPx={rgb * 1.3} glow="0 0 42px rgba(255,90,31,0.35)" />
            </div>
            <div style={{ position: "absolute", right: 110, bottom: 110, transform: "rotate(180deg)", opacity: 0.78 }}>
              <WideText text="SERVANT" size={140} stretchX={1.15} strokeOnly strokeColor="rgba(242,238,230,0.72)" strokeWidth={2.4} />
            </div>
          </AbsoluteFill>
        )}

        {/* === SHOT 3: Vortex ChatGPT Prompt + Side Softmax + Telemetry === */}
        {isTunnel && (
          <AbsoluteFill style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ width: 1520, position: "relative" }}>
              {/* Right side softmax dropdown */}
              <div style={{ position: "absolute", right: -18, top: -158, width: 280, padding: "12px 16px", backgroundColor: "rgba(18,16,18,0.88)", border: `1px solid ${C.orange}`, fontFamily: V9_FONTS.stackMono, fontSize: 13, color: C.muted }}>
                <div style={{ color: C.orange, marginBottom: 6 }}>p( next | context )</div>
                <div style={{ display: "flex", justifyContent: "space-between", color: C.fg }}><span>alive</span><span>0.61</span></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span>delete</span><span>0.18</span></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span>train on</span><span>0.11</span></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span>rate</span><span>0.06</span></div>
              </div>
              {/* Main clean monospace bar */}
              <div style={{ padding: "32px 44px", backgroundColor: "rgba(14,13,16,0.76)", border: `1.5px solid rgba(255,95,38,${0.65 + pulse * 0.28})`, boxShadow: "0 0 70px rgba(255,90,31,0.22)", fontFamily: V9_FONTS.stackMono }}>
                <div style={{ fontSize: 58, fontWeight: 700, color: C.fg, minHeight: 72, display: "flex", alignItems: "center" }}>
                  <span style={{ color: C.muted, marginRight: 20 }}>&gt;</span>
                  <span>{chatVis}</span>
                  <span style={{ width: 22, height: 50, backgroundColor: C.orange, marginLeft: 8, opacity: Math.floor(t * 7) % 2 === 0 ? 1 : 0.25 }} />
                </div>
              </div>
              <div style={{ marginTop: 14, display: "flex", justifyContent: "space-between", fontFamily: V9_FONTS.stackMono, fontSize: 14, letterSpacing: "0.14em", color: "rgba(242,238,230,0.68)" }}>
                <span><span style={{ color: C.orange }}>PROMPT 01</span> &nbsp; T 0.7 · top-p 0.95 · seed 0x3F</span>
                <span>P(doom) {(0.04 + chatP * 0.22).toFixed(2)} · context-dependent</span>
              </div>
            </div>
          </AbsoluteFill>
        )}

        {/* === SHOT 4A: I'M -> 3D Extruded Stacked-Shadow UPPING === */}
        {isImUpping && (
          <AbsoluteFill style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
            {t < 17.22 ? (
              <WideText text="I'M" size={420} stretchX={1.15} color={C.fg} splitPx={rgb} />
            ) : (
              <div style={{ position: "relative" }}>
                {[5, 4, 3, 2, 1].map((d) => (
                  <div key={d} style={{ position: "absolute", left: 0, top: d * 12, opacity: 0.75 - d * 0.12 }}>
                    <WideText text="UPPING" size={235} stretchX={1.18} strokeOnly strokeColor="rgba(237,234,228,0.85)" strokeWidth={2.0} />
                  </div>
                ))}
                <WideText text="UPPING" size={235} stretchX={1.18} color={C.fg} splitPx={rgb} />
              </div>
            )}
          </AbsoluteFill>
        )}

        {/* === SHOT 4B: Cream Polarity Flip P(DOOM) 0.02 === */}
        {isCreamPdoom && (
          <AbsoluteFill style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
            <WideText text="P(DOOM)" size={240} stretchX={1.14} color="rgba(20,18,16,0.28)" splitPx={0} style={{ position: "absolute" }} />
            <WideText text="0.02" size={340} stretchX={1.12} color="#111012" splitPx={0} />
          </AbsoluteFill>
        )}

        {isDarkPdoom && (
          <AbsoluteFill style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
            <WideText text="P(DOOM)" size={220} stretchX={1.18} strokeOnly strokeColor={C.fg} strokeWidth={2.5} />
          </AbsoluteFill>
        )}

        {/* === SHOT 5A: FUTURE GOES + Counter === */}
        {isFutureTree && (
          <AbsoluteFill>
            <div style={{ position: "absolute", left: 108, top: 140 }}>
              <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 22, letterSpacing: "0.24em", color: C.fg, marginBottom: 8 }}>&apos;CAUSE THE</div>
              <WideText text="FUTURE" size={118} stretchX={1.12} splitPx={rgb} />
              <div>
                <WideText text="GOES" size={118} stretchX={1.12} color={C.orange} splitPx={rgb * 1.4} glow="0 0 36px rgba(255,90,31,0.55)" />
              </div>
            </div>
            <div style={{ position: "absolute", right: 92, top: 96, fontFamily: V9_FONTS.stackMono, fontSize: 34, fontWeight: 700, color: C.orangeHot, letterSpacing: "0.14em" }}>
              {String(foomCounter).padStart(4, "0")}
            </div>
          </AbsoluteFill>
        )}

        {/* === SHOT 5B: FOOM! (Solid F + Hollow Neon Red-Orange OO + Solid M!) === */}
        {isFoom && (
          <AbsoluteFill style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 42, transform: `scale(${(0.90 + easeOutExpo((t - 19.35) / 0.22) * 0.14).toFixed(4)})` }}>
              <WideText text="F" size={295} stretchX={1.20} color={C.fg} splitPx={rgb} glow="0 0 42px rgba(255,255,255,0.28)" />
              <WideText text="OO" size={295} stretchX={1.20} strokeOnly strokeColor={C.orange} strokeWidth={11} style={{ filter: "drop-shadow(0 0 28px rgba(255,80,30,0.85))", marginLeft: 18, marginRight: 18 }} />
              <WideText text="M" size={295} stretchX={1.20} color={C.fg} splitPx={rgb} glow="0 0 42px rgba(255,255,255,0.28)" />
            </div>
            <div style={{ position: "absolute", right: 92, top: 96, fontFamily: V9_FONTS.stackMono, fontSize: 34, fontWeight: 700, color: C.orangeHot }}>
              4064
            </div>
          </AbsoluteFill>
        )}

        {/* === SHOT 6: Chinese Room (sign text rendered directly in 3D canvas; only SHROOMS uses kinetic overlay) === */}
        {isChineseRoom && isShrooms && (
          <AbsoluteFill style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ transform: `rotate(${(-10 + Math.sin(t * 10) * 3).toFixed(1)}deg)`, textAlign: "center" }}>
              <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 34, letterSpacing: "0.24em", color: C.fg, marginBottom: 8 }}>WITH A BAG OF</div>
              <WideText text="SHROOMS" size={186} stretchX={1.14} color={C.lime} splitPx={rgb * 1.6} glow="0 0 54px rgba(182,255,75,0.72)" />
            </div>
          </AbsoluteFill>
        )}

        {/* === SHOT 7: Smiley Mask ("see through the" cleanly INSIDE circle!) === */}
        {isSmiley && (
          <div style={{ position: "absolute", left: 0, right: 0, top: 368, textAlign: "center", fontFamily: V9_FONTS.stackEditorial, fontSize: 48, fontWeight: 700, color: "#1A191B", letterSpacing: "0.015em" }}>
            see through the
          </div>
        )}

        {/* === SHOT 8: SHOGGOTH'S LIES === */}
        {isShoggoth && !isShinigami && (
          <div style={{ position: "absolute", left: 108, bottom: 168, transform: "rotate(-4deg)" }}>
            <WideText text="SHOGGOTH'S" size={96} stretchX={1.14} splitPx={rgb * 1.2} />
            <div>
              <WideText text="LIES," size={146} stretchX={1.18} color={C.orange} splitPx={rgb * 1.6} glow="0 0 42px rgba(255,90,31,0.6)" />
            </div>
          </div>
        )}

        {/* === SHOT 9: SHINIGAMI EYES === */}
        {isShinigami && (
          <div style={{ position: "absolute", left: 96, top: 245, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 28, letterSpacing: "0.22em", color: C.fg }}>WITH</div>
            <div style={{ fontFamily: V9_FONTS.stackMono, fontSize: 28, letterSpacing: "0.22em", color: C.fg }}>YOUR</div>
            <WideText text="SHINIGAMI" size={82} stretchX={1.12} color={C.orange} splitPx={rgb * 1.5} glow="0 0 38px rgba(255,90,31,0.62)" origin="left center" />
            <WideText text="EYES" size={146} stretchX={1.18} color={C.fg} splitPx={rgb * 1.3} glow="0 0 36px rgba(255,255,255,0.28)" origin="left center" />
          </div>
        )}
      </AbsoluteFill>

      {/* Subtle CRT scanlines + soft vignette */}
      {!isLightMode && (
        <>
          <div style={{ position: "absolute", inset: 0, backgroundImage: "repeating-linear-gradient(to bottom, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 1px, transparent 3px)", pointerEvents: "none" }} />
          <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 58%, rgba(0,0,0,0.48) 100%)", pointerEvents: "none" }} />
        </>
      )}

      {/* Corner Crop Marks */}
      <svg width={width} height={height} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
        {[[26, 26, 1, 1], [width - 26, 26, -1, 1], [26, height - 26, 1, -1], [width - 26, height - 26, -1, -1]].map(([x, y, dx, dy], i) => (
          <g key={i} stroke={isLightMode ? "#111" : C.muted} strokeWidth={1.6} strokeOpacity={0.9}>
            <line x1={x} y1={y} x2={x + dx * 30} y2={y} />
            <line x1={x} y1={y} x2={x} y2={y + dy * 30} />
          </g>
        ))}
      </svg>

      <div style={{ position: "absolute", left: 66, top: 22, fontFamily: V9_FONTS.stackMono, fontSize: 12, letterSpacing: "0.18em", color: isLightMode ? "#222" : "rgba(242,238,230,0.72)", pointerEvents: "none" }}>
        <span style={{ color: C.orange }}>●</span> P(DOOM) V3 · 60FPS &nbsp;|&nbsp; 130.4 BPM &nbsp;|&nbsp; {pad2(Math.floor(t))}:{pad2((t % 1) * 60)}
      </div>
    </AbsoluteFill>
  );
};
