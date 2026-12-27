import { mixOklch, oklchToCss, parseHex, rgbToOklch, withHexAlpha } from "../../../src/core/oklchColor";
export { mixOklch, rgbToOklch };
export function parseColor(hex: string, alpha = 1) {
  const c = parseHex(hex, alpha);
  return { ...c, alpha: c.a };
}
export const oklchToRgb = oklchToCss;
export const toCss = oklchToCss;
export const withAlpha = withHexAlpha;
