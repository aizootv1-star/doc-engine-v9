import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { V9_FONTS } from "../core/fonts";
import { getCurveProgress } from "../core/motionCurves.v9";
import type { SceneModuleProps } from "./sceneTypes";

function resolveMediaDir(vd?: { mediaDir?: string; photoPath?: string }): string {
  if (vd?.mediaDir) return vd.mediaDir.replace(/\/+$/, "");
  if (vd?.photoPath && vd.photoPath.includes("/")) return vd.photoPath.replace(/\/[^/]+$/, "");
  return "";
}

/** Deterministic PRNG (zero Math.random). */
function detRand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/** Subtle vertical magazine fold + left film sprocket holes (REF_6 Meanwhile Mayank signature). */
const EditorialFilmOverlay: React.FC<{ globalT: number }> = ({ globalT }) => (
  <AbsoluteFill style={{ pointerEvents: "none", zIndex: 40 }}>
    {/* Paper-fold crease at 59% */}
    <div
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        left: "59%",
        width: 4,
        background:
          "linear-gradient(90deg, rgba(0,0,0,0.28) 0%, rgba(255,255,255,0.22) 55%, rgba(0,0,0,0.0) 100%)",
      }}
    />
    {/* Left film sprocket strip */}
    {Array.from({ length: 12 }).map((_, i) => (
      <div
        key={i}
        style={{
          position: "absolute",
          left: 16,
          top: 90 + i * 155 + Math.sin(globalT * 0.4 + i) * 1.5,
          width: 14,
          height: 22,
          borderRadius: 6,
          backgroundColor: "rgba(0,0,0,0.22)",
          boxShadow: "inset 0 1px 2px rgba(0,0,0,0.45), 0 1px 0 rgba(255,255,255,0.12)",
        }}
      />
    ))}
    {/* Subtle floating dust motes (4-plane depth texture) */}
    {Array.from({ length: 16 }).map((_, i) => {
      const bx = detRand(i * 3.1) * 1080;
      const by = ((detRand(i * 7.7) * 1920 - globalT * (28 + (i % 4) * 16)) % 1920 + 1920) % 1920;
      const sz = 4 + (i % 5) * 3;
      return (
        <div
          key={i}
          style={{
            position: "absolute",
            left: bx + Math.sin(globalT * 0.9 + i) * 18,
            top: by,
            width: sz,
            height: sz,
            borderRadius: "50%",
            backgroundColor: i % 2 === 0 ? "rgba(255,248,220,0.26)" : "rgba(255,255,255,0.16)",
          }}
        />
      );
    })}
    {/* Very soft outer vignette (keeps mid luma bright >= 70!) */}
    <AbsoluteFill
      style={{
        background:
          "radial-gradient(ellipse 78% 72% at 50% 50%, rgba(0,0,0,0) 48%, rgba(0,0,0,0.34) 100%)",
      }}
    />
  </AbsoluteFill>
);

/** Top-left 2-line condensed display hook title (exact REF_6/REF_8 hierarchy — ZERO boxes!). */
const MayankPunchTitle: React.FC<{
  kicker: string;
  headline: string;
  accentColor: string;
  enter: number;
}> = ({ kicker, headline, accentColor, enter }) => (
  <div
    style={{
      position: "absolute",
      top: 126,
      left: 62,
      right: 62,
      zIndex: 35,
      display: "flex",
      flexDirection: "column",
      gap: 2,
      opacity: Math.min(1, enter * 1.3),
      transform: `translate3d(${((1 - enter) * -38).toFixed(1)}px, 0, 0)`,
      pointerEvents: "none",
    }}
  >
    <div
      style={{
        fontFamily: V9_FONTS.stackDisplay,
        fontSize: 64,
        lineHeight: 0.98,
        letterSpacing: 1.5,
        color: "#FFFFFF",
        textShadow: "0 6px 20px rgba(0,0,0,0.58)",
      }}
    >
      {kicker}
    </div>
    <div
      style={{
        fontFamily: V9_FONTS.stackDisplay,
        fontSize: 124,
        lineHeight: 0.92,
        letterSpacing: 2,
        color: accentColor,
        textShadow: "0 10px 30px rgba(0,0,0,0.55)",
      }}
    >
      {headline}
    </div>
  </div>
);

