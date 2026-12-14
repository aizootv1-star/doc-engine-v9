import React from "react";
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

export const SceneRouter: React.FC<SceneModuleProps> = (props) => {
  const actionPreset = props.beat.visualData?.actionPreset;
  if (actionPreset === "phone_to_petrol" || actionPreset === "petrol_to_port") {
    return <PhoneToPetrolHook {...props} />;
  }
  if (actionPreset === "tv_news_lock") {
    return <LivingRoomTvNewsLock {...props} />;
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
    default:
      return <TornStripUnroll {...props} />;
  }
};
