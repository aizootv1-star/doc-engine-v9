import type { BeatV9, NichePalette, VoRigTrack } from "../types/episode.v9";

export interface SceneModuleProps {
  beat: BeatV9;
  palette: NichePalette;
  globalFrame: number;
  voRig?: VoRigTrack | null;
}
