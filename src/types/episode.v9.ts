import type { WorldPresetId } from "../core/PhysicalWorld3D";

export type VisualModuleId =
  | "TornStripUnroll"
  | "ThermalReceiptPrinter"
  | "DetectiveDeskHost"
  | "PolarityFlipXRay"
  | "SplitEvidencePresenter"
  | "GoboDarkDesk"
  | "ZOcclusionCounterHero"
  | "GeoLayers3DFlight"
  | "SubSecondMontage"
  | "GlobeChokepoint3D"
  | "IsometricDiorama3D"
  | "CityScaleCubes3D"
  | "CutawayMatrix3D"
  | "PaperDoodleStage"
  | "GsapMotionStage";

export type MotionCurveId =
  | "TACTILE_SNAP"
  | "WHIP_PAN"
  | "SPRING_SLAM"
  | "MAP_GLIDE"
  | "EDITORIAL_EASE"
  | "LINEAR_TICK"
  | "BREATH_FLOAT"
  | "STAMP_DECEL"
  | "MAP_FLY"
  | "EASE_OUT_QUAD"
  | "EASE_IN_OUT_QUAD"
  | "EASE_IN_OUT_EXPO"
  | "EASE_OUT_QUART"
  | "EASE_OUT_CIRC";

export type CameraChoreography =
  | "static_drift"
  | "dutch_slam"
  | "yoyo_focus"
  | "corkboard_glide"
  | "tip_follow"
  | "vertical_scroll"
  | "crane_orbit";

export type LightingMode =
  | "clean_daylight"
  | "daylight_kraft"
  | "tungsten_cone"
  | "gobo_blinds"
  | "polar_crimson_dark"
  | "rack_focus_dof";

export type TransitionType =
  | "whip_blur"
  | "light_leak_flash"
  | "halftone_dot"
  | "mosaic_glitch"
  | "silhouette_wipe"
  | "book_page_turn"
  | "polaroid_morph";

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

export type NarrativeAct =
  | "ACT1_HOOK"
  | "ACT2_STAKES"
  | "ACT3_LOOP"
  | "ACT4_CLIMAX"
  | "ACT5_ECHO";

export type StoryBeatType =
  | "HOOK_IN_MEDIAS_RES"
  | "HUMAN_ANCHOR"
  | "CHEKHOV_PLANT"
  | "SYSTEMIC_MYTH"
  | "MICRO_PAYOFF"
  | "REHOOK_BUT"
  | "CALM_BEFORE_STORM"
  | "FALSE_RESOLUTION"
  | "CHEKHOV_PAYOFF"
  | "ECHO_OUTRO";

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
  | "host_outro"
  | "polarity_flip_slam"
  | "vertical_packet_scroll"
  | "envelope_flowchart"
  | "corkboard_cover_reveal"
  | "grid_word_montage";

export interface RevealCoverSpec {
  coverLabel: string;
  hiddenName: string;
  hiddenSub?: string;
  photoPath?: string;
  revealAtRatio?: number;
}

export interface RedYarnLinkSpec {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  label?: string;
}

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
  breakOutCutout?: boolean;
  dymoTags?: Array<{ label: string; tone?: "dark" | "red" }>;
  revealCover?: RevealCoverSpec;
  redYarnLinks?: RedYarnLinkSpec[];
  envelopeSteps?: Array<{ step: string; title: string }>;
  gridWords?: string[];
  cloudPart?: boolean;
  hudCard?: { tag: string; title: string; stat: string };
  highlighterText?: string;
  binderIndex?: string;
  focusTargets?: {
    aX?: number;
    aY?: number;
    bX?: number;
    bY?: number;
  };
  glbPropPath?: string;
  videoBrollPath?: string;
  worldPreset?: WorldPresetId;
  renderEngine?: "remotion" | "remotion-v9" | "three" | "blender" | "explainer-video" | "cpp-3d" | "vork";
  engineStyleId?: string;
  computeTarget?: "github_cpu" | "kaggle_gpu" | "colab_gpu" | "local";
  gsapMorphPair?: "barrel_to_coin" | "chip_to_globe" | "lock_to_shield" | "vault_to_key" | "factory_to_spark";
  blenderArchetype?:
    | "cutaway_housing"
    | "exploded_assembly"
    | "flow_network"
    | "city_monolith"
    | "dossier_tower"
    | "hero_glb"
    | "custom_bpy";
  blenderPresentation?: "full_stage" | "pip_exhibit";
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
  cameraMode?: CameraChoreography;
  lightingMode?: LightingMode;
  transitionType?: TransitionType;
  bgmStem?: string;
  sfxCues?: SfxCue[];
  claimRefs?: string[];
  chapterTitle?: string | null;
  chapterReset?: boolean;
  tensionPeak?: boolean;
  voPauseAfterMs?: number;
  bgmDropMs?: number;
  narrativeAct?: NarrativeAct;
  storyBeatType?: StoryBeatType;
  chekhovRef?: string;
  maxStaticHoldSec?: number;
  narration: string;
  displayText?: string;
  ttsPhoneticText?: string;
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
  renderMode?: "auto" | "mix" | "hybrid" | "full-blender";
  coreStory?: string;
  nextEpisodeBridge?: string;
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
