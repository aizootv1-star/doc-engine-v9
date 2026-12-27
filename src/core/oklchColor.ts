/**
 * Zero-dependency OKLab / OKLCH perceptual color interpolation with `hueless()` chroma guard.
 * Clean-room TS port of Björn Ottosson's OKLab matrices + the hueless-gray guard learned from
 * MIT `shadcn-labs/snapcn` (`registry/snap-cn-ui/core/color.ts`, Copyright (c) 2026 Sri Nath).
 *
 * Prevents off-white / gray -> blue ramps from sweeping through muddy green mid-tones.
 */

export interface Rgb01 {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface Oklch {
  L: number;
  C: number;
  H: number; // radians, NaN if hueless
  a: number;
}

const HUELESS_CHROMA = 0.02;

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  const x = clamp01(c);
  return x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
}

export function parseHex(hex: string, alpha = 1): Rgb01 {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16) / 255,
      g: parseInt(clean[1] + clean[1], 16) / 255,
      b: parseInt(clean[2] + clean[2], 16) / 255,
      a: alpha,
    };
  }
  if (clean.length === 6 || clean.length === 8) {
    return {
      r: parseInt(clean.slice(0, 2), 16) / 255,
      g: parseInt(clean.slice(2, 4), 16) / 255,
      b: parseInt(clean.slice(4, 6), 16) / 255,
      a: clean.length === 8 ? parseInt(clean.slice(6, 8), 16) / 255 : alpha,
    };
  }
  return { r: 0, g: 0, b: 0, a: alpha };
}

export function rgbToOklch(c: Rgb01): Oklch {
  const r = srgbToLinear(c.r);
  const g = srgbToLinear(c.g);
  const b = srgbToLinear(c.b);

  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const A = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const B = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  const C = Math.hypot(A, B);
  const H = C < HUELESS_CHROMA ? Number.NaN : Math.atan2(B, A);
  return { L, C, H, a: c.a };
}

export function oklchToCss(o: Oklch): string {
  const C = Math.max(0, o.C);
  const A = Number.isNaN(o.H) ? 0 : C * Math.cos(o.H);
  const B = Number.isNaN(o.H) ? 0 : C * Math.sin(o.H);

  const l_ = o.L + 0.3963377774 * A + 0.2158037573 * B;
  const m_ = o.L - 0.1055613458 * A - 0.0638541728 * B;
  const s_ = o.L - 0.0894841775 * A - 1.291485548 * B;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const rLin = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  const r = Math.round(linearToSrgb(rLin) * 255);
  const g = Math.round(linearToSrgb(gLin) * 255);
  const b = Math.round(linearToSrgb(bLin) * 255);
  if (o.a >= 0.999) {
    return `rgb(${r}, ${g}, ${b})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${clamp01(o.a).toFixed(4)})`;
}

/**
 * Shortest-arc perceptual OKLCH interpolation with `hueless()` gray/white safety guard.
 */
export function mixOklch(hexA: string, hexB: string, t: number): string {
  const k = clamp01(t);
  const a = rgbToOklch(parseHex(hexA));
  const b = rgbToOklch(parseHex(hexB));
  const L = a.L + (b.L - a.L) * k;
  const C = a.C + (b.C - a.C) * k;
  const alpha = a.a + (b.a - a.a) * k;

  let H = Number.NaN;
  if (Number.isNaN(a.H) && Number.isNaN(b.H)) {
    H = Number.NaN;
  } else if (Number.isNaN(a.H)) {
    H = b.H;
  } else if (Number.isNaN(b.H)) {
    H = a.H;
  } else {
    let dh = b.H - a.H;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    H = a.H + dh * k;
  }
  return oklchToCss({ L, C, H, a: alpha });
}

export function withHexAlpha(hex: string, alpha: number): string {
  const c = parseHex(hex, alpha);
  return `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${clamp01(alpha).toFixed(4)})`;
}
