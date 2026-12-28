// Some scenes paint their panels, desks and cases with fixed grays that were mixed for the lime and the white look.
// In every other look these grays take the hue of the look itself. Colors with a real hue of their own stay as they are.
const lin = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, gam = v => Math.round(255 * Math.max(0, Math.min(1, v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055)));
export function toLCH(hex) {
  const h = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, c => c + c) : hex, [r, g, b] = [1, 3, 5].map(i => lin(parseInt(h.slice(i, i + 2), 16)));
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, B = .0259040371 * l + .7827717662 * m - .808675766 * s;
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, Math.hypot(A, B), (Math.atan2(B, A) * 180 / Math.PI + 360) % 360];
}
export function toHex([L, C, H]) {
  const a = C * Math.cos(H * Math.PI / 180), b = C * Math.sin(H * Math.PI / 180), l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  return '#' + [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s].map(v => gam(v).toString(16).padStart(2, '0')).join('');
}
export function toneFor(theme, keep = new Set()) {
  if (!theme || ['pitch-neon-lime', 'frosted-white'].includes(theme.id)) return text => text;
  const dark = theme.mode === 'dark', [, bC, bH] = toLCH(dark ? theme.surface : theme.bg), [iL, iC, iH] = toLCH(theme.canvasInk), mix = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
  const one = hex => {
    const [L, C, H] = toLCH(hex);
    if (L < .09 || L > .985) return hex;
    // Navy cases and plates of the white look follow the ink of a light look.
    if (!dark && L < .5 && C < .1 && H > 225 && H < 285) return toHex([L < .34 ? mix(iL, L, .6) : L, Math.min(C, iC * (L < .34 ? 1 : .8)), iH]);
    if (C > .036 || (L > .84 && H > 55 && H < 115 && C > .004)) return hex;
    // Strong in the dark, a breath of color in the light grays.
    const c = dark ? Math.min(bC, mix(.075, .012, (L - .3) / .6)) : L > .8 ? Math.min(bC, .02) : Math.min(iC, .022);
    return toHex([L, c, dark || L > .8 ? bH : iH]);
  };
  const seen = new Map();
  return text => String(text ?? '').replace(/#(?:[0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-z_-])/gi, h => { if (keep.has(h.slice(1))) return h; const k = h.toLowerCase(); if (!seen.has(k)) seen.set(k, one(k)); return seen.get(k); });
}
