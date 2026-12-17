import { useGsapTimeline } from "@remotion/gsap";
import gsap from "gsap";
import { CustomEase } from "gsap/CustomEase";
import { CustomWiggle } from "gsap/CustomWiggle";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { MorphSVGPlugin } from "gsap/MorphSVGPlugin";
import React from "react";
import { random } from "remotion";

let _pluginsRegistered = false;
function ensureGsapPlugins(): void {
  if (_pluginsRegistered) return;
  gsap.registerPlugin(MorphSVGPlugin, DrawSVGPlugin, MotionPathPlugin, CustomEase, CustomWiggle);
  CustomWiggle.create("v9StampWiggle", { wiggles: 5, type: "easeOut" });
  CustomEase.create("v9EditorialSnap", "0.16, 1, 0.3, 1");
  _pluginsRegistered = true;
}

export type GsapMorphPairId =
  | "barrel_to_coin"
  | "chip_to_globe"
  | "lock_to_shield"
  | "vault_to_key"
  | "factory_to_spark";

const MORPH_PATHS: Record<GsapMorphPairId, { startD: string; endD: string; fromLabel: string; toLabel: string }> = {
  barrel_to_coin: {
    // Stylized barrel silhouette -> round sovereign coin outline (single-M paths, fixed 180x180 viewBox)
    startD: "M 52 34 C 52 24, 128 24, 128 34 L 134 90 L 128 146 C 128 156, 52 156, 52 146 L 46 90 Z",
    endD: "M 90 26 C 126 26, 154 54, 154 90 C 154 126, 126 154, 90 154 C 54 154, 26 126, 26 90 C 26 54, 54 26, 90 26 Z",
    fromLabel: "CRUDE BARREL",
    toLabel: "WALLET COST",
  },
  chip_to_globe: {
    startD: "M 38 38 L 142 38 L 142 142 L 38 142 L 38 38 Z",
    endD: "M 90 24 C 128 24, 156 52, 156 90 C 156 128, 128 156, 90 156 C 52 156, 24 128, 24 90 C 24 52, 52 24, 90 24 Z",
    fromLabel: "SILICON DIE",
    toLabel: "GLOBAL NETWORK",
  },
  lock_to_shield: {
    startD: "M 44 64 L 136 64 L 136 148 L 44 148 L 44 64 Z",
    endD: "M 90 26 L 144 48 C 144 102, 122 138, 90 154 C 58 138, 36 102, 36 48 Z",
    fromLabel: "LOCKED ASSET",
    toLabel: "PROTECTION",
  },
  vault_to_key: {
    startD: "M 34 36 L 146 36 L 146 144 L 34 144 Z",
    endD: "M 54 56 C 72 56, 86 70, 86 88 L 154 88 L 154 108 L 132 108 L 132 122 L 114 122 L 114 108 L 84 108 C 76 120, 66 124, 54 124 C 36 124, 24 108, 24 90 C 24 72, 36 56, 54 56 Z",
    fromLabel: "LOCKED VAULT",
    toLabel: "CONTROL KEY",
  },
  factory_to_spark: {
    startD: "M 32 146 L 32 76 L 68 96 L 68 62 L 104 86 L 104 42 L 148 42 L 148 146 Z",
    endD: "M 90 22 L 108 68 L 156 76 L 118 106 L 128 154 L 90 128 L 52 154 L 62 106 L 24 76 L 72 68 Z",
    fromLabel: "HEAVY PLANT",
    toLabel: "ENERGY SPIKE",
  },
};

const GLYPH_POOL = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#$%";
const DEVANAGARI_RE = /[\u0900-\u097F]/;

/**
 * Seeded deterministic text reveal replacing unseeded `ScrambleTextPlugin` so parallel Remotion
 * cloud shards render identically AND Devanagari words never split mid-matra.
 */
export function deterministicDecryptText(target: string, progress: number, seedPrefix = "v9"): string {
  const clean = target.trim();
  if (!clean || progress >= 0.999) return clean;
  if (DEVANAGARI_RE.test(clean)) {
    const words = clean.split(/\s+/);
    const keepCount = Math.max(1, Math.round(progress * words.length));
    return words.slice(0, keepCount).join(" ");
  }
  const lockedCount = Math.floor(Math.max(0, Math.min(1, progress)) * clean.length);
  const stepBucket = Math.floor(progress * 24);
  let out = "";
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (ch === " " || i < lockedCount) {
      out += ch;
    } else {
      const idx = Math.floor(random(`${seedPrefix}-${i}-${stepBucket}`) * GLYPH_POOL.length);
      out += GLYPH_POOL[idx % GLYPH_POOL.length];
    }
  }
  return out;
}

