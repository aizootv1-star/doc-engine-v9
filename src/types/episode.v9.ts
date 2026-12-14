export type VisualModuleId =
  | "TornStripUnroll"
  | "ThermalReceiptPrinter"
  | "DetectiveDeskHost"
  | "PolarityFlipXRay"
  | "SplitEvidencePresenter"
  | "GoboDarkDesk"
  | "ZOcclusionCounterHero"
  | "GeoLayers3DFlight"
  | "SubSecondMontage";

export type MotionCurveId =
  | "TACTILE_SNAP"
  | "WHIP_PAN"
  | "SPRING_SLAM"
  | "MAP_GLIDE"
  | "EDITORIAL_EASE"
  | "LINEAR_TICK"
  | "BREATH_FLOAT"
  | "STAMP_DECEL";

export type HostMode =
  | "NONE"
  | "DESK_HERO"
  | "SPLIT_EVIDENCE"
  | "CORNER_PIP"
  | "WORLD_3D_EMBED";

export type HostPose =
  | "neutral_explain"
  | "lean_forward_intense"
  | "point_exhibit"
  | "skeptical_hands";

export type VisemeShape = "M0" | "M1" | "M2" | "M3" | "M4";

export interface SfxCue {
  cue: string;
  jCutLeadMs?: number;
  pan?: number;
  gainDb?: number;
}

export interface TypographySpec {
  headline?: string;
  subline?: string;
  lineHeight?: number;
  letterSpacing?: number;
  textTransform?: "none" | "uppercase";
}

export interface WordTiming {
  word: string;
  startSec: number;
  endSec: number;
}

export type ActionPresetId =
  | "phone_to_petrol"
  | "petrol_to_port"
  | "tv_news_lock"
  | "crane_ship"
  | "hormuz_lock_map"
  | "crude_gauge_stall"
  | "gear_halt_xray"
  | "receipt_ships"
  | "shock_freight_chart"
  | "cape_detour_calendar"
  | "duty_stamper"
  | "imec_corridor_map"
  | "host_outro";

export interface VisualDataSpec {
  actionPreset?: ActionPresetId;
  statValue?: string;
  statLabel?: string;
  caption?: string;
  items?: Array<{ label: string; value: string; highlight?: boolean }>;
  routeCities?: string[];
  cutoutPath?: string;
  bgImagePath?: string;
  bgCorkboardPath?: string;
  stampText?: string;
  accentHighlight?: string;
  subFrames?: string[];
}

export interface BeatV9 {
  id: string;
  durationSec: number;
  visualModule: VisualModuleId;
  motionCurve: MotionCurveId;
  enterFrames: number;
  hostMode: HostMode;
  hostPose: HostPose;
  hostCutoutPath?: string;
  pipYpx?: number;
  bgmStem?: string;
  sfxCues?: SfxCue[];
  claimRefs?: string[];
  chapterTitle?: string | null;
  chapterReset?: boolean;
  tensionPeak?: boolean;
  voPauseAfterMs?: number;
  maxStaticHoldSec?: number;
  narration: string;
  wordTimings?: WordTiming[];
  typography?: TypographySpec;
  visualData?: VisualDataSpec;
}

export interface EpisodeV9 {
  schemaVersion: "v9.0";
  slug: string;
  title: string;
  niche: "business" | "geopolitics" | "mystery" | "postmortem" | "science" | "wealth";
  mode?: "full" | "pilot" | "shorts-9x16";
  fps: number;
  beats: BeatV9[];
}

export interface VoRigFrame {
  f: number;
  rms: number;
  zcr: number;
  viseme: VisemeShape;
  blink: boolean;
}

export interface VoRigTrack {
  schemaVersion: "v9.0";
  fps: number;
  sampleRateHz: number;
  durationSec: number;
  frames: VoRigFrame[];
}

export interface NichePalette {
  bg: string;
  sheet: string;
  ink: string;
  accent: string;
  danger: string;
  carbonBg: string;
}

export const NICHE_PALETTES: Record<EpisodeV9["niche"], NichePalette> = {
  business: { bg: "#F3EDE0", sheet: "#FBF8F0", ink: "#14110E", accent: "#1D4E5F", danger: "#C8321A", carbonBg: "#111215" },
  geopolitics: { bg: "#EFE9DA", sheet: "#FBF8F0", ink: "#14110E", accent: "#1546C0", danger: "#C8321A", carbonBg: "#111215" },
  mystery: { bg: "#F2ECE1", sheet: "#FBF8F0", ink: "#14110E", accent: "#8C6A2B", danger: "#C8321A", carbonBg: "#111215" },
  postmortem: { bg: "#F3EDE0", sheet: "#FBF8F0", ink: "#14110E", accent: "#C2410C", danger: "#C8321A", carbonBg: "#111215" },
  science: { bg: "#F2EDE2", sheet: "#FBF8F0", ink: "#14110E", accent: "#0B6B58", danger: "#C8321A", carbonBg: "#111215" },
  wealth: { bg: "#F3EDE0", sheet: "#FBF8F0", ink: "#14110E", accent: "#165B33", danger: "#C8321A", carbonBg: "#111215" },
};