/** Detailed SVG analog twin-bell alarm clock showing 3:00. */
const AnalogClockProp: React.FC<{ size: number; ringPhase: number }> = ({ size, ringPhase }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 240 240"
    style={{
      filter: "drop-shadow(0 28px 34px rgba(0,0,0,0.48))",
      transform: `rotate(${(Math.sin(ringPhase * 24) * 4.5).toFixed(2)}deg)`,
    }}
  >
    {/* Twin bells */}
    <ellipse cx="64" cy="48" rx="34" ry="22" transform="rotate(-32 64 48)" fill="#E0B14A" stroke="#7A5212" strokeWidth="6" />
    <ellipse cx="176" cy="48" rx="34" ry="22" transform="rotate(32 176 48)" fill="#E0B14A" stroke="#7A5212" strokeWidth="6" />
    <rect x="115" y="18" width="10" height="32" rx="4" fill="#B48424" />
    <circle cx="120" cy="20" r="9" fill="#FDE68A" stroke="#7A5212" strokeWidth="4" />
    {/* Feet */}
    <line x1="68" y1="202" x2="54" y2="226" stroke="#8C6214" strokeWidth="10" strokeLinecap="round" />
    <line x1="172" y1="202" x2="186" y2="226" stroke="#8C6214" strokeWidth="10" strokeLinecap="round" />
    {/* Body & cream face */}
    <circle cx="120" cy="128" r="88" fill="#D9A73E" stroke="#7A5212" strokeWidth="8" />
    <circle cx="120" cy="128" r="74" fill="#FFF7E4" />
    {Array.from({ length: 12 }).map((_, i) => {
      const a = (i * Math.PI) / 6;
      return (
        <line
          key={i}
          x1={120 + Math.sin(a) * 58}
          y1={128 - Math.cos(a) * 58}
          x2={120 + Math.sin(a) * 68}
          y2={128 - Math.cos(a) * 68}
          stroke={i % 3 === 0 ? "#1F160A" : "#78664B"}
          strokeWidth={i % 3 === 0 ? 5 : 2.5}
          strokeLinecap="round"
        />
      );
    })}
    {/* 3:00 hands */}
    <line x1="120" y1="128" x2="120" y2="74" stroke="#18120B" strokeWidth="7" strokeLinecap="round" />
    <line x1="120" y1="128" x2="162" y2="128" stroke="#B91C1C" strokeWidth="8" strokeLinecap="round" />
    <circle cx="120" cy="128" r="8" fill="#B91C1C" />
  </svg>
);

/** Shaded multi-lobe anatomical brain SVG (rich gyri/sulci folds + cerebellum + brainstem). */
const BrainVectorProp: React.FC<{ size: number; power: number; pulse: number }> = ({ size, power, pulse }) => {
  const glow = power > 0.15 ? `drop-shadow(0 0 ${Math.round(32 * power)}px rgba(56,189,248,${(0.75 * power).toFixed(2)})) drop-shadow(0 24px 32px rgba(0,0,0,0.45))` : "drop-shadow(0 24px 32px rgba(0,0,0,0.52))";
  const baseA = power > 0.35 ? "#F8C9BE" : "#9AA3B2";
  const baseB = power > 0.35 ? "#C97C72" : "#535B6B";
  const groove = power > 0.35 ? "#7C3B3A" : "#2D3340";
  const nodeColor = power > 0.15 ? "#7DD3FC" : "#475569";
  return (
    <svg width={size} height={size * 0.82} viewBox="0 0 300 246" style={{ filter: glow }}>
      <defs>
        <radialGradient id="brCortex" cx="38%" cy="32%" r="68%">
          <stop offset="0%" stopColor={baseA} />
          <stop offset="68%" stopColor={baseB} />
          <stop offset="100%" stopColor={groove} />
        </radialGradient>
      </defs>
      {/* Brainstem */}
      <path d="M132 174 C132 198 128 220 120 236 L154 238 C156 218 160 198 164 176 Z" fill={baseB} stroke={groove} strokeWidth="3.5" />
      {/* Cerebellum */}
      <ellipse cx="192" cy="176" rx="46" ry="30" fill={baseB} stroke={groove} strokeWidth="3.5" />
      {[164, 174, 184, 194].map((y) => (
        <path key={y} d={`M152 ${y} Q192 ${y + 6} 234 ${y - 2}`} fill="none" stroke={groove} strokeWidth="2.8" opacity="0.65" />
      ))}
      {/* Main folded cerebrum silhouette */}
      <path
        d="M66 156 C38 148 24 120 30 92 C34 66 56 44 86 38 C98 20 128 14 152 24 C174 14 208 20 226 38 C254 44 274 72 272 104 C272 132 252 154 224 158 C206 168 182 162 164 170 C142 178 112 178 92 166 C80 166 72 162 66 156 Z"
        fill="url(#brCortex)"
        stroke={groove}
        strokeWidth="4.5"
        strokeLinejoin="round"
      />
      {/* Organic cortical gyri/sulci convolutions */}
      <g fill="none" stroke={groove} strokeWidth="4.2" strokeLinecap="round" opacity="0.72">
        <path d="M52 104 C66 84 92 94 102 72 C110 54 134 52 146 68" />
        <path d="M72 58 C88 72 114 66 126 84 C138 102 120 116 102 116 C82 116 68 130 62 142" />
        <path d="M138 40 C156 54 180 42 198 58 C216 74 202 98 180 96 C160 94 144 108 152 126 C160 144 190 144 214 134" />
        <path d="M214 48 C236 62 248 84 236 108 C226 124 238 140 248 142" />
        <path d="M88 146 C108 132 130 142 148 152 C168 162 194 156 218 150" />
        <path d="M142 74 C162 68 178 78 190 66" />
        <path d="M46 124 C66 120 80 108 98 104" />
      </g>
      {/* Subtle specular sheen on cortex */}
      <ellipse cx="118" cy="56" rx="48" ry="18" fill="#FFFFFF" opacity={power > 0.35 ? 0.24 : 0.08} transform="rotate(-14 118 56)" />
      {/* Active neural synaptic nodes when ON */}
      {[[92, 82], [136, 70], [182, 68], [220, 96], [108, 124], [164, 122], [198, 134]].map(([cx, cy], idx) => (
        <circle
          key={idx}
          cx={cx}
          cy={cy}
          r={power > 0.15 ? 7 + pulse * 4 : 0}
          fill={nodeColor}
          opacity={Math.max(0, power * 0.92)}
        />
      ))}
    </svg>
  );
};