export const GsapMorphSymbol: React.FC<{
  pair: GsapMorphPairId;
  sizePx?: number;
  fillHex?: string;
  strokeHex?: string;
  durationSec?: number;
}> = ({ pair, sizePx = 190, fillHex = "#C8321A", strokeHex = "#14110E", durationSec = 2.0 }) => {
  ensureGsapPlugins();
  const cfg = MORPH_PATHS[pair] || MORPH_PATHS.barrel_to_coin;

  const scope = useGsapTimeline<SVGSVGElement>(
    ({ timeline, selector }) => {
      const target = selector("[data-morph-shape]");
      timeline.to(target, {
        morphSVG: { shape: cfg.endD, shapeIndex: "auto" },
        fill: "#1D4E5F",
        duration: Math.max(0.6, durationSec * 0.55),
        ease: "v9EditorialSnap",
      });
    },
    { dependencies: [pair, durationSec] },
  );

  return (
    <svg ref={scope} width={sizePx} height={sizePx} viewBox="0 0 180 180" style={{ display: "block", overflow: "visible" }}>
      <rect x="8" y="8" width="164" height="164" rx="14" fill="#FBF8F0" stroke={strokeHex} strokeWidth="3" />
      <path data-morph-shape d={cfg.startD} fill={fillHex} stroke={strokeHex} strokeWidth="4" strokeLinejoin="round" />
    </svg>
  );
};

export const GsapDrawTracePanel: React.FC<{
  widthPx?: number;
  heightPx?: number;
  strokeHex?: string;
  nodeHex?: string;
  durationSec?: number;
}> = ({ widthPx = 560, heightPx = 220, strokeHex = "#C8321A", nodeHex = "#1546C0", durationSec = 2.6 }) => {
  ensureGsapPlugins();
  const routeD = "M 32 168 C 120 168, 145 48, 255 62 C 365 76, 395 162, 526 52";

  const scope = useGsapTimeline<SVGSVGElement>(
    ({ timeline, selector, scope }) => {
      const line = selector("[data-draw-line]");
      const runner = selector("[data-motion-node]");
      const guide = scope.querySelector<SVGPathElement>("[data-route-guide]");
      const dur = Math.max(0.8, durationSec * 0.72);
      timeline.fromTo(line, { drawSVG: "0%" }, { drawSVG: "100%", duration: dur, ease: "power2.inOut" }, 0);
      if (guide) {
        timeline.to(
          runner,
          {
            motionPath: {
              path: guide,
              align: guide,
              alignOrigin: [0.5, 0.5],
              autoRotate: true,
            },
            duration: dur,
            ease: "power2.inOut",
          },
          0,
        );
      }
    },
    { dependencies: [durationSec] },
  );

  return (
    <svg ref={scope} width={widthPx} height={heightPx} viewBox="0 0 560 220" style={{ display: "block" }}>
      <path data-route-guide d={routeD} fill="none" stroke="#14110E" strokeWidth="2" strokeDasharray="6 6" opacity="0.28" />
      <path data-draw-line d={routeD} fill="none" stroke={strokeHex} strokeWidth="5.5" strokeLinecap="round" />
      <g data-motion-node>
        <polygon points="-10,-7 12,0 -10,7" fill={nodeHex} stroke="#14110E" strokeWidth="2" />
      </g>
    </svg>
  );
};

export const GsapWiggleStamp: React.FC<{
  label: string;
  accentHex?: string;
}> = ({ label, accentHex = "#C8321A" }) => {
  ensureGsapPlugins();

  const scope = useGsapTimeline<HTMLDivElement>(
    ({ timeline, selector }) => {
      const el = selector("[data-wiggle-stamp]");
      timeline
        .fromTo(el, { scale: 1.45, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.28, ease: "power3.out" })
        .to(el, { rotation: 4, duration: 0.48, ease: "v9StampWiggle" }, 0.14);
    },
    { dependencies: [label] },
  );

  return (
    <div ref={scope} style={{ display: "inline-block" }}>
      <div
        data-wiggle-stamp
        style={{
          backgroundColor: "#FBF8F0",
          color: accentHex,
          border: `3px solid ${accentHex}`,
          boxShadow: "4px 4px 0 #14110E",
          padding: "8px 18px",
          fontWeight: 900,
          fontSize: 18,
          letterSpacing: "0.08em",
          transformOrigin: "50% 50%",
        }}
      >
        {label}
      </div>
    </div>
  );
};

export { MORPH_PATHS };
