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
  | "GsapMotionStage"
  | "DepthParallaxMesh3D"
  | "TerrainMap3D"
  | "StudioHero3D"
  | "CanvasGenerativeStage"
  | "SplitTalkingHead"
  | "LottieRiveStage"
  | "AnatomyXRay3D"
  | "ChartDataRaceStage"
  | "CodeIdeStage";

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
  | "EASE_OUT_CIRC"
  | "CRASH_IN"
  | "POP_OVER"
  | "SNAP_SETTLE"
  | "SOFT_LAND"
  | "ACCEL_EXIT"
  | "GLIDE";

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
  | "polaroid_morph"
  | "cut_the_curve"
  | "zoom_through"
  | "inverse_zoom_through"
  | "rack_focus_cut";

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
  kicker?: string;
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
  | "lockdown_gate"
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
  mediaDir?: string;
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
  realMediaSrc?: string;
  realMediaKind?: "video" | "image";
  mediaCredit?: string;
  calloutPath?: string;
  shutterBlur?: boolean;
  lottieSrc?: string;
  lottieSpeed?: number;
  glbPropPath?: string;
  humanGlbPath?: string;
  hdriPath?: string;
  groundPbrDir?: string;
  glbTargetSize?: number;
  glbHoverHeight?: number;
  glbStartYawDeg?: number;
  glbOrbitDeg?: number;
  spaceCinemaShot?: "mars_rover" | "mars_wheels" | "mars_ingenuity" | "earth_limb" | "jwst_deepfield";
  ballisticsShot?:
    | "pistol_shatter"
    | "thick_fail"
    | "exploded_layers"
    | "slowmo_flatten"
    | "poly_stretch"
    | "ak47_fire"
    | "ak47_pierce"
    | "military_stop";
  videoBrollPath?: string;
  worldPreset?: WorldPresetId;
  lensCombo?: string;
  renderEngine?:
    | "remotion"
    | "remotion-v9"
    | "three"
    | "explainer-video"
    | "cpp-3d"
    | "vork"
    | "manim-ce"
    | "mitsuba-3"
    | "three-pathtracer"
    | "jolteon"
    | "sculta-bonedry"
    | "ltx-video"
    | "raw-edl"
    | "earshot"
    | "claude-draw"
    | "codefilm-webgl"
    | "webgpu-vrooom"
    | "effectcraft"
    | "banana3-25d"
    | "gl-transitions-remotion"
    | "hyperframes"
    | "prisma-cpu";
  engineStyleId?: string;
  prismaMode?: "still_parallax" | "animate" | "still";
  prismaSpp?: number;
  prismaSlices?: number;
  prismaShutter?: number;
  recommendedPrismaInsert?: boolean;
  recommendedPrismaMode?: "still_parallax" | "animate" | "still";
  computeTarget?: "github_cpu" | "kaggle_gpu" | "colab_gpu" | "local";
  gsapMorphPair?: "barrel_to_coin" | "chip_to_globe" | "lock_to_shield" | "vault_to_key" | "factory_to_spark";
  brollPresentation?: "full_stage" | "pip_exhibit";
  captionPreset?: CaptionPreset;
  depthMapPath?: string;
  inpaintedPath?: string;
  recommendedPublicApis?: string[];
  recommendedCodepawlDatasets?: string[];
  useRaymarchShader?: boolean;
  lottieJsonPath?: string;
  useRealisticStage?: boolean;
  heroShapePreset?: "prism" | "monolith" | "wafer" | "orb" | "chassis" | "glb_ballistics" | "glb_showcase" | "space_cinema" | "water_caustics";
  waterUiLabel?: string;
  waterUiSublabel?: string;
  waterTotalFrames?: number;
  waterStartFrame?: number;
  waterShotTag?: string;
  pdoomStartFrame?: number;
  pdoomSceneTotalFrames?: number;
  pdoomShotTag?: string;
  terrainPeaks?: number[];
  svgPathData?: string;
  sourceClipPath?: string;
  trimStartSec?: number;
  trimEndSec?: number;
  beatTimesSec?: number[];
  organPreset?: "heart" | "lungs" | "brain" | "kidney" | "liver" | "skeleton";
  xraySlice?: boolean;
  impactRipple?: boolean;
  scaleBand?:
    | "quantum_micro"
    | "inside_body_anatomy"
    | "tabletop_macro_demo"
    | "human_action_room"
    | "street_city_engineering"
    | "earth_atmosphere_orbital"
    | "deep_space_cosmic";
  zackLightingPreset?: "overcast_cinema_zack" | "bright_physics_cyan" | "dark_noir_macro" | "deep_space_vacuum";
  portalRing?: boolean;
  freezeDemo?: boolean;
  illustrationBadge?: boolean;
  calloutLabel?: string;
  codeLines?: string[];
  codeLang?: string;
  chartMode?: "bar_race" | "line_trend" | "counter_stack";
  chartVariant?: "bars" | "candlestick";
  gsapPreset?:
    | "morph_trace"
    | "ai_chat_sim"
    | "prompt_bar"
    | "glass_hook_radar"
    | "glass_search_typewriter"
    | "glass_frosted_folder_fan"
    | "glass_orbital_pills"
    | "glass_light_interrupt"
    | "glass_metric_sparkline"
    | "glass_timeline_waveform"
    | "glass_orbit_6cards"
    | "glass_export_confetti_morph"
    | "glass_play_orb_loop_cta"
    | "glass_v03_hook_circle"
    | "glass_v03_elliptical_pillars"
    | "glass_v04_neon_arc_search"
    | "glass_v04_lavender_light_pill"
    | "glass_v07_timeline_3d_toggle"
    | "glass_v03_views_to_play_orb"
    | "glass_v01_earbuds_open_case"
    | "glass_v01_earbuds_dual_float"
    | "glass_v01_earbuds_macro_bass"
    | "glass_v01_earbuds_charge_case"
    | "glass_v01_earbuds_dual_variants"
    | "glass_v01_quantum_chandelier"
    | "glass_v01_quantum_dual_chips"
    | "glass_v01_quantum_macro_chip"
    | "glass_v01_quantum_cryo_capsule"
    | "glass_v01_quantum_space_vs_core"
    | "pdoom_loss_funnel"
    | "pdoom_oscilloscope"
    | "pdoom_omega_point"
    | "pdoom_terminal_gato"
    | "pdoom_breaking_through"
    | "pdoom_counter_line"
    | "pdoom_mv60_reel"
    | `heart_doc_${string}`
    | `mayank_heart_${string}`;
  lookStyle3d?: "lit" | "clay" | "paper" | "blueprint" | "toon" | "voxel" | "thermal" | "synth" | "chrome" | "neon";
  moveWeight?: "stretch" | "squish" | "jump" | "apart";
  worldEnv?: "studio" | "nature_day" | "nature_golden" | "night_neon";
  splatPath?: string;
  enablePostFx?: boolean;
  enableDof?: boolean;
  enableN8ao?: boolean;
  realismProfile?: "termux_authoring_gate" | "swangle_cpu_cinema" | "swangle_cpu_hero" | "colab_t4_imax" | "webgpu_pathtracer" | "prisma_cpu_photoreal";
  lookProfile?: string;
  environmentClass?: "vacuum_space" | "cleanroom_iso1" | "macro_tabletop" | "interior_studio" | "exterior_vista" | "underwater_subsea" | "furnace_combat";
  renderingIntent?: "photoreal_pbr" | "stylized_tactile" | "flat_graphic_2d" | "archival_footage";
  lookOverrideReason?: string;
  toneMapping?: "agx" | "agx_punchy" | "aces_filmic" | "neutral";
  shutterAngleDeg?: number;
  archive10Bit?: boolean;
  fullBleedPlate?: boolean;
  plateMotion?: "zoom_in" | "zoom_out" | "pan_up" | "pan_down" | "macro_top" | "macro_mid";
  cinematicVariant?: string;
  accentTone?: "cyan" | "gold" | "emerald" | "red" | "cream";
  hudMode?: "minimal" | "sonar" | "particles" | "mapper_arc" | "gold_split";
  hideTopBadge?: boolean;
  odometerTarget?: number;
  odometerPrefix?: string;
  odometerSuffix?: string;
  odometerDecimals?: number;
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

