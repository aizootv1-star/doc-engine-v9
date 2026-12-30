import { TransitionSeries, type TransitionPresentation, linearTiming, springTiming } from "@remotion/transitions";
import React from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { DiagonalAccentWipe, styled13Transition } from "./utils/whipBlurTransition";
import { MuseumSubtitleBar } from "./core/MuseumSubtitleBar";
import { ensureV9Fonts } from "./core/fonts";
import { TalkingHostRig } from "./host/TalkingHostRig";
import { SceneRouter } from "./scenes/SceneRouter";
import { DARK_POLARITY_CHECK } from "./utils/polarity";
import {
  resolveEpisodePalette,
  type BeatV9,
  type CameraChoreography,
  type CaptionPreset,
  type EpisodeV9,
  type LightingMode,
  type NichePalette,
  type TransitionType,
  type VoRigTrack,
} from "./types/episode.v9";
import { MasterCameraWorld } from "./world/MasterCameraWorld";

export interface MainV9Props {
  episode: EpisodeV9;
  voRig?: VoRigTrack | null;
  masterAudioPath?: string;
}

const TRANSITION_FRAMES = 8;

function resolveCameraMode(beat: BeatV9): CameraChoreography {
  if (beat.cameraMode) return beat.cameraMode;
  if (beat.visualModule === "GeoLayers3DFlight") return "tip_follow";
  if (beat.visualModule === "IsometricDiorama3D" || beat.visualModule === "CityScaleCubes3D") return "crane_orbit";
  if (beat.visualData?.redYarnLinks?.length || beat.visualData?.revealCover) return "corkboard_glide";
  if (beat.visualData?.actionPreset === "vertical_packet_scroll") return "vertical_scroll";
  return "static_drift";
}

function resolveLightingMode(beat: BeatV9): LightingMode {
  if (beat.lightingMode) return beat.lightingMode;
  if (beat.visualModule === "GoboDarkDesk") return "gobo_blinds";
  if (beat.visualModule === "PolarityFlipXRay") return "polar_crimson_dark";
  if (beat.visualModule === "DetectiveDeskHost") return "tungsten_cone";
  if (beat.visualData?.binderIndex) return "daylight_kraft";
  return "clean_daylight";
}

function resolveTransitionVariant(beat: BeatV9): TransitionType {
  if (beat.transitionType) return beat.transitionType;
  switch (beat.visualModule) {
    case "GeoLayers3DFlight":
    case "GlobeChokepoint3D":
      return "light_leak_flash";
    case "PolarityFlipXRay":
    case "CutawayMatrix3D":
      return "mosaic_glitch";
    case "DetectiveDeskHost":
    case "GoboDarkDesk":
    case "IsometricDiorama3D":
      return "silhouette_wipe";
    case "ThermalReceiptPrinter":
      return "halftone_dot";
    case "TornStripUnroll":
      return "book_page_turn";
    default:
      return "whip_blur";
  }
}

