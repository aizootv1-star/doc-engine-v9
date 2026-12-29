import React from "react";
import { Composition, Still } from "remotion";
import { DEFAULT_EPISODE_V9 } from "./data/defaultEpisode";
import { MainV9, type MainV9Props } from "./MainV9";
import {
  ThumbnailStudioV9,
  type ThumbnailStudioV9Props,
} from "./packaging/ThumbnailStudioV9";
import { ContinuousProof3D, type ContinuousProof3DProps } from "./scenes/three/ContinuousProof3D";
import { RealisticStage3D, type RealisticStage3DProps } from "./scenes/three/RealisticStage3D";
import { Showcase30sV10, type Showcase30sV10Props } from "./scenes/three/Showcase30sV10";
import { SubseaCableShort60s, type SubseaCableShort60sProps } from "./scenes/three/SubseaCableShort60s";
import { Subsea35sMasterV4, type Subsea35sMasterV4Props } from "./scenes/Subsea35sMasterV4";

function totalFramesOf(ep: MainV9Props["episode"]): number {
  const fps = ep.fps || 30;
  return Math.max(
    30,
    ep.beats.reduce((sum, b) => sum + Math.max(15, Math.round(b.durationSec * fps)), 0),
  );
}

export const RemotionRoot: React.FC = () => {
  const defaultProps: MainV9Props = {
    episode: DEFAULT_EPISODE_V9,
    voRig: null,
  };

  const defaultThumbProps: ThumbnailStudioV9Props = {
    variant: "A_MYSTERY",
    niche: DEFAULT_EPISODE_V9.niche,
    hookText: "95% AT RISK?",
    statBadge: "MARITIME TRAP",
    cutoutPath: "assets/host/host_anchor.png",
  };

  return (
    <>
      <Composition
        id="MasterV9-16x9"
        component={MainV9 as unknown as React.ComponentType<Record<string, unknown>>}
        width={1920}
        height={1080}
        fps={DEFAULT_EPISODE_V9.fps}
        durationInFrames={totalFramesOf(DEFAULT_EPISODE_V9)}
        defaultProps={defaultProps as unknown as Record<string, unknown>}
        calculateMetadata={({ props }) => {
          const ep = (props.episode as MainV9Props["episode"]) || DEFAULT_EPISODE_V9;
          return {
            fps: ep.fps || 30,
            durationInFrames: totalFramesOf(ep),
          };
        }}
      />

      <Composition
        id="ShortsV9-9x16"
        component={MainV9 as unknown as React.ComponentType<Record<string, unknown>>}
        width={1080}
        height={1920}
        fps={DEFAULT_EPISODE_V9.fps}
        durationInFrames={totalFramesOf(DEFAULT_EPISODE_V9)}
        defaultProps={defaultProps as unknown as Record<string, unknown>}
        calculateMetadata={({ props }) => {
          const ep = (props.episode as MainV9Props["episode"]) || DEFAULT_EPISODE_V9;
          return {
            fps: ep.fps || 30,
            durationInFrames: totalFramesOf(ep),
          };
        }}
      />

      <Composition
        id="SquareV9-1x1"
        component={MainV9 as unknown as React.ComponentType<Record<string, unknown>>}
        width={1080}
        height={1080}
        fps={DEFAULT_EPISODE_V9.fps}
        durationInFrames={totalFramesOf(DEFAULT_EPISODE_V9)}
        defaultProps={defaultProps as unknown as Record<string, unknown>}
        calculateMetadata={({ props }) => {
          const ep = (props.episode as MainV9Props["episode"]) || DEFAULT_EPISODE_V9;
          return {
            fps: ep.fps || 30,
            durationInFrames: totalFramesOf(ep),
          };
        }}
      />

      <Still
        id="ThumbV9-Still"
        component={ThumbnailStudioV9 as unknown as React.ComponentType<Record<string, unknown>>}
        width={1280}
        height={720}
        defaultProps={defaultThumbProps as unknown as Record<string, unknown>}
      />

      <Composition
        id="ContinuousProof3D-9x16"
        component={ContinuousProof3D as unknown as React.ComponentType<Record<string, unknown>>}
        width={1080}
        height={1920}
        fps={30}
        durationInFrames={900}
        defaultProps={{} as ContinuousProof3DProps as unknown as Record<string, unknown>}
      />

      <Composition
        id="RealisticStage3D-9x16"
        component={RealisticStage3D as unknown as React.ComponentType<Record<string, unknown>>}
        width={1080}
        height={1920}
        fps={30}
        durationInFrames={300}
        defaultProps={{ cutawayClip: true, exploded: true } as RealisticStage3DProps as unknown as Record<string, unknown>}
      />

      <Composition
        id="Showcase30sV10-9x16"
        component={Showcase30sV10 as unknown as React.ComponentType<Record<string, unknown>>}
        width={1080}
        height={1920}
        fps={30}
        durationInFrames={900}
        defaultProps={{} as Showcase30sV10Props as unknown as Record<string, unknown>}
      />

      <Composition
        id="SubseaCableShort60s-9x16"
        component={SubseaCableShort60s as unknown as React.ComponentType<Record<string, unknown>>}
        width={1080}
        height={1920}
        fps={30}
        durationInFrames={1800}
        defaultProps={{} as SubseaCableShort60sProps as unknown as Record<string, unknown>}
      />

      <Composition
        id="Subsea35sMasterV4-9x16"
        component={Subsea35sMasterV4 as unknown as React.ComponentType<Record<string, unknown>>}
        width={1080}
        height={1920}
        fps={30}
        durationInFrames={1578}
        defaultProps={{ showEngineHud: false } as Subsea35sMasterV4Props as unknown as Record<string, unknown>}
      />
    </>
  );
};
