import React from "react";
import { AbsoluteFill, Easing, interpolate, random, useCurrentFrame, useVideoConfig } from "remotion";
import { HinglishText } from "../core/HinglishTypography";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

function parseNumericValue(raw: string): number {
  const m = raw.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  return m ? parseFloat(m[0]) : 50;
}

interface CandlePoint {
  open: number;
  close: number;
  hi: number;
  lo: number;
}

function buildOhlcSeries(seedStr: string, count: number, bearish: boolean): CandlePoint[] {
  let price = bearish ? 72 : 32;
  const bias = bearish ? 0.62 : 0.38;
  const out: CandlePoint[] = [];
  for (let i = 0; i < count; i++) {
    const r1 = random(`${seedStr}-step-${i}`);
    const r2 = random(`${seedStr}-hi-${i}`);
    const r3 = random(`${seedStr}-lo-${i}`);
    const open = price;
    price = Math.max(10, Math.min(94, price + (r1 - bias) * 14));
    const close = price;
    out.push({
      open,
      close,
      hi: Math.min(98, Math.max(open, close) + r2 * 6 + 1.5),
      lo: Math.max(4, Math.min(open, close) - r3 * 6 - 1.5),
    });
  }
  return out;
}

/**
 * Animated Bar Chart Race / Data Comparison Stage (inspired by MIT iart-ai/motion-skills & video-shotcraft):
 * - Deterministic value interpolation per bar/card (`tabular-nums`, crisp 2px borders, zero blur).
 */