/** Shaded biconcave red blood cell disc for 3-plane parallax flow. */
const RbcDisc: React.FC<{ size: number; angle: number; blurPx: number; opacity: number }> = ({
  size,
  angle,
  blurPx,
  opacity,
}) => (
  <svg
    width={size}
    height={size * 0.64}
    viewBox="0 0 120 76"
    style={{
      transform: `rotate(${angle.toFixed(1)}deg)`,
      filter: `${blurPx > 0.2 ? `blur(${blurPx.toFixed(1)}px) ` : ""}drop-shadow(0 16px 20px rgba(0,0,0,0.42))`,
      opacity,
    }}
  >
    <defs>
      <radialGradient id="rbcGrad" cx="42%" cy="38%" r="62%">
        <stop offset="0%" stopColor="#FF5A4E" />
        <stop offset="48%" stopColor="#C81E1E" />
        <stop offset="100%" stopColor="#650B0B" />
      </radialGradient>
    </defs>
    <ellipse cx="60" cy="38" rx="54" ry="33" fill="url(#rbcGrad)" />
    <ellipse cx="60" cy="39" rx="28" ry="13" fill="#4C0606" opacity="0.58" />
    <ellipse cx="42" cy="20" rx="18" ry="5" fill="#FCA5A5" opacity="0.45" transform="rotate(-10 42 20)" />
  </svg>
);

/**
 * Pure-Code 2.5D After-Effects Layered Cutout Stage (`mayank_heart_*`).
 *
 * ZERO AI video. ZERO boxed HUD cards. ZERO dark crushed void.
 * Mirrors REF_6/REF_8 (Meanwhile Mayank): rich per-shot color worlds, 4-plane parallax,
 * razor-sharp chroma-matted PNG props with directional shadows, SVG glowing traces,
 * non-stop camera rig, top-left 2-line condensed punch titles, and paper-fold/sprocket texture.
 */
