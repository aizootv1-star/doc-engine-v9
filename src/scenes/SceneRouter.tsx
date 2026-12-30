import React from "react";
import { AbsoluteFill, Easing, OffthreadVideo, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { anticipationProgress, followPendulumLag, getCurveProgress } from "../core/motionCurves.v9";
import { DetectiveDeskHost } from "./DetectiveDeskHost";
import { GeoLayers3DFlight } from "./GeoLayers3DFlight";
import { GoboDarkDesk } from "./GoboDarkDesk";
import { LivingRoomTvNewsLock } from "./narrative/LivingRoomTvNewsLock";
import { PhoneToPetrolHook } from "./narrative/PhoneToPetrolHook";
import { PolarityFlipXRay } from "./PolarityFlipXRay";
import type { SceneModuleProps } from "./sceneTypes";
import { SplitEvidencePresenter } from "./SplitEvidencePresenter";
import { SubSecondMontage } from "./SubSecondMontage";
import { ThermalReceiptPrinter } from "./ThermalReceiptPrinter";
import { TornStripUnroll } from "./TornStripUnroll";
import { ZOcclusionCounterHero } from "./ZOcclusionCounterHero";
import { PaperDoodleStage } from "./PaperDoodleStage";
import { GsapMotionStage } from "./GsapMotionStage";
import { CityScaleCubes3D } from "./three/CityScaleCubes3D";
import { CutawayMatrix3D } from "./three/CutawayMatrix3D";
import { DepthParallaxMesh3D } from "./three/DepthParallaxMesh3D";
import { GlobeChokepoint3D } from "./three/GlobeChokepoint3D";
import { IsometricDiorama3D } from "./three/IsometricDiorama3D";
import { StudioHero3D } from "./three/StudioHero3D";
import { TerrainMap3D } from "./three/TerrainMap3D";
import { AnatomyXRay3D } from "./three/AnatomyXRay3D";
import { CtHeartThreeTest3D } from "./three/CtHeartThreeTest3D";
import { ZackMultiScaleTest3D } from "./three/ZackMultiScaleTest3D";
import { CanvasGenerativeStage } from "./CanvasGenerativeStage";
import { ChartDataRaceStage } from "./ChartDataRaceStage";
import { CinematicDocStage } from "./CinematicDocStage";
import { CodeIdeStage } from "./CodeIdeStage";
import { RealMediaDocStage } from "./RealMediaDocStage";
import { SplitTalkingHead } from "./SplitTalkingHead";
import { LottieRiveStage } from "./LottieRiveStage";

const BrollExhibitOverlay: React.FC<{ videoPath: string; borderInk: string; badgeText?: string }> = ({
  videoPath,
  borderInk,
  badgeText = "3D EXHIBIT",
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const cardW = isVertical ? 360 : 420;
  const cardH = Math.round(cardW * (9 / 16));
  const enterP = anticipationProgress(frame, fps, 18, 1, 0.08, 0.3);
  const tagSwingDeg = followPendulumLag(
    (f) => anticipationProgress(f, fps, 18, 1, 0.08, 0.3),
    frame,
    fps,
    { swingHz: 2.1, damp: 0.24, gain: 5.5 },
  );

  return (
    <div
      style={{
        position: "absolute",
        right: isVertical ? 48 : 56,
        top: isVertical ? 148 : 48,
        width: cardW,
        height: cardH,
        border: `2px solid ${borderInk}`,
        boxShadow: `6px 6px 0px ${borderInk}`,
        backgroundColor: "#111215",
        overflow: "hidden",
        opacity: Math.max(0, Math.min(1, enterP * 1.4)),
        transform: `translate3d(${((1 - enterP) * 28).toFixed(1)}px, 0, 0) scale(${(0.94 + Math.min(1, enterP) * 0.06).toFixed(4)})`,
        zIndex: 18,
        pointerEvents: "none",
      }}
    >
      <OffthreadVideo
        src={staticFile(videoPath)}
        muted
        style={{ width: "100%", height: "100%", objectFit: "cover" }}
      />
      <div
        style={{
          position: "absolute",
          left: 8,
          top: 8,
          padding: "3px 8px",
          backgroundColor: "#C8321A",
          color: "#FBF8F0",
          fontSize: 11,
          fontWeight: 800,
          letterSpacing: "0.06em",
          border: "1px solid #14110E",
          transformOrigin: "left top",
          transform: `rotate(${Math.max(-3.5, Math.min(3.5, tagSwingDeg)).toFixed(2)}deg)`,
        }}
      >
        {badgeText}
      </div>
    </div>
  );
};

function renderPrimaryScene(props: SceneModuleProps): React.ReactNode {
  const actionPreset = props.beat.visualData?.actionPreset;
  if (actionPreset === "phone_to_petrol" || actionPreset === "petrol_to_port") {
    return <PhoneToPetrolHook {...props} />;
  }
  if (actionPreset === "tv_news_lock") {
    return <LivingRoomTvNewsLock {...props} />;
  }
  if (props.beat.visualData?.realMediaSrc || String(props.beat.visualModule) === "RealMediaDocStage") {
    return <RealMediaDocStage {...props} />;
  }
  if (props.beat.visualData?.gsapPreset?.startsWith("ct_heart_three_")) {
    return <CtHeartThreeTest3D {...props} />;
  }
  if (props.beat.visualData?.gsapPreset?.startsWith("zack_multiscale_")) {
    return <ZackMultiScaleTest3D {...props} />;
  }
  if (props.beat.visualData?.cinematicVariant && String(props.beat.visualModule) === "CinematicDocStage") {
    return <CinematicDocStage {...props} />;
  }

  switch (props.beat.visualModule) {
    case "TornStripUnroll":
      return <TornStripUnroll {...props} />;
    case "ThermalReceiptPrinter":
      return <ThermalReceiptPrinter {...props} />;
    case "DetectiveDeskHost":
      return <DetectiveDeskHost {...props} />;
    case "PolarityFlipXRay":
      return <PolarityFlipXRay {...props} />;
    case "SplitEvidencePresenter":
      return <SplitEvidencePresenter {...props} />;
    case "GoboDarkDesk":
      return <GoboDarkDesk {...props} />;
    case "ZOcclusionCounterHero":
      return <ZOcclusionCounterHero {...props} />;
    case "GeoLayers3DFlight":
      return <GeoLayers3DFlight {...props} />;
    case "SubSecondMontage":
      return <SubSecondMontage {...props} />;
    case "GlobeChokepoint3D":
      return <GlobeChokepoint3D {...props} />;
    case "IsometricDiorama3D":
      return <IsometricDiorama3D {...props} />;
    case "CityScaleCubes3D":
      return <CityScaleCubes3D {...props} />;
    case "CutawayMatrix3D":
      return <CutawayMatrix3D {...props} />;
    case "PaperDoodleStage":
      return <PaperDoodleStage {...props} />;
    case "GsapMotionStage":
      return <GsapMotionStage {...props} />;
    case "DepthParallaxMesh3D":
      return <DepthParallaxMesh3D {...props} />;
    case "TerrainMap3D":
      return <TerrainMap3D {...props} />;
    case "StudioHero3D":
      return <StudioHero3D {...props} />;
    case "CanvasGenerativeStage":
      return <CanvasGenerativeStage {...props} />;
    case "SplitTalkingHead":
      return <SplitTalkingHead {...props} />;
    case "LottieRiveStage":
      return <LottieRiveStage {...props} />;
    case "AnatomyXRay3D":
      return <AnatomyXRay3D {...props} />;
    case "ChartDataRaceStage":
      return <ChartDataRaceStage {...props} />;
    case "CodeIdeStage":
      return <CodeIdeStage {...props} />;
    default:
      return (
        <AbsoluteFill
          style={{
            backgroundColor: "#080A0E",
            alignItems: "center",
            justifyContent: "center",
            border: "4px solid #C8321A",
            padding: 48,
          }}
        >
          <HinglishText
            text={`UNKNOWN MODULE: ${String(props.beat.visualModule)}`}
            sizePx={36}
            variant="mono"
            weight={800}
            color="#F87171"
          />
        </AbsoluteFill>
      );
  }
}

function animateStatText(rawStat: string | undefined, progress: number): string | undefined {
  if (!rawStat) return rawStat;
  const m = rawStat.match(/^([^0-9-]*)(-?\d+(?:,\d{3})*(?:\.\d+)?)(.*)$/);
  if (!m) return rawStat;
  const rawNum = m[2];
  const hadComma = rawNum.includes(",");
  const target = parseFloat(rawNum.replace(/,/g, ""));
  if (!Number.isFinite(target)) return rawStat;
  const hasDecimal = rawNum.includes(".");
  const val = target * progress;
  const formatted = hasDecimal
    ? val.toFixed(1)
    : hadComma
      ? Math.round(val).toLocaleString("en-US")
      : String(Math.round(val));
  return `${m[1]}${formatted}${m[3]}`;
}

const EngineFullStage: React.FC<{
  videoPath: string;
  beat: SceneModuleProps["beat"];
  palette: SceneModuleProps["palette"];
  badgeText: string;
}> = ({ videoPath, beat }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const headline = beat.typography?.headline || beat.visualData?.caption;
  const statRaw = beat.visualData?.statValue;
  const statLabel = beat.visualData?.statLabel;

  const enterDur = Math.min(20, beat.enterFrames || 14);
  const cardEnter = getCurveProgress(frame, fps, beat.motionCurve, enterDur, 2);
  const countP = interpolate(frame, [4, 24], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.exp),
  });
  const underlineW = interpolate(frame, [8, 26], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const statVal = animateStatText(statRaw, countP);

  const hideHud = Boolean((beat.visualData as { hideFullStageHud?: boolean } | undefined)?.hideFullStageHud);

  // Clean 2027 full-bleed presentation: ZERO dev watermark badges, ZERO corner L ticks, ZERO cream paper boxes!
  return (
    <AbsoluteFill style={{ backgroundColor: "#080A0E", overflow: "hidden" }}>
      <OffthreadVideo
        src={staticFile(videoPath)}
        muted
        style={{ width: "100%", height: "100%", objectFit: "cover" }}
      />
      {/* Light feathered top/bottom edge scrim only for crisp text contrast — center 100% razor-sharp! */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          background:
            "linear-gradient(180deg, rgba(8,10,14,0.34) 0%, rgba(8,10,14,0.0) 22%, rgba(8,10,14,0.0) 76%, rgba(8,10,14,0.44) 100%)",
        }}
      />

      {!hideHud && (headline || statVal) && (
        <div
          style={{
            position: "absolute",
            top: isVertical ? 164 : 48,
            left: isVertical ? 76 : 64,
            right: isVertical ? 76 : undefined,
            maxWidth: isVertical ? width - 152 : Math.round(width * 0.46),
            opacity: cardEnter,
            transform: `translate3d(0, ${Math.round((1 - cardEnter) * 16)}px, 0)`,
            zIndex: 16,
            pointerEvents: "none",
          }}
        >
          {statLabel && (
            <div style={{ textShadow: "0 2px 10px rgba(0,0,0,0.85)" }}>
              <HinglishText text={statLabel} sizePx={isVertical ? 22 : 16} variant="mono" weight={800} color="#FACC15" />
            </div>
          )}
          {statVal && (
            <div style={{ marginTop: 4, textShadow: "0 4px 18px rgba(0,0,0,0.9)" }}>
              <HinglishText text={statVal} sizePx={isVertical ? 62 : 48} variant="display" weight={900} color="#FFFFFF" />
            </div>
          )}
          {headline && headline !== statVal && (
            <div style={{ marginTop: 6, textShadow: "0 3px 14px rgba(0,0,0,0.9)" }}>
              <HinglishText text={headline} sizePx={isVertical ? 32 : 24} variant="body" weight={700} color="#F1F5F9" />
            </div>
          )}
          <div
            style={{
              marginTop: 10,
              height: 4,
              width: `${Math.round(underlineW * 0.36)}%`,
              minWidth: underlineW > 1 ? 64 : 0,
              borderRadius: 2,
              backgroundColor: "#FACC15",
              boxShadow: "0 0 12px rgba(250,204,21,0.45)",
            }}
          />
        </div>
      )}
    </AbsoluteFill>
  );
};