const BeatFrameWrapper: React.FC<{
  beat: BeatV9;
  startFrame: number;
  palette: NichePalette;
  episodeCaptionPreset?: CaptionPreset;
  silentUiShowcase?: boolean;
  voRig?: VoRigTrack | null;
}> = ({ beat, startFrame, palette, episodeCaptionPreset, silentUiShowcase = false, voRig }) => {
  const localFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const globalFrame = startFrame + localFrame;
  const isDark = DARK_POLARITY_CHECK(beat.visualModule);
  const lightingMode = resolveLightingMode(beat);
  const preset = beat.visualData?.actionPreset;
  // Narrative self-hosted scenes (`tv_news_lock`, `shock_freight_chart`, `phone_to_petrol`, `petrol_to_port`)
  // and SplitTalkingHead already render their own interactive ArticulatedCharacter/host inside the scene!
  const hideOuterHost =
    silentUiShowcase ||
    preset === "tv_news_lock" ||
    preset === "shock_freight_chart" ||
    preset === "phone_to_petrol" ||
    preset === "petrol_to_port" ||
    beat.visualModule === "SplitTalkingHead";

  const isHeartDoc = Boolean(beat.visualData?.gsapPreset?.startsWith("heart_doc_"));
  const isMayank25D = Boolean(beat.visualData?.gsapPreset?.startsWith("mayank_heart_"));
  const isZackMultiScale = Boolean(beat.visualData?.gsapPreset?.startsWith("zack_multiscale_"));

  if (silentUiShowcase) {
    return (
      <AbsoluteFill style={{ backgroundColor: palette.bg, overflow: "hidden" }}>
        <SceneRouter beat={beat} palette={palette} globalFrame={globalFrame} voRig={voRig} />
      </AbsoluteFill>
    );
  }

  if (!isHeartDoc && !isMayank25D && !isZackMultiScale) {
    return (
      <AbsoluteFill>
        <MasterCameraWorld
          curve={beat.motionCurve}
          enterFrames={beat.enterFrames}
          beatDurationFrames={Math.max(15, Math.round(beat.durationSec * fps))}
          darkPolarity={isDark}
          bgColor={palette.bg}
          carbonColor={palette.carbonBg}
          whipGhostActive={beat.motionCurve === "WHIP_PAN"}
          cameraMode={resolveCameraMode(beat)}
          lightingMode={resolveLightingMode(beat)}
          binderIndex={beat.visualData?.binderIndex}
        >
          <SceneRouter beat={beat} palette={palette} globalFrame={globalFrame} voRig={voRig} />
          {!hideOuterHost && (
            <TalkingHostRig
              mode={beat.hostMode}
              pose={beat.hostPose}
              globalFrame={globalFrame}
              voRig={voRig}
              pipYpx={beat.pipYpx}
              cutoutPath={beat.hostCutoutPath || beat.visualData?.cutoutPath}
              accentColor={palette.danger}
              sceneAmbientHex={
                isDark || beat.visualModule === "IsometricDiorama3D" || beat.visualModule === "CutawayMatrix3D"
                  ? "#88DCFF"
                  : beat.visualModule === "GlobeChokepoint3D"
                    ? "#71E9ED"
                    : lightingMode === "tungsten_cone"
                      ? "#FFB36B"
                      : palette.bg
              }
            />
          )}
        </MasterCameraWorld>
        {/* Screen-space captions sit OUTSIDE MasterCameraWorld so camera pans & zIndex:24 grade masks never dim or clip them */}
        <MuseumSubtitleBar
          narration={beat.displayText || beat.narration}
          accentColor={palette.accent}
          wordTimings={beat.wordTimings}
          preset={beat.visualData?.captionPreset || episodeCaptionPreset}
        />
      </AbsoluteFill>
    );
  }

  if (isMayank25D || isZackMultiScale) {
    return (
      <AbsoluteFill style={{ backgroundColor: isZackMultiScale ? "#08121E" : "#145B5E", overflow: "hidden" }}>
        <SceneRouter beat={beat} palette={palette} globalFrame={globalFrame} voRig={voRig} />
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ backgroundColor: "#030A10", overflow: "hidden" }}>
      <SceneRouter beat={beat} palette={palette} globalFrame={globalFrame} voRig={voRig} />
      <MuseumSubtitleBar
        narration={beat.displayText || beat.narration}
        accentColor={palette.accent}
        wordTimings={beat.wordTimings}
        preset={beat.visualData?.captionPreset || episodeCaptionPreset}
      />
    </AbsoluteFill>
  );
};

const OpaqueGlassTransition: React.FC<{
  children: React.ReactNode;
  presentationDirection: "entering" | "exiting";
  presentationProgress: number;
  passedProps: { variant: "diagonal_yellow" | "zoom_dark_blur" | "solid_push" };
}> = ({ children, presentationDirection, presentationProgress, passedProps }) => {
  const raw = Math.max(0, Math.min(1, presentationProgress));

  if (passedProps.variant === "diagonal_yellow") {
    // 100% opaque V04 bright yellow diagonal swipe into Light Mode (zero grey ghost!)
    if (presentationDirection === "exiting") {
      return <AbsoluteFill style={{ overflow: "hidden" }}>{children}</AbsoluteFill>;
    }
    return (
      <DiagonalAccentWipe progress={raw} accentHex="#EAE90A">
        {children}
      </DiagonalAccentWipe>
    );
  }

  if (passedProps.variant === "zoom_dark_blur") {
    // Clean 2-phase zero-ghost camera push:
    //   Phase 1 (0.00 -> 0.44): outgoing zooms 1 -> 1.16, blurs 0 -> 14px, fades to 0 completely.
    //   Phase 2 (0.42 -> 1.00): incoming zooms 0.88 -> 1.00, sharpens 10px -> 0 with spring settle.
    if (presentationDirection === "exiting") {
      const pOut = Math.max(0, Math.min(1, raw / 0.44));
      const eOut = pOut * pOut;
      const s = 1 + eOut * 0.16;
      const b = eOut * 14;
      return (
        <AbsoluteFill
          style={{
            overflow: "hidden",
            opacity: raw >= 0.44 ? 0 : Math.max(0, 1 - eOut),
            transform: `scale(${s.toFixed(4)})`,
            filter: b > 0.2 ? `blur(${b.toFixed(1)}px)` : undefined,
          }}
        >
          {children}
        </AbsoluteFill>
      );
    }
    const pIn = Math.max(0, Math.min(1, (raw - 0.42) / 0.58));
    const eIn = 1 - Math.pow(1 - pIn, 3);
    const s = 0.88 + eIn * 0.12;
    const b = (1 - eIn) * 10;
    return (
      <AbsoluteFill
        style={{
          overflow: "hidden",
          opacity: raw <= 0.42 ? 0 : Math.min(1, eIn * 1.15),
          transform: `scale(${s.toFixed(4)})`,
          filter: b > 0.2 ? `blur(${b.toFixed(1)}px)` : undefined,
        }}
      >
        {children}
      </AbsoluteFill>
    );
  }

  if (presentationDirection === "exiting") {
    return <AbsoluteFill style={{ overflow: "hidden" }}>{children}</AbsoluteFill>;
  }
  const p = 1 - Math.pow(1 - raw, 4);
  return (
    <AbsoluteFill style={{ overflow: "hidden", transform: `translate3d(${((1 - p) * 100).toFixed(2)}%, 0, 0)` }}>
      {children}
    </AbsoluteFill>
  );
};