export const MayankHeart25DStage: React.FC<SceneModuleProps> = ({ beat, globalFrame }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const preset = beat.visualData?.gsapPreset || "mayank_heart_01_sleep";
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const p = Math.min(1, frame / Math.max(1, beatFrames - 1));
  const t = frame / Math.max(1, fps);
  const globalT = globalFrame / Math.max(1, fps);

  const mediaDir = resolveMediaDir(beat.visualData);
  const asset = (name: string) => (mediaDir ? staticFile(`${mediaDir}/${name}`) : "");

  const enter = getCurveProgress(frame, fps, "POP_OVER", 12, 0);
  const slam = getCurveProgress(frame, fps, "SPRING_SLAM", 14, 0);

  const kicker = beat.typography?.kicker || "03:00 AM";
  const headline = beat.typography?.headline || "BRAIN OFF";

  // Heart lub-dub squash-and-stretch (1x slow / 2x fast when vagus wire snipped or brake released!)
  const calcLubDub = (freqHz: number) => {
    const ph = (globalT * freqHz) % 1;
    const lub = Math.exp(-Math.pow((ph - 0.12) / 0.06, 2));
    const dub = 0.55 * Math.exp(-Math.pow((ph - 0.30) / 0.055, 2));
    return lub + dub;
  };

  // === S01: 03:00 AM — BRAIN OFF (Midnight Teal Bokeh + Clock + Brain Power-Down + Hand Flip Switch) ===
  if (preset === "mayank_heart_01_sleep") {
    const power = interpolate(p, [0.18, 0.56], [1, 0.06], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    const bgX = interpolate(p, [0, 1], [-22, 26]);
    const bgScale = interpolate(p, [0, 1], [1.08, 1.24]);
    const whipZoom = interpolate(p, [0.84, 1.0], [1, 1.38], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.in(Easing.cubic) });
    const handY = interpolate(slam, [0, 1], [540, 10]);
    const switchOn = p < 0.42;

    return (
      <AbsoluteFill style={{ backgroundColor: "#114A59", overflow: "hidden", transform: `scale(${whipZoom.toFixed(3)})` }}>
        {/* Plane 1: Blurred bright teal bedroom BG */}
        <AbsoluteFill style={{ transform: `translate3d(${bgX.toFixed(1)}px, 0, 0) scale(${bgScale.toFixed(3)})` }}>
          <Img src={asset("bg_sleep.jpg")} style={{ width: "100%", height: "100%", objectFit: "cover", filter: "blur(9px) brightness(1.55) saturate(1.25) hue-rotate(-8deg)" }} />
          <AbsoluteFill style={{ backgroundColor: "rgba(18, 92, 112, 0.52)" }} />
        </AbsoluteFill>

        {/* Plane 2: Analog 3:00 clock swinging in */}
        <div
          style={{
            position: "absolute",
            right: 54,
            top: 390,
            transform: `translate3d(${((1 - enter) * 260).toFixed(1)}px, ${(-p * 55).toFixed(1)}px, 0) scale(${(0.86 + p * 0.16).toFixed(3)})`,
            zIndex: 12,
          }}
        >
          <AnalogClockProp size={360} ringPhase={t} />
        </div>

        {/* Plane 2b: Glowing Brain powering OFF */}
        <div
          style={{
            position: "absolute",
            left: 56,
            top: 660,
            transform: `translate3d(${(p * 32).toFixed(1)}px, ${(-p * 26).toFixed(1)}px, 0) scale(${(0.95 + p * 0.12).toFixed(3)})`,
            zIndex: 15,
          }}
        >
          <BrainVectorProp size={420} power={power} pulse={Math.sin(t * 14) * 0.5 + 0.5} />
        </div>

        {/* Plane 3: Tactile toggle switch flipping OFF */}
        <div
          style={{
            position: "absolute",
            right: 92,
            top: 900,
            width: 240,
            height: 112,
            borderRadius: 99,
            backgroundColor: switchOn ? "#0EA5E9" : "#334155",
            border: "6px solid #FFFFFF",
            boxShadow: "0 20px 36px rgba(0,0,0,0.45)",
            zIndex: 18,
          }}
        >
          <div
            style={{
              position: "absolute",
              top: 10,
              left: switchOn ? 132 : 12,
              width: 82,
              height: 82,
              borderRadius: "50%",
              backgroundColor: "#FFFFFF",
              boxShadow: "0 6px 14px rgba(0,0,0,0.35)",
            }}
          />
          <span
            style={{
              position: "absolute",
              top: 34,
              left: switchOn ? 30 : 114,
              fontFamily: V9_FONTS.stackDisplay,
              fontSize: 36,
              color: "#FFFFFF",
              letterSpacing: 1,
            }}
          >
            {switchOn ? "ON" : "OFF"}
          </span>
        </div>

        {/* Plane 4: Indian male open hand cutout sliding UP */}
        <Img
          src={asset("prop_hand_open.png")}
          style={{
            position: "absolute",
            right: -30,
            bottom: -140,
            height: 980,
            zIndex: 25,
            transform: `translate3d(${(-p * 34).toFixed(1)}px, ${handY.toFixed(1)}px, 0) rotate(${(-12 + p * 8).toFixed(1)}deg)`,
            filter: "drop-shadow(0 32px 44px rgba(0,0,0,0.52))",
          }}
        />

        <MayankPunchTitle kicker={kicker} headline={headline} accentColor="#7DD3FC" enter={enter} />
        <EditorialFilmOverlay globalT={globalT} />
      </AbsoluteFill>
    );
  }

  // === S02: STILL BEATING? (EXACT REF_6 Mustard Paper + Hand Cutout + Slamming Beating Heart!) ===
  if (preset === "mayank_heart_02_reveal") {
    const lub = calcLubDub(1.55);
    const heartY = interpolate(slam, [0, 1], [680, 0]);
    const handX = interpolate(enter, [0, 1], [320, 0]);
    const sweep = interpolate(p, [0, 1], [-45, 45]);
    const beatScale = 1.0 + lub * 0.14;

    return (
      <AbsoluteFill
        style={{
          background: "radial-gradient(ellipse 95% 80% at 50% 48%, #E6BA54 0%, #C8922D 58%, #8F6112 100%)",
          overflow: "hidden",
        }}
      >
        {/* Subtle rotating graphic sunburst rays (kinetic background motion!) */}
        <AbsoluteFill style={{ transform: `rotate(${(t * 9).toFixed(2)}deg) scale(1.7)`, opacity: 0.16, pointerEvents: "none" }}>
          <svg width="100%" height="100%" viewBox="-50 -50 100 100">
            {Array.from({ length: 12 }).map((_, i) => {
              const a = (i * 30 * Math.PI) / 180;
              return <polygon key={i} points={`0,0 ${Math.cos(a) * 90},${Math.sin(a) * 90} ${Math.cos(a + 0.22) * 90},${Math.sin(a + 0.22) * 90}`} fill="#FFF6D6" />;
            })}
          </svg>
        </AbsoluteFill>

        {/* Expanding pulse rings behind heart */}
        {[0, 0.33, 0.66].map((off) => {
          const rp = ((globalT * 0.95 + off) % 1);
          return (
            <div
              key={off}
              style={{
                position: "absolute",
                left: "44%",
                top: "52%",
                width: 520,
                height: 520,
                marginLeft: -260,
                marginTop: -260,
                borderRadius: "50%",
                border: `${Math.max(2, 10 * (1 - rp)).toFixed(1)}px solid rgba(153,27,27,${(0.55 * (1 - rp)).toFixed(2)})`,
                transform: `scale(${(0.55 + rp * 1.45).toFixed(3)})`,
                pointerEvents: "none",
              }}
            />
          );
        })}

        {/* Plane 2: Hand cutout entering from bottom-right pointing toward heart */}
        <Img
          src={asset("prop_hand_open.png")}
          style={{
            position: "absolute",
            right: -60,
            bottom: -150,
            height: 1020,
            zIndex: 14,
            transform: `translate3d(${(handX - p * 38).toFixed(1)}px, ${(p * -42).toFixed(1)}px, 0) rotate(${(-16 + p * 6).toFixed(1)}deg)`,
            filter: "drop-shadow(0 30px 38px rgba(0,0,0,0.44))",
          }}
        />

        {/* Plane 3: Hero anatomical heart cutout PNG slamming in + physical lub-dub beat! */}
        <div
          style={{
            position: "absolute",
            left: "8%",
            top: "27%",
            width: 680,
            height: 980,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 22,
            transform: `translate3d(${(sweep * 0.6).toFixed(1)}px, ${(heartY - p * 32).toFixed(1)}px, 0) scale(${(beatScale * (0.94 + p * 0.14)).toFixed(4)}) rotate(${(-4 + Math.sin(t * 2.2) * 3.5).toFixed(2)}deg)`,
          }}
        >
          <Img
            src={asset("prop_heart.png")}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "contain",
              filter: "drop-shadow(0 34px 42px rgba(68,26,0,0.52))",
            }}
          />
        </div>

        {/* Dynamic bottom heartbeat ribbon wave (bare SVG line, zero card box!) */}
        <svg
          width="1080"
          height="160"
          viewBox="0 0 1080 160"
          style={{ position: "absolute", bottom: 130, left: 0, zIndex: 28, pointerEvents: "none" }}
        >
          <path
            d={`M0,90 L${Array.from({ length: 55 }).map((_, i) => {
              const x = i * 20;
              const u = (((i / 55) * 2.4 - globalT * 1.1) % 1 + 1) % 1;
              const y = u > 0.30 && u < 0.36 ? 90 - 68 * Math.sin(((u - 0.30) / 0.06) * Math.PI) : u >= 0.36 && u < 0.40 ? 90 + 28 * Math.sin(((u - 0.36) / 0.04) * Math.PI) : 90;
              return `${x},${y.toFixed(1)}`;
            }).join(" L")}`}
            fill="none"
            stroke="#991B1B"
            strokeWidth="8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        <MayankPunchTitle kicker={kicker} headline={headline} accentColor="#991B1B" enter={enter} />
        <EditorialFilmOverlay globalT={globalT} />
      </AbsoluteFill>
    );
  }

  // === S03: CUT THE WIRE! (Royal Violet + Glowing Vagus Nerve + Chrome Surgical Scissors Snip + Sparks!) ===
  if (preset === "mayank_heart_03_snip") {
    const snipAt = 0.44;
    const isCut = p >= snipAt;
    const cutP = Math.max(0, Math.min(1, (p - snipAt) / 0.56));
    const lub = calcLubDub(isCut ? 3.1 : 1.4); // Instant 2x heart acceleration after nerve cut!
    const shake = isCut && p < snipAt + 0.14 ? Math.sin(frame * 2.6) * 20 * (1 - (p - snipAt) / 0.14) : 0;

    // Scissors slash diagonally from top-right to the wire midpoint (540, 860)
    const scX = p < snipAt
      ? interpolate(p, [0.06, snipAt], [620, 42], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) })
      : interpolate(p, [snipAt, 1], [42, -90], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    const scY = p < snipAt
      ? interpolate(p, [0.06, snipAt], [-220, 40], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) })
      : interpolate(p, [snipAt, 1], [40, -100], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    const scRot = p < snipAt ? interpolate(p, [0.06, snipAt], [28, -4], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : -16;

    return (
      <AbsoluteFill
        style={{
          background: "radial-gradient(ellipse 90% 80% at 50% 45%, #51309B 0%, #301B63 60%, #1C0F3B 100%)",
          overflow: "hidden",
          transform: `translate3d(${shake.toFixed(1)}px, ${(shake * 0.6).toFixed(1)}px, 0) scale(${(1.0 + p * 0.08).toFixed(3)})`,
        }}
      >
        {/* Plane 1: Tinted blurred anatomical torso parallax */}
        <AbsoluteFill style={{ transform: `translate3d(${(-p * 42).toFixed(1)}px, ${(p * 28).toFixed(1)}px, 0) scale(1.18)`, opacity: 0.28 }}>
          <Img src={asset("bg_vagus.jpg")} style={{ width: "100%", height: "100%", objectFit: "cover", filter: "blur(6px) saturate(1.4)" }} />
        </AbsoluteFill>

        {/* Plane 2: Brain SVG top-right (clear above scissor handle ring) */}
        <div style={{ position: "absolute", right: 78, top: 245, zIndex: 14, transform: `scale(${(0.95 + p * 0.08).toFixed(3)})` }}>
          <BrainVectorProp size={310} power={isCut ? 0.2 : 1.0} pulse={Math.sin(t * 10) * 0.5 + 0.5} />
        </div>

        {/* Plane 2b: Animated Glowing Vagus Nerve Cable (splits violently when cut!) */}
        <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: "absolute", inset: 0, zIndex: 16 }}>
          {!isCut ? (
            <>
              <path
                d="M780,530 C760,720 480,740 500,980 C510,1110 470,1180 460,1260"
                fill="none"
                stroke="#FACC15"
                strokeWidth="18"
                strokeLinecap="round"
                style={{ filter: "drop-shadow(0 0 18px #FACC15)" }}
              />
              {/* Traveling golden electric pulse beads */}
              {[0, 0.35, 0.7].map((off) => {
                const u = ((t * 1.4 + off) % 1);
                const bx = 780 * (1 - u) + 460 * u + Math.sin(u * Math.PI * 2) * 35;
                const by = 530 * (1 - u) + 1260 * u;
                return <circle key={off} cx={bx} cy={by} r="14" fill="#FFFFFF" />;
              })}
            </>
          ) : (
            <>
              {/* Upper severed half whipping up */}
              <path
                d={`M780,530 C760,670 ${(620 + cutP * 85).toFixed(1)},${(740 - cutP * 60).toFixed(1)} ${(585 + cutP * 110).toFixed(1)},${(810 - cutP * 90).toFixed(1)}`}
                fill="none"
                stroke="#FACC15"
                strokeWidth="16"
                strokeLinecap="round"
                opacity="0.7"
              />
              {/* Lower severed half whipping down */}
              <path
                d={`M${(490 - cutP * 75).toFixed(1)},${(960 + cutP * 65).toFixed(1)} C${(460 - cutP * 40).toFixed(1)},1110 470,1180 460,1260`}
                fill="none"
                stroke="#FF5A1F"
                strokeWidth="18"
                strokeLinecap="round"
                style={{ filter: "drop-shadow(0 0 22px #FF5A1F)" }}
              />
            </>
          )}
        </svg>

        {/* Plane 3: Spark explosion shards at snip point (545, 890)! */}
        {isCut && (
          <div style={{ position: "absolute", left: 545, top: 890, zIndex: 28, pointerEvents: "none" }}>
            {/* White flash ring */}
            {cutP < 0.28 && (
              <div
                style={{
                  position: "absolute",
                  left: -130,
                  top: -130,
                  width: 260,
                  height: 260,
                  borderRadius: "50%",
                  background: "radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(250,204,21,0.5) 45%, rgba(250,204,21,0) 75%)",
                  transform: `scale(${(0.5 + cutP * 5).toFixed(2)})`,
                  opacity: 1 - cutP / 0.28,
                }}
              />
            )}
            {Array.from({ length: 14 }).map((_, i) => {
              const ang = (i / 14) * Math.PI * 2 + 0.2;
              const dist = cutP * (180 + (i % 3) * 110);
              return (
                <div
                  key={i}
                  style={{
                    position: "absolute",
                    left: Math.cos(ang) * dist,
                    top: Math.sin(ang) * dist,
                    width: i % 2 === 0 ? 18 : 10,
                    height: i % 2 === 0 ? 18 : 34,
                    borderRadius: 6,
                    backgroundColor: i % 3 === 0 ? "#FFFFFF" : i % 2 === 0 ? "#FACC15" : "#FF5A1F",
                    transform: `rotate(${((ang * 180) / Math.PI).toFixed(1)}deg)`,
                    opacity: Math.max(0, 1 - cutP * 1.1),
                  }}
                />
              );
            })}
          </div>
        )}

        {/* Plane 3b: Heart cutout PNG (speeds up 2x AFTER snip!) */}
        <Img
          src={asset("prop_heart.png")}
          style={{
            position: "absolute",
            left: 165,
            bottom: 120,
            height: 690,
            zIndex: 20,
            transform: `scale(${(1 + lub * (isCut ? 0.20 : 0.10)).toFixed(4)}) rotate(${(isCut ? Math.sin(t * 20) * 4 : -4).toFixed(2)}deg)`,
            filter: `drop-shadow(0 28px 40px ${isCut ? "rgba(255,90,31,0.55)" : "rgba(0,0,0,0.55)"})`,
          }}
        />

        {/* Bare giant speed label right next to accelerated heart */}
        {isCut && (
          <div
            style={{
              position: "absolute",
              right: 72,
              bottom: 350,
              fontFamily: V9_FONTS.stackDisplay,
              fontSize: 108,
              lineHeight: 0.92,
              color: "#FF8A3D",
              textShadow: "0 8px 28px rgba(0,0,0,0.55)",
              zIndex: 26,
              transform: `scale(${(0.8 + Math.min(1, cutP * 4) * 0.24).toFixed(3)})`,
            }}
          >
            2× FASTER!
          </div>
        )}

        {/* Plane 4: Chrome surgical scissors cutout slashing diagonally */}
        <Img
          src={asset("prop_scissors.png")}
          style={{
            position: "absolute",
            left: 410,
            top: 470,
            width: 640,
            zIndex: 30,
            transform: `translate3d(${scX.toFixed(1)}px, ${scY.toFixed(1)}px, 0) rotate(${scRot.toFixed(1)}deg)`,
            filter: "drop-shadow(0 28px 34px rgba(0,0,0,0.58))",
          }}
        />

        <MayankPunchTitle kicker={kicker} headline={headline} accentColor="#FACC15" enter={enter} />
        <EditorialFilmOverlay globalT={globalT} />
      </AbsoluteFill>
    );
  }

  // === S04: NOT ENGINE — JUST A BRAKE (Clinical Teal Wood Slats + Steel Brake Pedal + Wire Release!) ===
  if (preset === "mayank_heart_04_brake") {
    const released = p > 0.45;
    const relP = Math.max(0, Math.min(1, (p - 0.45) / 0.22));
    const pedalAngle = released
      ? interpolate(relP, [0, 1], [18, -10], { easing: Easing.out(Easing.back(1.8)) })
      : interpolate(p, [0, 0.45], [0, 18], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    const bpmNum = Math.round(interpolate(p, [0.45, 0.80], [65, 110], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) }));
    const lub = calcLubDub(released ? 2.5 : 1.15);

    return (
      <AbsoluteFill
        style={{
          background: "linear-gradient(180deg, #1E7D7E 0%, #145B5E 55%, #0D3D40 100%)",
          overflow: "hidden",
        }}
      >
        {/* Subtle vertical wooden panel slats (REF_6 switchboard look!) */}
        <div style={{ position: "absolute", inset: 0, display: "flex", opacity: 0.2, pointerEvents: "none" }}>
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} style={{ flex: 1, borderRight: "3px solid #041D1F", background: i % 2 === 0 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)" }} />
          ))}
        </div>

        {/* Diagonal warm studio light sweep */}
        <div
          style={{
            position: "absolute",
            inset: -200,
            background: "linear-gradient(125deg, rgba(255,255,255,0) 35%, rgba(255,244,210,0.16) 50%, rgba(255,255,255,0) 65%)",
            transform: `translateX(${interpolate(p, [0, 1], [-420, 420]).toFixed(1)}px)`,
            pointerEvents: "none",
          }}
        />

        {/* Animated tension wire linking heart (left) straight into steel brake pedal shaft (right) */}
        <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: "absolute", inset: 0, zIndex: 14 }}>
          <path
            d={`M395,1030 Q595,${(released ? 1165 + Math.sin(t * 16) * 18 : 980).toFixed(1)} 825,${(975 - pedalAngle * 3.2).toFixed(1)}`}
            fill="none"
            stroke={released ? "#FF8A3D" : "#7DD3FC"}
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={released ? "28 18" : undefined}
            style={{ filter: `drop-shadow(0 0 16px ${released ? "#FF8A3D" : "#7DD3FC"})` }}
          />
        </svg>

        {/* Plane 2: Anatomical Heart Cutout (left) */}
        <Img
          src={asset("prop_heart.png")}
          style={{
            position: "absolute",
            left: 34,
            top: 710,
            height: 670,
            zIndex: 20,
            transform: `translate3d(${(-p * 18).toFixed(1)}px, ${(Math.sin(t * 2.5) * 14).toFixed(1)}px, 0) scale(${(0.95 + lub * (released ? 0.19 : 0.08)).toFixed(4)})`,
            filter: `drop-shadow(0 28px 40px ${released ? "rgba(255,107,74,0.5)" : "rgba(0,0,0,0.48)"})`,
          }}
        />

        {/* Plane 3: Ribbed Steel Car Brake Pedal Cutout (pivots from top mount!) */}
        <div
          style={{
            position: "absolute",
            right: 40,
            top: 560,
            width: 470,
            height: 760,
            transformOrigin: "62% 8%",
            transform: `rotate(${pedalAngle.toFixed(2)}deg) translate3d(${((1 - slam) * 280).toFixed(1)}px, 0, 0)`,
            zIndex: 24,
          }}
        >
          <Img
            src={asset("prop_brake_pedal.png")}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "contain",
              filter: "drop-shadow(0 30px 38px rgba(0,0,0,0.52))",
            }}
          />
        </div>

        {/* Bare giant BPM counter (ZERO box/card!) */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 185,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            zIndex: 30,
          }}
        >
          <div
            style={{
              fontFamily: V9_FONTS.stackDisplay,
              fontSize: 162,
              lineHeight: 0.88,
              color: released ? "#FDE047" : "#FFFFFF",
              textShadow: "0 12px 36px rgba(0,0,0,0.55)",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {bpmNum} <span style={{ fontSize: 64 }}>BPM</span>
          </div>
          <div
            style={{
              fontFamily: V9_FONTS.stackMono,
              fontSize: 32,
              fontWeight: 800,
              letterSpacing: 3,
              color: released ? "#FED7AA" : "#BAE6FD",
              textShadow: "0 4px 12px rgba(0,0,0,0.55)",
            }}
          >
            {released ? "BRAKE RELEASED ↑" : "BRAKE PRESSED"}
          </div>
        </div>

        <MayankPunchTitle kicker={kicker} headline={headline} accentColor="#FDBA74" enter={enter} />
        <EditorialFilmOverlay globalT={globalT} />
      </AbsoluteFill>
    );
  }

  // === S05: NONSTOP 1,00,000x (Fiery Terracotta Crimson + 3-Plane RBC Flow + Macro Beating Heart!) ===
  const lub = calcLubDub(2.1);
  const rbcSpecs = [
    { y: 240, spd: 260, sz: 110, plane: "bg", blur: 5, op: 0.55 },
    { y: 580, spd: 320, sz: 135, plane: "bg", blur: 4, op: 0.6 },
    { y: 1290, spd: 290, sz: 120, plane: "bg", blur: 4, op: 0.6 },
    { y: 1620, spd: 340, sz: 145, plane: "bg", blur: 5, op: 0.55 },
    { y: 420, spd: 460, sz: 185, plane: "mid", blur: 0, op: 0.92 },
    { y: 1080, spd: 420, sz: 170, plane: "mid", blur: 0, op: 0.9 },
    { y: 1450, spd: 510, sz: 190, plane: "mid", blur: 0, op: 0.92 },
    { y: 310, spd: 760, sz: 270, plane: "fg", blur: 8, op: 0.72 },
    { y: 1520, spd: 820, sz: 300, plane: "fg", blur: 9, op: 0.7 },
  ];

  return (
    <AbsoluteFill
      style={{
        background: "radial-gradient(ellipse 92% 82% at 50% 52%, #C44522 0%, #8E2A16 58%, #4F1309 100%)",
        overflow: "hidden",
      }}
    >
      {/* Plane 1: Bright warm artery texture panning continuously */}
      <AbsoluteFill style={{ transform: `translate3d(${(-p * 90).toFixed(1)}px, 0, 0) scale(1.22)`, opacity: 0.32 }}>
        <Img src={asset("bg_rbc.jpg")} style={{ width: "100%", height: "100%", objectFit: "cover", filter: "blur(5px) brightness(1.3) saturate(1.2)" }} />
      </AbsoluteFill>

      {/* Plane 1b: Distant RBC discs */}
      {rbcSpecs.filter((r) => r.plane === "bg").map((r, i) => {
        const x = ((detRand(i * 11.3) * 1400 + t * r.spd) % 1500) - 210;
        return (
          <div key={`bg-${i}`} style={{ position: "absolute", left: x, top: r.y + Math.sin(t * 2 + i) * 28, zIndex: 8 }}>
            <RbcDisc size={r.sz} angle={t * 40 + i * 55} blurPx={r.blur} opacity={r.op} />
          </div>
        );
      })}

      {/* Huge bare background display typography ("1,00,000") behind hero heart for Z-depth! */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 560,
          textAlign: "center",
          fontFamily: V9_FONTS.stackDisplay,
          fontSize: 228,
          lineHeight: 0.9,
          color: "rgba(253,224,71,0.28)",
          zIndex: 10,
          transform: `scale(${(0.9 + p * 0.22).toFixed(3)}) translateX(${(p * -30).toFixed(1)}px)`,
          pointerEvents: "none",
        }}
      >
        100K
      </div>

      {/* Plane 2: Mid sharp RBC discs */}
      {rbcSpecs.filter((r) => r.plane === "mid").map((r, i) => {
        const x = ((detRand(i * 5.7 + 1) * 1500 + t * r.spd) % 1600) - 260;
        return (
          <div key={`mid-${i}`} style={{ position: "absolute", left: x, top: r.y + Math.cos(t * 2.4 + i) * 32, zIndex: 14 }}>
            <RbcDisc size={r.sz} angle={-t * 55 + i * 70} blurPx={r.blur} opacity={r.op} />
          </div>
        );
      })}

      {/* Plane 3: Macro beating heart cutout zooming smoothly center-stage */}
      <div
        style={{
          position: "absolute",
          left: "10%",
          top: "26%",
          width: 860,
          height: 1060,
          zIndex: 20,
          transform: `scale(${((0.92 + p * 0.24) * (1 + lub * 0.14)).toFixed(4)}) rotate(${(-3 + p * 8).toFixed(2)}deg)`,
        }}
      >
        <Img
          src={asset("prop_heart.png")}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
            filter: "drop-shadow(0 38px 54px rgba(40,6,0,0.62))",
          }}
        />
      </div>

      {/* Plane 4: Fast foreground DOF-blurred RBC streaks */}
      {rbcSpecs.filter((r) => r.plane === "fg").map((r, i) => {
        const x = ((detRand(i * 9.2 + 2) * 1600 + t * r.spd) % 1750) - 350;
        return (
          <div key={`fg-${i}`} style={{ position: "absolute", left: x, top: r.y + Math.sin(t * 3 + i) * 40, zIndex: 26, pointerEvents: "none" }}>
            <RbcDisc size={r.sz} angle={t * 80 + i * 90} blurPx={r.blur} opacity={r.op} />
          </div>
        );
      })}

      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 180,
          textAlign: "center",
          fontFamily: V9_FONTS.stackDisplay,
          fontSize: 66,
          letterSpacing: 3,
          color: "#FFF7ED",
          textShadow: "0 8px 26px rgba(0,0,0,0.58)",
          zIndex: 32,
          transform: `scale(${(0.92 + Math.min(1, enter) * 0.08).toFixed(3)})`,
        }}
      >
        HAR ROZ · APNE DAM PAR
      </div>

      <MayankPunchTitle kicker={kicker} headline={headline} accentColor="#FDE047" enter={enter} />
      <EditorialFilmOverlay globalT={globalT} />
    </AbsoluteFill>
  );
};