export const ChartDataRaceStage: React.FC<SceneModuleProps> = ({ beat, palette: _palette }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));

  // Settle bars fast (0-35% of beat) with expo.out, then HOLD settled target numbers cleanly for 65% of the beat!
  const settleEndFrame = Math.min(Math.max(18, beatFrames - 10), Math.max(22, Math.round(beatFrames * 0.35)));
  const growP = interpolate(frame, [4, settleEndFrame], [0.08, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.exp),
  });
  const enter = getCurveProgress(frame, fps, "SNAP_SETTLE", 14, 0);

  const stamp = beat.visualData?.stampText || "DATA RACE // VERIFIED";
  const headline = beat.typography?.headline || beat.visualData?.statValue || "SCALE COMPARISON";
  const rawItems = beat.visualData?.items?.length
    ? beat.visualData.items.slice(0, 5)
    : [
        { label: "SUPPLY DATA ITEMS", value: "0", highlight: true },
      ];

  const rawNums = rawItems.map((it) => Math.max(0, parseNumericValue(it.value)));
  const nums = rawNums.map((v) => Math.max(0.3, v));
  const maxVal = Math.max(...nums, 1);

  const isCandlestick =
    beat.visualData?.chartVariant === "candlestick" ||
    /candlestick|ohlc|stock|nifty|sensex|share price/i.test(`${beat.narration} ${headline}`);
  const bearish = /crash|drop|fall|wipeout|down|loss|-/i.test(`${beat.narration} ${headline} ${beat.visualData?.statValue || ""}`);
  const candles = isCandlestick ? buildOhlcSeries(beat.id || "candle", isVertical ? 14 : 20, bearish) : [];
  const cPlotW = isVertical ? Math.max(420, width - 160) : 1380;
  const cPlotH = isVertical ? 480 : 380;
  const cMin = candles.length ? Math.min(...candles.map((c) => c.lo)) - 3 : 0;
  const cMax = candles.length ? Math.max(...candles.map((c) => c.hi)) + 3 : 100;
  const mapY = (v: number) => cPlotH - ((v - cMin) / Math.max(1, cMax - cMin)) * cPlotH;
  const trendPath = candles
    .map((c, idx) => {
      const stepW = cPlotW / candles.length;
      const cx = idx * stepW + stepW * 0.5;
      return `${idx === 0 ? "M" : "L"} ${cx.toFixed(1)} ${mapY(c.close).toFixed(1)}`;
    })
    .join(" ");

  return (
    <AbsoluteFill
      style={{
        background: "radial-gradient(circle at 50% 28%, #1C1610 0%, #0C0E14 68%, #07080B 100%)",
        padding: isVertical ? "132px 56px 390px" : "56px 72px 132px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: isVertical ? 44 : 28,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          borderLeft: "5px solid #FACC15",
          paddingLeft: 20,
          opacity: Math.min(1, enter),
        }}
      >
        <HinglishText text={stamp} sizePx={isVertical ? 20 : 15} variant="mono" weight={800} color="#FACC15" />
        <div style={{ marginTop: 6 }}>
          <HinglishText text={headline} sizePx={isVertical ? 58 : 42} variant="display" weight={900} color="#FFFFFF" />
        </div>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: isVertical ? 42 : 26,
        }}
      >
        {isCandlestick ? (
          <div style={{ position: "relative", width: "100%", height: isVertical ? 520 : 380, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg
              viewBox={`0 0 ${cPlotW} ${cPlotH}`}
              style={{ width: "100%", height: "100%", overflow: "visible" }}
            >
              {[0.25, 0.5, 0.75].map((g, gi) => (
                <line
                  key={gi}
                  x1={0}
                  y1={cPlotH * g}
                  x2={cPlotW * Math.min(1, enter * 1.2)}
                  y2={cPlotH * g}
                  stroke="#FFFFFF"
                  strokeOpacity={0.14}
                  strokeDasharray="6 6"
                  strokeWidth={2}
                />
              ))}
              {candles.map((c, idx) => {
                const stepW = cPlotW / candles.length;
                const cw = stepW * 0.56;
                const cx = idx * stepW + (stepW - cw) / 2;
                const yHi = mapY(c.hi);
                const yLo = mapY(c.lo);
                const yTop = mapY(Math.max(c.open, c.close));
                const bodyH = Math.max(6, Math.abs(mapY(c.open) - mapY(c.close)));
                const isUp = c.close >= c.open;
                const barP = getCurveProgress(frame, fps, "POP_OVER", 12, idx * 2);
                const fill = isUp ? "#FACC15" : "#EF4444";
                const scaledH = bodyH * Math.max(0.05, Math.min(1, barP));
                return (
                  <g key={idx} opacity={Math.min(1, barP * 1.2)}>
                    <line
                      x1={cx + cw / 2}
                      y1={yHi}
                      x2={cx + cw / 2}
                      y2={yHi + (yLo - yHi) * Math.min(1, barP)}
                      stroke="#E2E8F0"
                      strokeWidth={3}
                    />
                    <rect
                      x={cx}
                      y={yTop + (bodyH - scaledH)}
                      width={cw}
                      height={scaledH}
                      rx={3}
                      fill={fill}
                    />
                  </g>
                );
              })}
              <path
                d={trendPath}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={4}
                strokeDasharray="2400"
                strokeDashoffset={2400 * (1 - growP)}
              />
            </svg>
          </div>
        ) : rawItems.map((item, idx) => {
          const targetNum = nums[idx];
          const rawValNum = rawNums[idx];
          const decimals = (item.value.match(/\d+\.(\d+)/)?.[1] || "").length;
          const barEnter = getCurveProgress(frame, fps, "POP_OVER", 12, idx * 3);
          const curPct = Math.max(2.5, (targetNum / maxVal) * 100) * growP * Math.min(1.04, barEnter);
          const animatedVal = rawValNum * growP;
          const animatedNum = decimals > 0 ? animatedVal.toFixed(decimals) : String(Math.round(animatedVal));
          const displaySuffix = item.value.replace(/^[^0-9.-]*/, "").replace(/-?\d+(?:\.\d+)?/, "");
          const displayPrefix = item.value.match(/^[^0-9.-]*/)?.[0] || "";
          const barColor = item.highlight
            ? "linear-gradient(90deg, #F59E0B 0%, #FACC15 100%)"
            : idx === 0
              ? "linear-gradient(90deg, #0EA5E9 0%, #38BDF8 100%)"
              : "linear-gradient(90deg, #EF4444 0%, #F87171 100%)";
          return (
            <div key={idx} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <HinglishText text={item.label} sizePx={isVertical ? 28 : 22} variant="mono" weight={800} color="#E2E8F0" />
                <HinglishText
                  text={`${displayPrefix}${animatedNum}${displaySuffix}`}
                  sizePx={isVertical ? 54 : 38}
                  variant="display"
                  weight={900}
                  color={item.highlight ? "#FACC15" : idx === 0 ? "#38BDF8" : "#F87171"}
                />
              </div>
              <div
                style={{
                  width: "100%",
                  height: isVertical ? 40 : 32,
                  borderRadius: 999,
                  backgroundColor: "rgba(255,255,255,0.08)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${Math.max(5, Math.min(100, curPct)).toFixed(1)}%`,
                    height: "100%",
                    borderRadius: 999,
                    background: barColor,
                    boxShadow: item.highlight ? "0 0 24px rgba(250,204,21,0.45)" : undefined,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
