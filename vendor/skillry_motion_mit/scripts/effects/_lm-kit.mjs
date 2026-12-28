// LaunchMotion-grade visual design system kit for Skillry Motion (`bs-motion`).
// Core craft pillars extracted directly from LaunchMotion:
// 1. Crisp upright geometric Inter typography (zero slanted Smiley Sans on UI/numbers/English).
// 2. VisionOS-style liquid glass panels with inner top specular highlight & feather-light layered shadows.
// 3. Monochromatic tonal accent ramp (5 shades of --accent + crisp neutrals; zero rainbow soup).
// 4. Precision 1.8–2.0px Lucide vector icons inside soft squircles or glossy 3D jewel badges.
// 5. Sculpted anodized titanium / obsidian hardware bezels & tactile macOS cursor choreography.
// 6. Full 16-style surface luminance awareness (light, dark, mixed, and ink-border themes).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { esc, slotMedia } from './_visual-kit.mjs';
export { esc, slotMedia };

const __lmDir = path.dirname(fileURLToPath(import.meta.url));
const BRAND_DIR_CANDIDATES = [
  path.join(__lmDir, 'assets', 'brand-icons'),
  path.join(__lmDir, '..', 'assets', 'brand-icons'),
  path.join(__lmDir, '..', '..', 'assets', 'brand-icons'),
];
const BRAND_DIR = BRAND_DIR_CANDIDATES.find(d => fs.existsSync(d)) || BRAND_DIR_CANDIDATES[0];
const BRAND_CACHE = new Map();
let brandSeq = 0;

// Parse #rgb, #rrggbb, rgb(...), rgba(...) into [r, g, b] in 0..255.
export function parseCssColor(color) {
  const s = String(color || '').trim().toLowerCase();
  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const h = hex[1];
    if (h.length === 3) {
      return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
    }
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgb = s.match(/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)/);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return null;
}