function resolveEngineBadge(beat: SceneModuleProps["beat"]): string {
  const eng = beat.visualData?.renderEngine;
  if (eng === "cpp-3d") return "C++20 RAY OPTICS";
  if (eng === "explainer-video") return "EXPLAINER 3D STAGE";
  if (eng === "vork") return "VORK PATH-TRACE";
  if (eng === "manim-ce") return "MANIM MATH ENGINE";
  if (eng === "mitsuba-3" || eng === "three-pathtracer") return "PATH-TRACED 3D";
  if (eng === "jolteon" || eng === "sculta-bonedry") return "SCULPTED / RIGGED 3D";
  if (eng === "ltx-video") return "LTX DIFFUSION CLIP";
  if (eng === "raw-edl") return "FOOTAGE NLE";
  if (eng === "claude-draw") return "PROCEDURAL ART CPU";
  if (eng === "codefilm-webgl") return "WEBGL2 60FPS";
  if (eng === "webgpu-vrooom") return "VROOOM WEBGPU SHADER";
  if (eng === "effectcraft") return "RUST EFFECTCRAFT";
  if (eng === "banana3-25d") return "2.5D LAYER PARALLAX";
  if (eng === "gl-transitions-remotion") return "GL TRANSITIONS";
  if (eng === "hyperframes") return "HYPERFRAMES HTML";
  if (eng === "prisma-cpu") return "PRISMA PATH-TRACED";
  return "3D EXHIBIT";
}

