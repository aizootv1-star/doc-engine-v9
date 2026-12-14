import { TransitionSeries, type TransitionPresentation, linearTiming, springTiming } from "@remotion/transitions";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import React from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { MuseumSubtitleBar } from "./core/MuseumSubtitleBar";
import { ensureV9Fonts } from "./core/fonts";
import { TalkingHostRig } from "./host/TalkingHostRig";
import { SceneRouter } from "./scenes/SceneRouter";
import { DARK_POLARITY_CHECK } from "./utils/polarity";
import {
  NICHE_PALETTES,
  type BeatV9,
  type EpisodeV9,
  type VoRigTrack,
} from "./types/episode.v9";
import { MasterCameraWorld } from "./world/MasterCameraWorld";

export interface MainV9Props {
  episode: EpisodeV9;
  voRig?: VoRigTrack | null;
  masterAudioPath?: string;
}

const TRANSITION_FRAMES = 10;

const BeatFrameWrapper: React.FC<{
  beat: BeatV9;
  startFrame: number;
  niche: EpisodeV9["niche"];
  voRig?: VoRigTrack | null;
}> = ({ beat, startFrame, niche, voRig }) => {
  const localFrame = useCurrentFrame();
  const palette = NICHE_PALETTES[niche];
  const globalFrame = startFrame + localFrame;
  const isDark = DARK_POLARITY_CHECK(beat.visualModule);
  const preset = beat.visualData?.actionPreset;
  // Narrative self-hosted scenes (`tv_news_lock`, `shock_freight_chart`, `phone_to_petrol`, `petrol_to_port`)
  // already render their own interactive ArticulatedCharacter directly inside the scene!
  const hideOuterHost =
    preset === "tv_news_lock" ||
    preset === "shock_freight_chart" ||
    preset === "phone_to_petrol" ||
    preset === "petrol_to_port";

  return (
    <MasterCameraWorld
      curve={beat.motionCurve}
      enterFrames={beat.enterFrames}
      beatDurationFrames={Math.max(15, Math.round(beat.durationSec * 30))}
      darkPolarity={isDark}
      bgColor={palette.bg}
      carbonColor={palette.carbonBg}
      whipGhostActive={beat.motionCurve === "WHIP_PAN"}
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
        />
      )}
      <MuseumSubtitleBar
        narration={beat.narration}
        accentColor={palette.accent}
        wordTimings={beat.wordTimings}
      />
    </MasterCameraWorld>
  );
};

export const MainV9: React.FC<MainV9Props> = ({ episode, voRig, masterAudioPath }) => {
  ensureV9Fonts();
  const { fps } = useVideoConfig();

  let cursorFrames = 0;
  const timeline = episode.beats.map((beat, idx) => {
    const baseFrames = Math.max(15, Math.round(beat.durationSec * fps));
    const hasNext = idx < episode.beats.length - 1;
    // Compensate TransitionSeries overlap cleanly so total rendered frames == exact audio duration!
    const seqDuration = baseFrames + (hasNext ? TRANSITION_FRAMES : 0);
    const entry = { beat, from: cursorFrames, baseFrames, seqDuration, hasNext, idx };
    cursorFrames += baseFrames;
    return entry;
  });

  return (
    <AbsoluteFill style={{ backgroundColor: NICHE_PALETTES[episode.niche].bg }}>
      {masterAudioPath && <Audio src={staticFile(masterAudioPath)} />}
      <TransitionSeries>
        {timeline.map((item) => (
          <React.Fragment key={item.beat.id}>
            <TransitionSeries.Sequence durationInFrames={item.seqDuration}>
              <BeatFrameWrapper
                beat={item.beat}
                startFrame={item.from}
                niche={episode.niche}
                voRig={voRig}
              />
            </TransitionSeries.Sequence>
            {item.hasNext && (
              <TransitionSeries.Transition
                presentation={
                  (item.idx % 3 === 1
                    ? wipe({ direction: "from-bottom" })
                    : slide({ direction: item.idx % 2 === 0 ? "from-right" : "from-left" })) as TransitionPresentation<Record<string, unknown>>
                }
                timing={
                  item.beat.motionCurve === "WHIP_PAN"
                    ? springTiming({ config: { damping: 20, stiffness: 260 }, durationInFrames: TRANSITION_FRAMES })
                    : linearTiming({ durationInFrames: TRANSITION_FRAMES })
                }
              />
            )}
          </React.Fragment>
        ))}
      </TransitionSeries>
    </AbsoluteFill>
  );
};
