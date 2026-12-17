import React from "react";
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CapsulePill, ImpactTitle3D } from "../core/HanzlaPills";
import { HinglishText } from "../core/HinglishTypography";
import { CoverRevealCard, DymoTapeSticker, RedYarnWithShadow } from "../core/MotionPrimitives13";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

export const DetectiveDeskHost: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const enter = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);
  const bgScale = 1.02 + (frame / beatFrames) * 0.06;
  const bgPath = beat.visualData?.bgCorkboardPath || beat.visualData?.bgImagePath;
  const yarnLinks = beat.visualData?.redYarnLinks || [];
  const revealCover = beat.visualData?.revealCover;
  const dymoTags = beat.visualData?.dymoTags || [];

  return (
    <AbsoluteFill>
      {bgPath && (
        <AbsoluteFill style={{ overflow: "hidden" }}>
          <Img
            src={staticFile(bgPath)}
            style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${bgScale.toFixed(4)})` }}
          />
          <AbsoluteFill
            style={{
              background:
                "radial-gradient(circle at 22% 18%, rgba(255, 179, 107, 0.22) 0%, rgba(15, 23, 42, 0.65) 100%)",
            }}
          />
        </AbsoluteFill>
      )}

      {/* Video 11 & 12: SVG Red Yarn Connections with Mandatory 4px Shadow + Pushpins */}
      {yarnLinks.length > 0 && <RedYarnWithShadow links={yarnLinks} />}

      {/* Subtle Red-Rimmed Concentric Camera Lens Halo behind Host */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: isVertical ? "36%" : "44%",
          width: isVertical ? 520 : 640,
          height: isVertical ? 520 : 640,
          borderRadius: "50%",
          border: "3px solid rgba(239, 68, 68, 0.55)",
          boxShadow: "0 0 60px rgba(239, 68, 68, 0.25)",
          transform: `translate(-50%, -50%) rotate(${(frame * 0.6).toFixed(1)}deg)`,
          pointerEvents: "none",
        }}
      />

      <div
        style={{
          position: "absolute",
          top: isVertical ? 105 : 48,
          left: isVertical ? 60 : 64,
          right: isVertical ? 60 : 64,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          opacity: enter,
          zIndex: 20,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {beat.chapterTitle && <CapsulePill text={beat.chapterTitle} color="red" sizePx={18} startFrame={4} />}
          <ImpactTitle3D text={beat.typography?.headline || beat.visualData?.caption || "KEY EVIDENCE"} sizePx={isVertical ? 58 : 48} startFrame={6} />
          {dymoTags.length > 0 && (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 4 }}>
              {dymoTags.map((d, idx) => (
                <DymoTapeSticker key={idx} label={d.label} tone={d.tone} startFrame={8 + idx * 4} />
              ))}
            </div>
          )}
        </div>

        {!isVertical && beat.visualData?.statValue && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
            <CapsulePill text={beat.visualData.statValue} color="blue" sizePx={20} startFrame={8} />
            {beat.visualData?.statLabel && (
              <HinglishText text={beat.visualData.statLabel} sizePx={18} variant="mono" color="#E2E8F0" />
            )}
          </div>
        )}
      </div>

      {/* Video 10 & 11: Interactive Sticky-Note / Forensic Cover Reveal Card (clear of host & subtitles) */}
      {revealCover && (
        <div
          style={{
            position: "absolute",
            right: isVertical ? "50%" : 72,
            top: isVertical ? 268 : 148,
            transform: isVertical ? "translateX(50%)" : undefined,
            zIndex: 22,
          }}
        >
          <CoverRevealCard spec={revealCover} totalBeatFrames={beatFrames} />
        </div>
      )}

      {/* Video 11 (`Corkboard 35s`): Lift-and-Re-Pin Summary Row safely clear of host torso & bottom subtitles */}
      {beat.visualData?.subFrames?.length && frame >= Math.round(beatFrames * 0.58) ? (
        <div
          style={{
            position: "absolute",
            left: isVertical ? 44 : 68,
            right: isVertical ? 44 : 68,
            top: isVertical && beat.hostMode === "DESK_HERO" ? 268 : undefined,
            bottom: isVertical && beat.hostMode === "DESK_HERO" ? undefined : isVertical ? 430 : 136,
            display: "flex",
            justifyContent: "center",
            gap: isVertical ? 12 : 20,
            zIndex: 26,
          }}
        >
          {beat.visualData.subFrames.slice(0, 3).map((label, idx) => {
            const liftStart = Math.round(beatFrames * 0.58) + idx * 4;
            const liftP = getCurveProgress(frame, fps, "SPRING_SLAM", 16, liftStart);
            return (
              <div
                key={idx}
                style={{
                  backgroundColor: "#FBF8F0",
                  border: "2px solid #14110E",
                  boxShadow: "6px 8px 18px rgba(0,0,0,0.48)",
                  padding: "12px 16px",
                  minWidth: isVertical ? 140 : 210,
                  transform: `translate3d(0, ${Math.round((1 - liftP) * 75)}px, 0) rotate(${idx === 1 ? 0 : idx === 0 ? -2.2 : 2.2}deg)`,
                  opacity: liftP,
                  textAlign: "center",
                }}
              >
                <div style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#C8321A", border: "1.5px solid #14110E", margin: "0 auto 6px" }} />
                <HinglishText text={`KEY 0${idx + 1}`} sizePx={13} variant="mono" weight={900} color="#C8321A" align="center" />
                <HinglishText text={label} sizePx={18} variant="body" weight={800} color="#14110E" align="center" />
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Physical oak desk ledge in front of TalkingHostRig torso */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: isVertical ? 235 : 0,
          height: isVertical ? 68 : 96,
          backgroundColor: "#5C3A21",
          borderTop: `4px solid ${palette.ink}`,
          zIndex: 28,
        }}
      />
    </AbsoluteFill>
  );
};
