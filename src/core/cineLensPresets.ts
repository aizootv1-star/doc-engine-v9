/**
 * Cinema Prime Lens Presets (adapted from Apache-2.0 `dsh-montagex` director optics).
 * Converts Super-35 / Full-Frame prime focal lengths into exact Three.js vertical FOV degrees.
 */

export type CineLensComboId = "s35-24" | "s35-35" | "s35-50" | "s35-85" | "ff-24" | "ff-50" | "ff-85";

interface LensSpec {
  sensorHeightMm: number;
  focalLengthMm: number;
  label: string;
}

const LENS_SPECS: Record<CineLensComboId, LensSpec> = {
  "s35-24": { sensorHeightMm: 13.86, focalLengthMm: 24, label: "Super 35 24mm Wide Doc" },
  "s35-35": { sensorHeightMm: 13.86, focalLengthMm: 35, label: "Super 35 35mm Classic" },
  "s35-50": { sensorHeightMm: 13.86, focalLengthMm: 50, label: "Super 35 50mm Hero" },
  "s35-85": { sensorHeightMm: 13.86, focalLengthMm: 85, label: "Super 35 85mm Macro Forensic" },
  "ff-24": { sensorHeightMm: 24.0, focalLengthMm: 24, label: "Full-Frame 24mm Vista" },
  "ff-50": { sensorHeightMm: 24.0, focalLengthMm: 50, label: "Full-Frame 50mm Portrait" },
  "ff-85": { sensorHeightMm: 24.0, focalLengthMm: 85, label: "Full-Frame 85mm Tight" },
};

export function verticalFovFromLensCombo(combo?: CineLensComboId | string, fallbackFov = 38): number {
  if (!combo || !(combo in LENS_SPECS)) return fallbackFov;
  const spec = LENS_SPECS[combo as CineLensComboId];
  const rad = 2 * Math.atan(spec.sensorHeightMm / (2 * spec.focalLengthMm));
  return Math.round((rad * 180) / Math.PI * 10) / 10;
}
