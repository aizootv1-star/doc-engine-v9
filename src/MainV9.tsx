import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { MuseumSubtitleBar } from "./core/MuseumSubtitleBar";
import { ensureV9Fonts } from "./core/fonts";
import { TalkingHostRig } from "./host/TalkingHostRig";
import { SceneRouter } from "./scenes/SceneRouter";
import {
  DARK_POLARITY_CHECK,
} from "./utils/polarity";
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

  return (
    <MasterCameraWorld
      curve={beat.motionCurve}
      enterFrames={beat.enterFrames}
      darkPolarity={isDark}
      bgColor={palette.bg}
      carbonColor={palette.carbonBg}
      whipGhostActive={beat.motionCurve === "WHIP_PAN"}
    >
      <SceneRouter beat={beat} palette={palette} globalFrame={globalFrame} voRig={voRig} />
      <TalkingHostRig
        mode={beat.hostMode}
        pose={beat.hostPose}
        globalFrame={globalFrame}
        voRig={voRig}
        pipYpx={beat.pipYpx}
        cutoutPath={beat.hostCutoutPath || beat.visualData?.cutoutPath}
        accentColor={palette.danger}
      />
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
  const timeline = episode.beats.map((beat) => {
    const durationInFrames = Math.max(15, Math.round(beat.durationSec * fps));
    const entry = { beat, from: cursorFrames, durationInFrames };
    cursorFrames += durationInFrames;
    return entry;
  });

  return (
    <AbsoluteFill style={{ backgroundColor: NICHE_PALETTES[episode.niche].bg }}>
      {masterAudioPath && <Audio src={staticFile(masterAudioPath)} />}
      {timeline.map((item) => (
        <Sequence
          key={item.beat.id}
          from={item.from}
          durationInFrames={item.durationInFrames}
          name={`${item.beat.id}-${item.beat.visualModule}`}
        >
          <BeatFrameWrapper
            beat={item.beat}
            startFrame={item.from}
            niche={episode.niche}
            voRig={voRig}
          />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
