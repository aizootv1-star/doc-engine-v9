import React from "react";
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { RoughHighlighter } from "../core/RoughHighlighter";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

/**
 * Thermal POS Audit Receipt + Archival Red Sea Maritime Chart & Hero Vessel Surge (`V02 / V17` Craft):
 * - Underlying etched maritime chart (`001_sc_red_sea_chart.jpg`) drifting slowly behind the audit sheet.
 * - Live rising `127 -> 257 SERVICES` surge meter beside crisp `ship_hero.png` vessel cutout.
 */
export const ThermalReceiptPrinter: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const isVertical = height > width;
  const roll = getCurveProgress(frame, fps, beat.motionCurve, beat.enterFrames, 0);

  const items = beat.visualData?.items?.length
    ? beat.visualData.items
    : [
        { label: "REPORTED SHARE", value: beat.visualData?.statValue || "DATA", highlight: true },
        { label: "PRIMARY RECORD", value: beat.claimRefs?.[0] || "C01", highlight: false },
      ];

  const surgeVal = Math.round(
    interpolate(frame, [4, Math.max(24, beatFrames * 0.72)], [127, 257], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }),
  );
  const barRatio = (surgeVal - 127) / (257 - 127);

  return (
    <AbsoluteFill style={{ backgroundColor: "#EBE4D5", overflow: "hidden" }}>
      {/* Tactile Archival Red Sea Bathymetry Chart Table Backdrop */}
      <AbsoluteFill style={{ opacity: 0.28 }}>
        <Img
          src={staticFile("episodes/chokepoint-60s/assets_raw/001_sc_red_sea_chart.jpg")}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: `scale(${(1.04 + frame * 0.0012).toFixed(4)})`,
          }}
        />
      </AbsoluteFill>

      <AbsoluteFill
        style={{
          padding: isVertical ? "110px 64px 300px" : "56px 80px 110px",
          display: "flex",
          flexDirection: isVertical ? "column" : "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 32,
        }}
      >
        {/* Left: Dark Maritime Surge Card with Real Vessel Cutout & Rising 127 -> 257 Counter */}
        <div
          style={{
            flex: isVertical ? "0 0 auto" : "0 0 40%",
            width: isVertical ? "100%" : undefined,
            backgroundColor: "#0B1E2D",
            border: `3px solid ${palette.ink}`,
            boxShadow: `10px 10px 0 ${palette.danger}`,
            padding: 26,
            position: "relative",
            overflow: "hidden",
          }}
        >
          <HinglishText text="EAST HORMUZ VESSEL SURGE" sizePx={18} variant="mono" color="#38BDF8" />
          <div style={{ display: "flex", alignItems: "baseline", gap: 14, marginTop: 8 }}>
            <HinglishText text={`${surgeVal}`} sizePx={78} variant="display" color="#FDE047" />
            <HinglishText text="LINES (+102%)" sizePx={22} variant="mono" color="#FBF8F0" />
          </div>

          {/* Animated Bar Meter 127 -> 257 */}
          <div style={{ width: "100%", height: 14, backgroundColor: "#1E293B", border: "2px solid #38BDF8", marginTop: 8 }}>
            <div style={{ width: `${Math.round(48 + barRatio * 52)}%`, height: "100%", backgroundColor: "#C8321A" }} />
          </div>

          {/* High-craft Cutout Cargo Ship sailing gently */}
          <div style={{ marginTop: 14, height: isVertical ? 140 : 175, display: "flex", justifyContent: "center" }}>
            <Img
              src={staticFile("episodes/chokepoint-60s/assets_cutout/ship_hero.png")}
              style={{
                height: "100%",
                width: "auto",
                objectFit: "contain",
                transform: `translate3d(${Math.round(-12 + barRatio * 24)}px, ${Math.sin(frame * 0.14) * 3}px, 0)`,
                filter: "drop-shadow(0 0 2px #FBF8F0)",
              }}
            />
          </div>
        </div>

        {/* Right: Rolling Perforated Audit Receipt */}
        <div
          style={{
            flex: isVertical ? "0 0 auto" : "1 1 54%",
            width: isVertical ? "100%" : undefined,
            backgroundColor: "#FBF8F0",
            border: `3px solid ${palette.ink}`,
            borderTop: `10px dashed ${palette.ink}`,
            boxShadow: `10px 10px 0 ${palette.ink}`,
            padding: isVertical ? 30 : "34px 130px 34px 36px",
            transform: `translate3d(0, ${Math.round((1 - roll) * 80)}px, 0)`,
            opacity: Math.min(1, roll * 1.4),
          }}
        >
          <div style={{ borderBottom: `2px dashed ${palette.ink}`, paddingBottom: 14, marginBottom: 18 }}>
            <HinglishText text="AUDIT RECEIPT // LEDGER LOG" sizePx={18} variant="mono" color={palette.accent} />
            <HinglishText
              text={beat.typography?.headline || "FINANCIAL TRAIL"}
              sizePx={isVertical ? 58 : 48}
              variant="display"
              color={palette.ink}
            />
            <RoughHighlighter width={280} height={16} kind="underline" color={palette.danger} startFrame={12} />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {items.map((row, idx) => {
              const rowP = getCurveProgress(frame, fps, "LINEAR_TICK", 10, idx * 8);
              return (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "baseline",
                    opacity: rowP,
                    padding: "10px 14px",
                    backgroundColor: row.highlight ? "rgba(200,50,26,0.12)" : "transparent",
                    borderLeft: row.highlight ? `6px solid ${palette.danger}` : "6px solid transparent",
                  }}
                >
                  <HinglishText text={row.label} sizePx={isVertical ? 32 : 23} variant="mono" color={palette.ink} />
                  <HinglishText
                    text={row.value}
                    sizePx={isVertical ? 38 : 28}
                    variant="mono"
                    weight={700}
                    color={row.highlight ? palette.danger : palette.ink}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
