import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { ensureV9Fonts } from "../core/fonts";
import { HinglishText } from "../core/HinglishTypography";
import { TalkingHostRig } from "../host/TalkingHostRig";
import { resolveEpisodePalette, type EpisodeV9, type NichePalette } from "../types/episode.v9";

export interface ThumbnailStudioV9Props {
  variant: "A_MYSTERY" | "B_STAKES" | "C_CONTRAST";
  niche: EpisodeV9["niche"];
  channelPalette?: Partial<NichePalette>;
  hookText: string;
  statBadge?: string;
  cutoutPath?: string;
}

/**
 * 2026 YouTube 3-Element Thumbnail Renderer (1280x720 <Still> via Chromium/HarfBuzz):
 * - Avoids Termux PIL missing `libraqm` so Hindi Devanagari conjuncts render razor-sharp.
 * - Max 3 visual elements: Hero host/cutout + Tension prop/stat + 2-4 word hook.
 * - Keeps bottom-right clock zone (x >= 1060, y >= 610) completely clean.
 */
export const ThumbnailStudioV9: React.FC<ThumbnailStudioV9Props> = ({
  variant,
  niche,
  channelPalette,
  hookText,
  statBadge = "95% SHARE",
  cutoutPath,
}) => {
  ensureV9Fonts();
  const palette = resolveEpisodePalette(niche, channelPalette);

  const isDark = variant === "B_STAKES";
  const isSplit = variant === "C_CONTRAST";

  return (
    <AbsoluteFill
      style={{
        backgroundColor: isDark ? palette.carbonBg : palette.bg,
        overflow: "hidden",
      }}
    >
      {/* Split diagonal guillotine option */}
      {isSplit && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: palette.carbonBg,
            clipPath: "polygon(52% 0, 100% 0, 100% 100%, 42% 100%)",
          }}
        />
      )}

      {/* Element 1: Bold 2-4 word text hook (Top-Left Quadrant) */}
      <div
        style={{
          position: "absolute",
          left: 62,
          top: 66,
          width: 660,
          zIndex: 20,
        }}
      >
        <div
          style={{
            display: "inline-block",
            backgroundColor: palette.danger,
            padding: "8px 18px",
            border: `3px solid ${palette.ink}`,
            boxShadow: `6px 6px 0 ${palette.ink}`,
            marginBottom: 20,
          }}
        >
          <HinglishText text={statBadge} sizePx={36} variant="mono" weight={700} color="#FBF8F0" />
        </div>

        <HinglishText
          text={hookText}
          sizePx={116}
          variant="display"
          color={isDark ? "#FBF8F0" : palette.ink}
        />
      </div>

      {/* Element 2 & 3: Expressive Host Rig or Cutout Anchor (Right Side, leaving bottom-right clean) */}
      <div
        style={{
          position: "absolute",
          right: 48,
          bottom: 0,
          width: 520,
          height: 670,
          zIndex: 15,
        }}
      >
        {cutoutPath ? (
          <Img
            src={staticFile(cutoutPath)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "contain",
              objectPosition: "bottom right",
              filter: "drop-shadow(0 0 3px #FFFFFF) drop-shadow(8px 8px 0 #C8321A)",
            }}
          />
        ) : (
          <TalkingHostRig
            mode="DESK_HERO"
            pose={variant === "B_STAKES" ? "lean_forward_intense" : "skeptical_hands"}
            globalFrame={18}
            accentColor={palette.danger}
            fillParent
          />
        )}
      </div>
    </AbsoluteFill>
  );
};