const DEDICATED_NATIVE_STAGES = new Set([
  "AnatomyXRay3D",
  "ChartDataRaceStage",
  "CodeIdeStage",
  "GsapMotionStage",
  "LottieRiveStage",
  "CanvasGenerativeStage",
  "PaperDoodleStage",
]);

const EXPLICIT_FULL_STAGE_ENGINES = new Set([
  "hyperframes",
  "prisma-cpu",
  "cpp-3d",
  "explainer-video",
  "webgpu-vrooom",
  "banana3-25d",
  "mitsuba-3",
  "three-pathtracer",
  "vork",
  "manim-ce",
  "codefilm-webgl",
]);

export const SceneRouter: React.FC<SceneModuleProps> = (props) => {
  const videoBroll = props.beat.visualData?.videoBrollPath;
  const isFullStageBroll = props.beat.visualData?.brollPresentation === "full_stage";
  const badgeText = resolveEngineBadge(props.beat);
  const hideHud = Boolean((props.beat.visualData as { hideFullStageHud?: boolean } | undefined)?.hideFullStageHud);
  const eng = String(props.beat.visualData?.renderEngine || "");
  const explicitExternalFullStage = isFullStageBroll && EXPLICIT_FULL_STAGE_ENGINES.has(eng);
  const handledInsideModule =
    !explicitExternalFullStage &&
    !hideHud &&
    (props.beat.visualModule === "SplitTalkingHead" ||
      (props.beat.visualModule === "ZOcclusionCounterHero" &&
        props.beat.visualData?.actionPreset !== "phone_to_petrol" &&
        props.beat.visualData?.actionPreset !== "petrol_to_port" &&
        props.beat.visualData?.actionPreset !== "tv_news_lock"));
  const protectDedicatedStage = !explicitExternalFullStage && DEDICATED_NATIVE_STAGES.has(props.beat.visualModule);

  if (videoBroll && isFullStageBroll && !handledInsideModule && !protectDedicatedStage) {
    return <EngineFullStage videoPath={videoBroll} beat={props.beat} palette={props.palette} badgeText={badgeText} />;
  }

  return (
    <AbsoluteFill>
      {renderPrimaryScene(props)}
      {videoBroll && !handledInsideModule && (
        <BrollExhibitOverlay videoPath={videoBroll} borderInk={props.palette.ink} badgeText={badgeText} />
      )}
    </AbsoluteFill>
  );
};