export type CaptionPreset =
  | "bare_centered_devanagari"
  | "minimal_doc"
  | "museum_bar"
  | "high_contrast_pill"
  | "hormozi_pop";

export type NicheKey =
  | "business"
  | "geopolitics"
  | "mystery"
  | "postmortem"
  | "science"
  | "wealth"
  | "tech_fireship"
  | "talking_head_pro"
  | "cartoon_story"
  | "product_3d_ad"
  | "medical_zach_3d";

export interface PostProcessingSpec {
  lutPreset?: string;
  halationOpacity?: number;
  grainStrength?: number;
  crtScanlines?: boolean;
}

export interface EpisodeV9 {
  schemaVersion: "v9.0";
  slug: string;
  title: string;
  niche: NicheKey | (string & {});
  mode?: "full" | "pilot" | "shorts-9x16";
  formatMode?: string;
  audioMode?: "vo_explainer" | "silent_ui_showcase";
  renderMode?: "off" | "auto" | "mix" | "hybrid";
  formatPack?: string;
  captionPreset?: CaptionPreset;
  channelPalette?: NichePalette;
  postProcessing?: PostProcessingSpec;
  coreStory?: string;
  nextEpisodeBridge?: string;
  fps: number;
  userApprovedLock?: boolean;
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

export const NICHE_PALETTES: Record<string, NichePalette> = {
  business: { bg: "#F3EDE0", sheet: "#FBF8F0", ink: "#14110E", accent: "#1D4E5F", danger: "#C8321A", carbonBg: "#111215" },
  geopolitics: { bg: "#EFE9DA", sheet: "#FBF8F0", ink: "#14110E", accent: "#1546C0", danger: "#C8321A", carbonBg: "#111215" },
  mystery: { bg: "#F2ECE1", sheet: "#FBF8F0", ink: "#14110E", accent: "#8C6A2B", danger: "#C8321A", carbonBg: "#111215" },
  postmortem: { bg: "#F3EDE0", sheet: "#FBF8F0", ink: "#14110E", accent: "#C2410C", danger: "#C8321A", carbonBg: "#111215" },
  science: { bg: "#F2EDE2", sheet: "#FBF8F0", ink: "#14110E", accent: "#0B6B58", danger: "#C8321A", carbonBg: "#111215" },
  wealth: { bg: "#F3EDE0", sheet: "#FBF8F0", ink: "#14110E", accent: "#165B33", danger: "#C8321A", carbonBg: "#111215" },
  tech_fireship: { bg: "#0D1117", sheet: "#161B22", ink: "#F8FAFC", accent: "#38BDF8", danger: "#F97316", carbonBg: "#090D12" },
  talking_head_pro: { bg: "#F4EFE6", sheet: "#FFFFFF", ink: "#14110E", accent: "#1D4ED8", danger: "#DC2626", carbonBg: "#111827" },
  cartoon_story: { bg: "#FFF7E6", sheet: "#FFFFFF", ink: "#18181B", accent: "#D97706", danger: "#E11D48", carbonBg: "#1E1B4B" },
  product_3d_ad: { bg: "#090A0F", sheet: "#14161D", ink: "#F8FAFC", accent: "#60A5FA", danger: "#F43F5E", carbonBg: "#050608" },
  medical_zach_3d: { bg: "#0B162C", sheet: "#132240", ink: "#F8FAFC", accent: "#38BDF8", danger: "#EF4444", carbonBg: "#060D1A" },
};

export function resolveEpisodePalette(
  niche: string,
  channelPalette?: Partial<NichePalette> | null,
): NichePalette {
  const base = NICHE_PALETTES[niche] ?? NICHE_PALETTES.business;
  if (!channelPalette) return base;
  return {
    bg: channelPalette.bg || base.bg,
    sheet: channelPalette.sheet || base.sheet,
    ink: channelPalette.ink || base.ink,
    accent: channelPalette.accent || base.accent,
    danger: channelPalette.danger || base.danger,
    carbonBg: channelPalette.carbonBg || base.carbonBg,
  };
}