// WCAG 2.1 relative luminance in 0..1 (null if unparseable).
export function relativeLuminance(color) {
  const rgb = parseCssColor(color);
  if (!rgb) return null;
  const lin = rgb.map(v => {
    const c = Math.max(0, Math.min(255, v)) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

// Threshold 0.45 cleanly separates all 16 styles' canvases & surfaces:
// Light canvases: 01 (0.94), 04 (1.0), 06 (0.86), 12 (0.86), 14 (0.67).
// Dark/saturated canvases: 02/03/05/07/08/09/10/11/13/15 (<=0.08), 16 terracotta (0.34, light canvasInk).
// Dark surfaces: 02/03/07/09/10/11/14/15 (<=0.03); light surfaces: 01/04/05/06/08/12/13/16 (>=0.75).
export function isDarkColor(color, threshold = 0.45) {
  const lum = relativeLuminance(color);
  return lum === null ? false : lum < threshold;
}

export function contrastRatio(c1, c2) {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  if (l1 === null || l2 === null) return null;
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

export function isDarkSurfaceTheme(theme) {
  if (!theme) return false;
  if (theme.surface) {
    const lum = relativeLuminance(theme.surface);
    if (lum !== null) return lum < 0.45;
  }
  return theme.mode === 'dark' ;
}

function readBrandSvg(file) {
  if (BRAND_CACHE.has(file)) return BRAND_CACHE.get(file);
  if(!/^[a-z0-9_.-]+\.svg$/i.test(file)||file.includes('..'))return '';
  const full = path.join(BRAND_DIR, file);
  const raw = fs.existsSync(full) ? fs.readFileSync(full, 'utf8').trim() : '';
  BRAND_CACHE.set(file, raw);
  return raw;
}

// Inline crisp LobeHub / real product SVG logo with automatic dark/light surface adaptation & gradient ID scoping.
export function lmBrand(name, { size = 28, theme = null, onAccent = false, color = '' } = {}) {
  const isDarkSurface = isDarkSurfaceTheme(theme);
  const base = String(name || '').replace(/\.svg$/i, '');
  let file = `${base}.svg`;

  if (onAccent) {
    const mono = base.replace(/-color$/i, '');
    if (readBrandSvg(`${mono}.svg`)) file = `${mono}.svg`;
  } else if (isDarkSurface && !base.endsWith('-color') && !base.endsWith('-white')) {
    if (readBrandSvg(`${base}-white.svg`)) file = `${base}-white.svg`;
  }

  let svg = readBrandSvg(file);
  if (!svg && !base.endsWith('-color')) svg = readBrandSvg(`${base}-color.svg`);
  if (!svg) return lmIcon('sparkle', { size, stroke: color || 'currentColor', sw: 2 });

  const isColor = file.endsWith('-color.svg');
  // Scope internal gradient/clip IDs so multiple brand SVGs never collide
  const uid = `lb${++brandSeq}_`;
  svg = svg
    .replace(/\bid="([^"]+)"/g, (_, id) => `id="${uid}${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${uid}${id})`)
    .replace(/xlink:href="#([^"]+)"/g, (_, id) => `xlink:href="#${uid}${id}"`)
    .replace(/href="#([^"]+)"/g, (_, id) => `href="#${uid}${id}"`);

  // Ensure crisp explicit pixel sizing & adaptive currentColor fill on monochrome logos
  svg = svg.replace(/<svg\b([^>]*)>/, (_, attrs) => {
    let a = attrs
      .replace(/\bwidth="[^"]*"/g, '')
      .replace(/\bheight="[^"]*"/g, '')
      .replace(/\bstyle="[^"]*"/g, '');
    if (!isColor) {
      a = a.replace(/\bfill="(?:#0B1220|#000000|#000|#111111|#111)"/gi, 'fill="currentColor"');
      if (!/\bfill=/.test(a)) a += ' fill="currentColor"';
    }
    const cStyle = onAccent
      ? 'color:var(--accent-ink);'
      : color
        ? `color:${color};`
        : (!isColor ? `color:${isDarkSurface ? '#ffffff' : 'var(--ink)'};` : '');
    return `<svg${a} width="${size}" height="${size}" style="display:block;flex:none;${cStyle}">`;
  });

  if (onAccent) {
    svg = svg.replace(/\bfill="(?!none)[^"]*"/gi, 'fill="currentColor"');
  } else if (!isColor) {
    svg = svg.replace(/\bfill="(?:#0B1220|#000000|#000|#111111|#111)"/gi, 'fill="currentColor"');
  }
  return svg;
}

export const LM_ICONS = {
  sparkle: '<path d="M12 3l1.9 5.8 5.8 1.9-5.8 1.9L12 18.4l-1.9-5.8L4.3 10.7l5.8-1.9z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  rocket: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
  globe: '<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19"/><path d="M12 2.5a14.5 14.5 0 0 1 0 19 14.5 14.5 0 0 1 0-19"/>',
  message: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>',
  chart: '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/>',
  pulse: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  book: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
  play: '<polygon points="6 4 20 12 6 20 6 4"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="0.8"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  gpu: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="9" cy="12" r="2.8"/><path d="M15 9.5h3.5M15 14.5h3.5M6.5 18v2.5M11.5 18v2.5"/>',
  ram: '<rect x="2.5" y="7" width="19" height="8.5" rx="2"/><path d="M6.5 10v2.5M10 10v2.5M14 10v2.5M17.5 10v2.5M5.5 15.5v2.5M9.5 15.5v2.5M14.5 15.5v2.5M18.5 15.5v2.5"/>',
  disk: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><circle cx="12" cy="10.5" r="3.2"/><path d="M8 17h8"/>',
  mic: '<rect x="9" y="2.5" width="6" height="11" rx="3"/><path d="M5.5 10.5a6.5 6.5 0 0 0 13 0"/><path d="M12 17v4M8.5 21h7"/>',
  map: '<path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z"/><path d="M9 4v13.5M15 6.5V20"/>',
  pin: '<path d="M12 21s-6.5-5.8-6.5-11a6.5 6.5 0 1 1 13 0c0 5.2-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/>',
  cloud: '<path d="M17.5 19H7a4.5 4.5 0 0 1-.5-8.97A6 6 0 0 1 18.2 9a4 4 0 0 1-.7 10z"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
};

export function lmIcon(name, { size = 24, stroke = 'currentColor', sw = 2 } = {}) {
  const path = LM_ICONS[name] || LM_ICONS.sparkle;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

export function lmCursor(id = 'lm-cursor') {
  return `<svg id="${id}" class="lm-cursor" viewBox="0 0 44 52" aria-hidden="true"><path d="M4 3 L39 27 Q42 29.5 38.5 30.5 L25 33 L32 47 Q33 49.5 30.5 50.5 L27 52 Q24.5 53 23.5 50.5 L17 36.5 L7.5 45 Q4.5 47.5 4 43.5 Z" fill="#121214" stroke="#ffffff" stroke-width="2.4" stroke-linejoin="round"/></svg>`;
}

export function lmEyebrow(iconName, label, id = 'lm-eyebrow') {
  return `<div id="${id}" class="lm-pill"><span class="lm-jewel">${lmIcon(iconName, { size: 18, stroke: 'var(--accent-ink)', sw: 2.3 })}</span><span class="lm-pill-txt">${esc(label)}</span></div>`;
}

export function lmWords(text, { cls = 'lm-w', accentLast = 0 } = {}) {
  const parts = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  const cut = accentLast > 0 ? Math.max(0, parts.length - accentLast) : parts.length;
  return parts.map((w, i) => `<span class="${cls}${i >= cut ? ' lm-acc' : ''}">${esc(w)}</span>`).join(' ');
}

// Compute all LaunchMotion CSS custom properties for one style (used by both lmCSS and 16-style demo-player switching).
export function lmStyleVars(theme = {}) {
  const isDarkSurface = isDarkSurfaceTheme(theme);
  const isDarkCanvas = theme?.bg ? isDarkColor(theme.bg) : isDarkSurface;
  const isInk = theme?.surfaceMode === 'ink-border';
  const isPureBw = isInk && theme?.id === 'pure-bw';
  const isFrosted = !isDarkSurface && !isInk && (!theme?.id || theme.id === 'frosted-white');
  const isBrightAccentOnLight = !isDarkSurface && !isPureBw && Boolean(theme?.accent) && !isDarkColor(theme.accent);

  // Canvas-level accent legibility guard for mixed dark/mid-tone canvases:
  // - Dark canvases (bgLum < 0.15) with dark accents (08 #047857, 13 #b91c1c): lift to bright readable tint.
  // - Mid-tone canvases (0.15 <= bgLum <= 0.50, e.g. 16 terracotta #c49570) with low-CR mid accents (#0d9488): deepen to crisp pine-teal ink (>5:1 CR).
  const bgLum = theme?.bg ? relativeLuminance(theme.bg) : null;
  const accLum = theme?.accent ? relativeLuminance(theme.accent) : null;
  const canvasAccCR = (bgLum !== null && accLum !== null) ? contrastRatio(theme.bg, theme.accent) : null;
  const canvasAccExpr = (bgLum !== null && accLum !== null && bgLum < 0.15 && accLum < 0.20)
    ? 'color-mix(in srgb, var(--accent) 44%, #ffffff)'
    : (bgLum !== null && bgLum >= 0.15 && bgLum <= 0.50 && canvasAccCR !== null && canvasAccCR < 3.0)
      ? 'color-mix(in srgb, var(--accent) 26%, #14100d)'
      : 'var(--accent)';

  // Tonal ramp derived purely from var(--accent) — zero rainbow clashes!
  const rampVars = isDarkSurface
    ? `
  --lm-t1: var(--accent);
  --lm-t2: color-mix(in srgb, var(--accent) 78%, #ffffff);
  --lm-t3: color-mix(in srgb, var(--accent) 56%, #94a3b8);
  --lm-t4: color-mix(in srgb, var(--accent) 34%, #64748b);
  --lm-t5: rgba(255,255,255,0.22);
  --lm-soft: color-mix(in srgb, var(--accent) 16%, transparent);
  --lm-soft-ink: color-mix(in srgb, var(--accent) 88%, #ffffff);
  --lm-deep: var(--accent);
  --lm-canvas-acc: ${canvasAccExpr};
  --lm-card-acc: var(--accent);`
    : isPureBw
      ? `
  --lm-t1: #0a0a0a;
  --lm-t2: #262626;
  --lm-t3: #525252;
  --lm-t4: #8a8a8a;
  --lm-t5: #d4d4d4;
  --lm-soft: #f2f2f3;
  --lm-soft-ink: #0a0a0a;
  --lm-deep: #0a0a0a;
  --lm-canvas-acc: #0a0a0a;
  --lm-card-acc: #0a0a0a;`
      : isInk
        ? `
  --lm-t1: color-mix(in srgb, var(--accent) 84%, var(--ink));
  --lm-t2: var(--accent);
  --lm-t3: color-mix(in srgb, var(--accent) 64%, var(--surface));
  --lm-t4: color-mix(in srgb, var(--accent) 36%, var(--surface));
  --lm-t5: color-mix(in srgb, var(--accent) 16%, var(--surface));
  --lm-soft: color-mix(in srgb, var(--accent) 13%, var(--surface));
  --lm-soft-ink: color-mix(in srgb, var(--accent) 82%, var(--ink));
  --lm-deep: color-mix(in srgb, var(--accent) 84%, var(--ink));
  --lm-canvas-acc: ${canvasAccExpr};
  --lm-card-acc: var(--accent);`
        : isBrightAccentOnLight
          ? `
  --lm-t1: color-mix(in srgb, var(--accent) 42%, var(--ink));
  --lm-t2: color-mix(in srgb, var(--accent) 72%, var(--ink));
  --lm-t3: color-mix(in srgb, var(--accent) 76%, var(--surface));
  --lm-t4: color-mix(in srgb, var(--accent) 44%, var(--surface));
  --lm-t5: color-mix(in srgb, var(--accent) 20%, var(--surface));
  --lm-soft: color-mix(in srgb, var(--accent) 24%, var(--surface));
  --lm-soft-ink: var(--ink);
  --lm-deep: color-mix(in srgb, var(--accent) 38%, var(--ink));
  --lm-canvas-acc: ${canvasAccExpr};
  --lm-card-acc: color-mix(in srgb, var(--accent) 38%, var(--ink));`
          : isFrosted
            ? `
  --lm-t1: color-mix(in srgb, var(--accent) 82%, #000000);
  --lm-t2: var(--accent);
  --lm-t3: color-mix(in srgb, var(--accent) 64%, #ffffff);
  --lm-t4: color-mix(in srgb, var(--accent) 36%, #ffffff);
  --lm-t5: color-mix(in srgb, var(--accent) 16%, #ffffff);
  --lm-soft: color-mix(in srgb, var(--accent) 11%, #ffffff);
  --lm-soft-ink: color-mix(in srgb, var(--accent) 82%, #000000);
  --lm-deep: color-mix(in srgb, var(--accent) 82%, #000000);
  --lm-canvas-acc: ${canvasAccExpr};
  --lm-card-acc: var(--accent);`
            : `
  --lm-t1: color-mix(in srgb, var(--accent) 82%, var(--ink));
  --lm-t2: var(--accent);
  --lm-t3: color-mix(in srgb, var(--accent) 64%, var(--surface));
  --lm-t4: color-mix(in srgb, var(--accent) 36%, var(--surface));
  --lm-t5: color-mix(in srgb, var(--accent) 16%, var(--surface));
  --lm-soft: color-mix(in srgb, var(--accent) 12%, var(--surface));
  --lm-soft-ink: color-mix(in srgb, var(--accent) 82%, var(--ink));
  --lm-deep: color-mix(in srgb, var(--accent) 82%, var(--ink));
  --lm-canvas-acc: ${canvasAccExpr};
  --lm-card-acc: var(--accent);`;

  const surfaceVars = isFrosted
    ? `
  --lm-panel-bg: rgba(255,255,255,0.82);
  --lm-panel-sub-bg: rgba(248,250,253,0.72);
  --lm-panel-border: 0;
  --lm-panel-radius: 30px;
  --lm-panel-shadow: inset 0 0 0 1px rgba(255,255,255,0.78), inset 0 1px 0 rgba(255,255,255,1), 0 1px 2px rgba(15,23,42,0.04), 0 28px 68px -28px rgba(15,23,42,0.20), 0 56px 120px -54px color-mix(in srgb, var(--accent) 20%, transparent);
  --lm-card-bg: rgba(255,255,255,0.86);
  --lm-card-radius: 24px;
  --lm-card-shadow: inset 0 0 0 1px rgba(255,255,255,0.85), inset 0 1px 0 rgba(255,255,255,1), 0 1px 2px rgba(15,23,42,0.04), 0 20px 48px -24px rgba(15,23,42,0.16);
  --lm-line: rgba(15,23,42,0.075);
  --lm-ib-bg: #F3F5F8;
  --lm-ib-ink: #334155;
  --lm-ib-border: 0;
  --lm-muted: #64748B;
  --lm-faint: #94A3B8;
  --lm-pill-bg:var(--surface-2);
  --lm-pill-border: 0;
  --lm-pill-shadow: inset 0 1px 0 rgba(255,255,255,1), inset 0 -1px 0 rgba(255,255,255,0.4), 0 1px 2px rgba(15,23,42,0.04), 0 14px 32px -14px rgba(15,23,42,0.16);
  --lm-logo-bg: #ffffff;
  --lm-logo-border: 1px solid rgba(15,23,42,0.08);
  --lm-logo-shadow: 0 2px 8px -4px rgba(15,23,42,0.12), inset 0 1px 0 rgba(255,255,255,1);
  --lm-blur: 36px;`
    : isDarkSurface
      ? `
  --lm-panel-bg: color-mix(in srgb, var(--surface) 88%, transparent);
  --lm-panel-sub-bg: color-mix(in srgb, var(--surface-2, var(--surface)) 72%, rgba(255,255,255,0.04));
  --lm-panel-border: 1px solid color-mix(in srgb, var(--glass-border, rgba(255,255,255,0.14)) 42%, rgba(255,255,255,0.12));
  --lm-panel-radius: 30px;
  --lm-panel-shadow: inset 0 1px 0 rgba(255,255,255,0.16), ${isDarkCanvas ? '0 34px 86px -24px rgba(0,0,0,0.78)' : '0 28px 66px -20px rgba(15,23,42,0.44)'}, 0 48px 110px -56px color-mix(in srgb, var(--accent) 24%, transparent);
  --lm-card-bg: color-mix(in srgb, var(--surface-2, var(--surface)) 90%, transparent);
  --lm-card-radius: 24px;
  --lm-card-shadow: inset 0 1px 0 rgba(255,255,255,0.14), ${isDarkCanvas ? '0 22px 54px -22px rgba(0,0,0,0.68)' : '0 20px 48px -20px rgba(15,23,42,0.38)'};
  --lm-line: rgba(255,255,255,0.10);
  --lm-ib-bg: rgba(255,255,255,0.08);
  --lm-ib-ink: rgba(255,255,255,0.86);
  --lm-ib-border: 1px solid rgba(255,255,255,0.09);
  --lm-muted: var(--muted);
  --lm-faint: color-mix(in srgb, var(--muted) 72%, var(--surface));
  --lm-pill-bg:var(--surface-2);
  --lm-pill-border: 1px solid rgba(255,255,255,0.16);
  --lm-pill-shadow: inset 0 1px 0 rgba(255,255,255,0.20), ${isDarkCanvas ? '0 16px 36px -14px rgba(0,0,0,0.65)' : '0 16px 36px -14px rgba(15,23,42,0.36)'};
  --lm-logo-bg: rgba(255,255,255,0.09);
  --lm-logo-border: 1px solid rgba(255,255,255,0.14);
  --lm-logo-shadow: inset 0 1px 0 rgba(255,255,255,0.14);
  --lm-blur: 28px;`
      : isInk
        ? `
  --lm-panel-bg: var(--surface);
  --lm-panel-sub-bg: var(--surface-2, var(--surface));
  --lm-panel-border: 2px solid var(--ink);
  --lm-panel-radius: 18px;
  --lm-panel-shadow: 8px 8px 0px var(--ink);
  --lm-card-bg: var(--surface);
  --lm-card-radius: 16px;
  --lm-card-shadow: 5px 5px 0px var(--ink);
  --lm-line: color-mix(in srgb, var(--ink) 14%, transparent);
  --lm-ib-bg: var(--surface-2, #f3f3f4);
  --lm-ib-ink: var(--ink);
  --lm-ib-border: 1.5px solid var(--ink);
  --lm-muted: var(--muted);
  --lm-faint: color-mix(in srgb, var(--muted) 72%, var(--surface));
  --lm-pill-bg: var(--surface);
  --lm-pill-border: 2px solid var(--ink);
  --lm-pill-shadow: 4px 4px 0px var(--ink);
  --lm-logo-bg: var(--surface);
  --lm-logo-border: 1.5px solid var(--ink);
  --lm-logo-shadow: none;
  --lm-blur: 0px;`
        : `
  --lm-panel-bg: color-mix(in srgb, var(--surface) 90%, transparent);
  --lm-panel-sub-bg: color-mix(in srgb, var(--surface-2, var(--surface)) 86%, transparent);
  --lm-panel-border: 1px solid color-mix(in srgb, var(--glass-border, rgba(15,23,42,0.14)) 55%, rgba(255,255,255,0.65));
  --lm-panel-radius: 30px;
  --lm-panel-shadow: inset 0 1px 0 var(--glass-hi, rgba(255,255,255,0.85)), 0 1px 2px rgba(15,23,42,0.06), 0 28px 68px -26px ${isDarkCanvas ? 'rgba(0,0,0,0.44)' : 'rgba(15,23,42,0.20)'}, 0 54px 116px -54px color-mix(in srgb, var(--accent) 20%, transparent);
  --lm-card-bg: color-mix(in srgb, var(--surface) 92%, transparent);
  --lm-card-radius: 24px;
  --lm-card-shadow: inset 0 1px 0 var(--glass-hi, rgba(255,255,255,0.85)), 0 1px 2px rgba(15,23,42,0.05), 0 20px 48px -22px ${isDarkCanvas ? 'rgba(0,0,0,0.36)' : 'rgba(15,23,42,0.16)'};
  --lm-line: color-mix(in srgb, var(--ink) 11%, transparent);
  --lm-ib-bg: color-mix(in srgb, var(--surface-2, var(--surface)) 86%, var(--ink) 6%);
  --lm-ib-ink: var(--ink);
  --lm-ib-border: 1px solid color-mix(in srgb, var(--ink) 10%, transparent);
  --lm-muted: var(--muted);
  --lm-faint: color-mix(in srgb, var(--muted) 72%, var(--surface));
  --lm-pill-bg:var(--surface-2);
  --lm-pill-border: 1px solid color-mix(in srgb, var(--glass-border, rgba(15,23,42,0.14)) 55%, rgba(255,255,255,0.65));
  --lm-pill-shadow: inset 0 1px 0 var(--glass-hi, rgba(255,255,255,0.85)), 0 1px 2px rgba(15,23,42,0.06), 0 14px 32px -14px ${isDarkCanvas ? 'rgba(0,0,0,0.34)' : 'rgba(15,23,42,0.16)'};
  --lm-logo-bg: color-mix(in srgb, var(--surface) 88%, #ffffff);
  --lm-logo-border: 1px solid color-mix(in srgb, var(--ink) 10%, transparent);
  --lm-logo-shadow: 0 2px 8px -4px rgba(15,23,42,0.12), inset 0 1px 0 rgba(255,255,255,0.9);
  --lm-blur: var(--blur, 16px);`;

  return `${rampVars}${surfaceVars}`;
}

// Per-style CSS override blocks for interactive 16-style live switching in demo-1.html.
export function allLmStylesCSSRules(stylesList = []) {
  return stylesList.map(s => {
    const isDarkSurface = isDarkSurfaceTheme(s);
    const isInk = s.surfaceMode === 'ink-border';
    const isGlass = !isDarkSurface && !isInk;
    const inkHide = isInk
      ? `\n[data-style="${s.id}"] .db-ambient,[data-style="${s.id}"] .nf-ambient,[data-style="${s.id}"] .kq-ambient,[data-style="${s.id}"] .dp-bloom,[data-style="${s.id}"] .bg-hero-glow{display:none !important;}`
      : '';
    const rimHide = !isGlass
      ? `\n[data-style="${s.id}"] .lm-pill::after,[data-style="${s.id}"] .lm-cta::after{display:none !important;}`
      : '';
    return `[data-style="${s.id}"] .lm-root{${lmStyleVars(s)}\n}${inkHide}${rimHide}`;
  }).join('\n');
}

export function lmCSS(theme = {}) {
  const isDarkSurface = isDarkSurfaceTheme(theme);
  const isInk = theme?.surfaceMode === 'ink-border';
  const isGlass = !isDarkSurface && !isInk;

  return `
.lm-root{
  ${lmStyleVars(theme)}
  font-family:"Inter",-apple-system,BlinkMacSystemFont,"PingFang SC","Noto Sans SC",sans-serif;
  color:var(--canvas-ink);
  -webkit-font-smoothing:antialiased;
  font-synthesis:none;
}
.lm-root .display,.lm-h1,.lm-num{
  font-family:"Inter",-apple-system,BlinkMacSystemFont,"PingFang SC","Noto Sans SC",sans-serif !important;
  font-style:normal !important;
  font-weight:var(--display-weight,760) !important;
  letter-spacing:var(--tracking,-.04em) !important;
}
.lm-num{font-variant-numeric:tabular-nums;}
.lm-w{display:inline-block;}
.lm-acc{color:var(--lm-canvas-acc,var(--accent));}
.lm-panel .lm-acc,.lm-card .lm-acc{color:var(--lm-card-acc,var(--accent));}
${isInk ? '.db-ambient,.nf-ambient,.kq-ambient,.dp-bloom,.bg-hero-glow{display:none !important;}' : ''}

/* Specular Liquid Glass Panel */
.lm-panel{
  position:relative;
  border-radius:var(--lm-panel-radius,30px);
  background:var(--lm-panel-bg);
  -webkit-backdrop-filter:blur(var(--lm-blur)) saturate(170%);
  backdrop-filter:blur(var(--lm-blur)) saturate(170%);
  border:var(--lm-panel-border);
  box-shadow:var(--lm-panel-shadow);
  color:var(--ink);
  overflow:hidden;
}
.lm-card{
  position:relative;
  border-radius:var(--lm-card-radius,24px);
  background:var(--lm-card-bg);
  -webkit-backdrop-filter:blur(var(--lm-blur)) saturate(170%);
  backdrop-filter:blur(var(--lm-blur)) saturate(170%);
  border:var(--lm-panel-border);
  box-shadow:var(--lm-card-shadow);
  color:var(--ink);
}
${isGlass ? `
.lm-pill::after,.lm-cta::after{
  content:'';position:absolute;inset:0;border-radius:inherit;padding:1.5px;pointer-events:none;
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  -webkit-mask-composite:xor;mask-composite:exclude;
  background:linear-gradient(140deg,rgba(255,255,255,0.95),rgba(255,255,255,0.28) 38%,rgba(255,255,255,0.08) 62%,rgba(255,255,255,0.75));
}
` : ''}

/* Floating Specular Eyebrow Pill */
.lm-pill{
  position:relative;display:inline-flex;align-items:center;gap:12px;
  height:52px;padding:0 22px 0 11px;border-radius:999px;
  background:var(--lm-pill-bg);
  -webkit-backdrop-filter:blur(26px) saturate(185%);backdrop-filter:blur(26px) saturate(185%);
  border:var(--lm-pill-border);
  box-shadow:var(--lm-pill-shadow);
  color:var(--ink);font-size:22px;font-weight:600;letter-spacing:-0.015em;white-space:nowrap;
}

/* Glossy 3D App Jewel Icon */
.lm-jewel{
  width:32px;height:32px;border-radius:10px;flex:none;
  display:inline-flex;align-items:center;justify-content:center;
  background:linear-gradient(145deg,color-mix(in srgb,var(--accent) 52%,#ffffff),var(--accent) 52%,color-mix(in srgb,var(--accent) 76%,#000000));
  box-shadow:inset 0 1px 0 rgba(255,255,255,0.42),0 6px 14px -6px color-mix(in srgb,var(--accent) 65%,transparent);
}

/* Luminous Specular Primary CTA Pill */
.lm-cta{
  position:relative;display:inline-flex;align-items:center;justify-content:center;gap:11px;
  height:60px;padding:0 28px;border-radius:999px;
  background:radial-gradient(120% 80% at 20% 0%,rgba(255,255,255,0.30),transparent 55%),var(--accent);
  color:var(--accent-ink);font-size:23px;font-weight:600;letter-spacing:-0.015em;white-space:nowrap;
  box-shadow:inset 0 1px 0 rgba(255,255,255,0.42),inset 0 -1px 0 rgba(0,0,0,0.14),0 14px 30px -12px color-mix(in srgb,var(--accent) 68%,transparent);
}

/* Soft Neutral / Tinted Squircle Icon Box */
.lm-ib{
  width:52px;height:52px;border-radius:15px;flex:none;
  display:inline-flex;align-items:center;justify-content:center;
  background:var(--lm-ib-bg);color:var(--lm-ib-ink);
  border:var(--lm-ib-border);
}
.lm-ib.is-acc{
  background:var(--lm-soft);color:var(--lm-soft-ink);
}

/* Clean Logo Tile for LobeHub / Product Brand Marks */
.lm-logo-box{
  width:52px;height:52px;border-radius:15px;flex:none;
  display:inline-flex;align-items:center;justify-content:center;
  background:var(--lm-logo-bg);
  border:var(--lm-logo-border);
  box-shadow:var(--lm-logo-shadow);
}

/* Authentic macOS Pointer Cursor */
.lm-cursor{
  position:absolute;width:44px;height:52px;pointer-events:none;z-index:40;
  transform-origin:6px 4px;
  filter:drop-shadow(0 8px 14px rgba(15,23,42,0.32));
}

/* Sculpted Anodized Hardware Phone */
.lm-phone{
  position:relative;border-radius:56px;padding:11px;
  background:linear-gradient(155deg,#343740,#17181D 44%,#0B0C0F);
  border:1px solid rgba(255,255,255,0.16);
  box-shadow:inset 0 1px 0 rgba(255,255,255,0.22),0 48px 100px -32px rgba(15,23,42,0.52),0 0 0 1px rgba(0,0,0,0.42);
}
.lm-phone.is-titanium{
  background:linear-gradient(155deg,#F2F3F6,#B7BCC5 46%,#707580);
  border-color:rgba(255,255,255,0.68);
  box-shadow:inset 0 1px 0 rgba(255,255,255,0.85),0 48px 100px -32px rgba(15,23,42,0.38),0 0 0 1px rgba(15,23,42,0.14);
}
.lm-phone-scr{
  position:relative;width:100%;height:100%;border-radius:46px;
  background:#090A0D;overflow:hidden;isolation:isolate;
}
.lm-island{
  position:absolute;left:50%;top:14px;width:88px;height:24px;margin-left:-44px;
  border-radius:999px;background:#000000;z-index:10;
  box-shadow:inset 0 0 0 1px rgba(255,255,255,0.06);
}
`;
}