export const MainV9: React.FC<MainV9Props> = ({ episode, voRig, masterAudioPath }) => {
  ensureV9Fonts();
  const { fps } = useVideoConfig();
  const palette = resolveEpisodePalette(episode.niche, episode.channelPalette);
  const isSilentShowcase = episode.audioMode === "silent_ui_showcase";
  const defaultTransFrames = isSilentShowcase ? Math.round(fps * 0.34) : TRANSITION_FRAMES;
  const yellowWipeFrames = Math.round(fps * 0.42);

  let cursorFrames = 0;
  const timeline = episode.beats.map((beat, idx) => {
    const baseFrames = Math.max(15, Math.round(beat.durationSec * fps));
    const hasNext = idx < episode.beats.length - 1;
    const isYellowWipe = isSilentShowcase && beat.visualData?.gsapPreset === "glass_v04_neon_arc_search";
    const isSeamlessSingleTake = beat.visualData?.heroShapePreset === "water_caustics";
    const curGp = beat.visualData?.gsapPreset || "";
    const nextGp = hasNext ? episode.beats[idx + 1].visualData?.gsapPreset || "" : "";
    const isSameHeartPair =
      curGp.startsWith("heart_doc_") &&
      nextGp.startsWith("heart_doc_") &&
      curGp.slice(0, 12) === nextGp.slice(0, 12);
    const isHardCut = Boolean(curGp.startsWith("pdoom_")) || Boolean(curGp.startsWith("zack_multiscale_")) || isSameHeartPair;
    const beatTransFrames = isSeamlessSingleTake || isHardCut ? 0 : isYellowWipe ? yellowWipeFrames : defaultTransFrames;
    // Compensate TransitionSeries overlap cleanly so total rendered frames == exact audio duration!
    const seqDuration = baseFrames + (hasNext ? beatTransFrames : 0);
    const entry = { beat, from: cursorFrames, baseFrames, seqDuration, hasNext, beatTransFrames, isYellowWipe, idx };
    cursorFrames += baseFrames;
    return entry;
  });

  return (
    <AbsoluteFill style={{ backgroundColor: palette.bg }}>
      {masterAudioPath && <Audio src={staticFile(masterAudioPath)} />}
      <TransitionSeries>
        {timeline.map((item) => (
          <React.Fragment key={item.beat.id}>
            <TransitionSeries.Sequence durationInFrames={item.seqDuration}>
              <BeatFrameWrapper
                beat={item.beat}
                startFrame={item.from}
                palette={palette}
                episodeCaptionPreset={episode.captionPreset}
                silentUiShowcase={isSilentShowcase}
                voRig={voRig}
              />
            </TransitionSeries.Sequence>
            {item.hasNext && item.beatTransFrames > 0 && (
              <TransitionSeries.Transition
                presentation={
                  (isSilentShowcase
                    ? {
                        component: OpaqueGlassTransition,
                        props: {
                          variant:
                            item.beat.visualData?.gsapPreset === "glass_v04_neon_arc_search"
                              ? "diagonal_yellow"
                              : "zoom_dark_blur",
                        },
                      }
                    : styled13Transition({
                        variant: resolveTransitionVariant(item.beat),
                        direction: item.idx % 3 === 1 ? "up" : item.idx % 2 === 0 ? "left" : "right",
                      })) as unknown as TransitionPresentation<Record<string, unknown>>
                }
                timing={
                  !isSilentShowcase && item.beat.motionCurve === "WHIP_PAN"
                    ? springTiming({ config: { damping: 22, stiffness: 320 }, durationInFrames: item.beatTransFrames })
                    : linearTiming({ durationInFrames: item.beatTransFrames })
                }
              />
            )}
          </React.Fragment>
        ))}
      </TransitionSeries>
    </AbsoluteFill>
  );
};
