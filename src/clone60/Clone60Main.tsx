import React from "react";
import { AbsoluteFill, Audio, Easing, Img, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import { ensureV9Fonts } from "../core/fonts";
import { KineticWord } from "./KineticWord";
import { FlashBurnOverlay, MosaicWipeOverlay } from "./MosaicWipe";
import { PixelCompanion, PixelDetective } from "./PixelMascots";

/**
 * Exact 60-Second (`1800` frames @ 30fps, 1920x1080) Remotion Clone
 * reproducing the Miftahul/Claude Viral Motion Graphics Explainer (`0s..60s`).
 */
export const Clone60Main: React.FC<{ audioPath?: string }> = ({
  audioPath = "episodes/miftahul-clone-60s/audio/master_clone60.wav",
}) => {
  ensureV9Fonts();
  const frame = useCurrentFrame();

  return (
    <AbsoluteFill style={{ backgroundColor: "#060608", overflow: "hidden" }}>
      <Audio src={staticFile(audioPath)} />

      {/* 0.0s - 2.8s (0..84): Meadow Desk -> "This video went VIRAL" */}
      <Sequence from={0} durationInFrames={84}>
        <AbsoluteFill>
          <Img
            src={staticFile("assets/clone60/bg_meadow_desk.jpg")}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `scale(${(1.0 + (frame / 84) * 0.14).toFixed(4)})`,
            }}
          />
          <div style={{ position: "absolute", top: 140, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 28 }}>
            <KineticWord text="This" startFrame={4} sizePx={96} />
            <KineticWord text="video" startFrame={16} sizePx={96} />
            <KineticWord text="went" startFrame={28} sizePx={96} />
          </div>
          <div style={{ position: "absolute", bottom: 130, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
            <KineticWord text="VIRAL" startFrame={38} variant="color_3d" sizePx={148} />
          </div>
        </AbsoluteFill>
      </Sequence>

      {/* 2.8s - 8.0s (84..240): Orange Glow Stage + Detective + "everyone's asking... WRONG QUESTION." */}
      <Sequence from={84} durationInFrames={156}>
        <AbsoluteFill
          style={{
            background:
              frame - 84 >= 114
                ? "radial-gradient(circle at 38% 50%, #DC2626 0%, #450A0A 80%)"
                : "radial-gradient(circle at 38% 50%, #EA580C 0%, #7C2D12 58%, #1C0A04 100%)",
          }}
        >
          <div style={{ position: "absolute", left: 280, top: 340 }}>
            <PixelDetective pose={frame - 84 >= 114 ? "floating" : "idle"} scale={15} />
          </div>
          <div style={{ position: "absolute", right: 200, top: 280, width: 820, display: "flex", flexWrap: "wrap", gap: 20 }}>
            {frame - 84 < 114 ? (
              <>
                <KineticWord text="everyone's" startFrame={8} sizePx={68} />
                <KineticWord text="asking" startFrame={18} sizePx={68} />
                <KineticWord text="the SAME thing:" startFrame={28} variant="whip_slam" sizePx={64} />
                <KineticWord text="What's the prompt?" startFrame={56} variant="color_3d" sizePx={66} />
              </>
            ) : (
              <>
                <KineticWord text="WRONG" startFrame={116} variant="whip_slam" sizePx={110} color="#FFFFFF" />
                <KineticWord text="QUESTION." startFrame={124} sizePx={104} color="#FEF08A" />
              </>
            )}
          </div>
        </AbsoluteFill>
      </Sequence>

      {/* 8.0s - 11.0s (240..330): Black Stage -> "Because Claude didn't make this. Not alone." */}
      <Sequence from={240} durationInFrames={90}>
        <AbsoluteFill style={{ backgroundColor: "#040406", justifyContent: "center", alignItems: "center" }}>
          <div style={{ display: "flex", gap: 22, alignItems: "center" }}>
            <KineticWord text="Because" startFrame={4} sizePx={84} />
            <KineticWord text="Claude" startFrame={14} variant="red_pill" sizePx={84} />
            <KineticWord text="didn't make" startFrame={26} variant="red_pill" sizePx={84} />
            <KineticWord text="this." startFrame={38} sizePx={84} />
          </div>
          <div style={{ marginTop: 48 }}>
            <KineticWord text="Not alone." startFrame={56} variant="binary_decode" sizePx={64} color="#94A3B8" />
          </div>
        </AbsoluteFill>
      </Sequence>

      {/* 11.0s - 15.0s (330..450): Dark Desk + Companion + "cool motion video AND YOU GET SLOP." */}
      <Sequence from={330} durationInFrames={120}>
        <AbsoluteFill style={{ background: "radial-gradient(circle at 60% 35%, #451A03 0%, #09090B 80%)" }}>
          <div style={{ position: "absolute", left: 190, bottom: 160 }}>
            <PixelCompanion scale={16} />
          </div>
          <div style={{ position: "absolute", right: 160, top: 240, width: 920, display: "flex", flexWrap: "wrap", gap: 20 }}>
            <KineticWord text="Ask it for a" startFrame={6} sizePx={70} />
            <KineticWord text='"cool motion video"' startFrame={18} variant="color_3d" sizePx={66} />
          </div>
          <div style={{ position: "absolute", left: 520, bottom: 160, display: "flex", gap: 24, alignItems: "center" }}>
            <KineticWord text="AND YOU GET" startFrame={62} sizePx={64} />
            <KineticWord text="SLOP." startFrame={78} variant="color_3d" sizePx={116} />
          </div>
        </AbsoluteFill>
      </Sequence>

      {/* 15.0s - 24.5s (450..735): Director Miftahul -> Isometric Skill Workspace */}
      <Sequence from={450} durationInFrames={285}>
        <AbsoluteFill style={{ background: "linear-gradient(180deg, #1E1B18 0%, #09090B 100%)" }}>
          <div style={{ position: "absolute", left: 140, bottom: 120 }}>
            <PixelDetective pose="pointing" scale={17} />
          </div>
          <div style={{ position: "absolute", right: 120, top: 150, width: 980, display: "flex", flexDirection: "column", gap: 24 }}>
            <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
              <KineticWord text="The difference?" startFrame={6} sizePx={68} />
              <KineticWord text="A DIRECTOR." startFrame={26} variant="red_pill" sizePx={68} />
            </div>
            <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
              <KineticWord text="His name's" startFrame={64} sizePx={62} />
              <KineticWord text="MIFTAHUL" startFrame={76} variant="whip_slam" sizePx={82} color="#EF4444" />
            </div>
            {/* Simulated Terminal SKILL.md Window */}
            <div
              style={{
                backgroundColor: "#0F172A",
                border: "3px solid #334155",
                borderRadius: 12,
                padding: 28,
                boxShadow: "0 20px 50px rgba(0,0,0,0.75)",
              }}
            >
              <div style={{ fontFamily: "V9Mono, monospace", fontSize: 22, color: "#38BDF8" }}>SKILL.md — Directing Rules</div>
              <div style={{ fontFamily: "V9Mono, monospace", fontSize: 24, color: "#E2E8F0", marginTop: 12 }}>
                1. Story first, then style · 2. Kinetic word sync · 3. No static holds
              </div>
            </div>
            <div style={{ display: "flex", gap: 20 }}>
              <KineticWord text="Same AI," startFrame={190} sizePx={72} />
              <KineticWord text="different DIRECTOR." startFrame={210} variant="red_pill" sizePx={68} />
            </div>
          </div>
        </AbsoluteFill>
      </Sequence>

      {/* 24.5s - 32.0s (735..960): Same Skill -> Exact Level */}
      <Sequence from={735} durationInFrames={225}>
        <AbsoluteFill style={{ background: "radial-gradient(circle at 28% 50%, #3F1D10 0%, #09090B 82%)" }}>
          <div style={{ position: "absolute", left: 160, bottom: 110 }}>
            <PixelDetective pose="idle" scale={18} />
          </div>
          <div style={{ position: "absolute", right: 140, top: 230, width: 980, display: "flex", flexWrap: "wrap", gap: 22 }}>
            <KineticWord text="Made with that" startFrame={8} sizePx={72} />
            <KineticWord text="same skill," startFrame={26} variant="red_pill" sizePx={72} />
            <KineticWord text="which means YOU can make videos" startFrame={74} sizePx={66} />
            <KineticWord text="at this exact LEVEL." startFrame={136} variant="color_3d" sizePx={74} />
          </div>
        </AbsoluteFill>
      </Sequence>

      {/* 32.0s - 38.0s (960..1140): Cozy Night Studio + Over 500 People + Tutorial */}
      <Sequence from={960} durationInFrames={180}>
        <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 45%, #1E293B 0%, #05080F 100%)" }}>
          <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap: 28 }}>
            <div style={{ display: "flex", gap: 22, alignItems: "center" }}>
              <KineticWord text="Over" startFrame={8} sizePx={78} />
              <KineticWord text="500" startFrame={18} variant="color_3d" sizePx={110} />
              <KineticWord text="people already have it." startFrame={32} sizePx={78} />
            </div>
            <div style={{ display: "flex", gap: 22, alignItems: "center", marginTop: 20 }}>
              <KineticWord text="It's already the" startFrame={95} sizePx={74} />
              <KineticWord text="TUTORIAL." startFrame={115} variant="red_pill" sizePx={88} />
            </div>
          </div>
        </AbsoluteFill>
      </Sequence>

      {/* 38.0s - 40.5s (1140..1215): Heaven Clouds + "So, LET'S COOK." */}
      <Sequence from={1140} durationInFrames={75}>
        <AbsoluteFill>
          <Img
            src={staticFile("assets/clone60/bg_heaven_clouds.jpg")}
            style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${(1.0 + ((frame - 1140) / 75) * 0.22).toFixed(4)})` }}
          />
          <div style={{ position: "absolute", left: 200, bottom: 130 }}>
            <PixelCompanion scale={14} happy />
          </div>
          <div style={{ position: "absolute", inset: 0, justifyContent: "center", alignItems: "center", display: "flex", gap: 24 }}>
            <KineticWord text="So," startFrame={4} sizePx={96} />
            <KineticWord text="LET'S COOK." startFrame={14} variant="whip_slam" sizePx={130} color="#FDE047" />
          </div>
        </AbsoluteFill>
      </Sequence>

      {/* 40.5s - 46.0s (1215..1380): Monochrome Deep Space Particle Moon + "none of this works for you" */}
      <Sequence from={1215} durationInFrames={165}>
        <AbsoluteFill style={{ backgroundColor: "#040406", justifyContent: "center", alignItems: "center" }}>
          <div
            style={{
              width: 520,
              height: 520,
              borderRadius: "50%",
              background: "radial-gradient(circle at 42% 38%, #475569 0%, #1E293B 45%, #020617 100%)",
              border: "2px solid rgba(255,255,255,0.12)",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              alignItems: "center",
              padding: 40,
              textAlign: "center",
              gap: 16,
            }}
          >
            <KineticWord text="One thing I have to show you:" startFrame={6} sizePx={42} color="#CBD5E1" />
            <KineticWord text="none of this works for you." startFrame={72} variant="binary_decode" sizePx={48} color="#FFFFFF" />
          </div>
        </AbsoluteFill>
      </Sequence>

      {/* 46.0s - 60.0s (1380..1800): Red Carpet Stage -> NO MAGIC prompt -> COURSE $$$ -> TOP -> Skill File */}
      <Sequence from={1380} durationInFrames={420}>
        <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 65%, #7F1D1D 0%, #180608 75%, #050507 100%)" }}>
          {/* Red Carpet Ellipse */}
          <div
            style={{
              position: "absolute",
              bottom: 60,
              left: "18%",
              width: "64%",
              height: 170,
              borderRadius: "50%",
              background: "radial-gradient(circle, #DC2626 0%, #7F1D1D 70%, transparent 100%)",
              opacity: 0.72,
            }}
          />

          <div style={{ position: "absolute", left: 320, bottom: 130 }}>
            <PixelDetective pose={frame - 1380 > 280 ? "arms_up" : "pointing"} scale={15} />
          </div>
          <div style={{ position: "absolute", right: 320, bottom: 135 }}>
            <PixelCompanion scale={13} happy />
          </div>

          <div style={{ position: "absolute", top: 150, left: 0, right: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 24 }}>
            {frame - 1380 < 105 ? (
              <div style={{ display: "flex", gap: 22 }}>
                <KineticWord text="There is" startFrame={6} sizePx={78} />
                <KineticWord text="NO MAGIC" startFrame={18} variant="red_pill" sizePx={82} />
                <KineticWord text="prompt." startFrame={32} sizePx={78} />
              </div>
            ) : frame - 1380 < 210 ? (
              <div style={{ display: "flex", gap: 22 }}>
                <KineticWord text="MIFTAHUL isn't selling you a" startFrame={110} sizePx={68} />
                <KineticWord text="COURSE $$$" startFrame={128} variant="color_3d" sizePx={74} />
              </div>
            ) : frame - 1380 < 305 ? (
              <div style={{ display: "flex", gap: 22 }}>
                <KineticWord text="His videos sit near" startFrame={216} sizePx={72} />
                <KineticWord text="THE TOP" startFrame={232} variant="whip_slam" sizePx={96} color="#EF4444" />
                <KineticWord text="of the market." startFrame={248} sizePx={72} />
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 20 }}>
                <div style={{ display: "flex", gap: 22 }}>
                  <KineticWord text="He's giving you a" startFrame={310} sizePx={72} />
                  <KineticWord text="SKILL FILE." startFrame={326} variant="red_pill" sizePx={76} />
                </div>
                <KineticWord text="It's a full plugin." startFrame={360} variant="binary_decode" sizePx={60} color="#FDE047" />
              </div>
            )}
          </div>
        </AbsoluteFill>
      </Sequence>

      {/* Signature Mosaic Pixel Wipes & Flash Burns */}
      <MosaicWipeOverlay triggerFrame={446} durationFrames={10} />
      <MosaicWipeOverlay triggerFrame={560} durationFrames={10} />
      <FlashBurnOverlay triggerFrame={731} durationFrames={8} />
      <FlashBurnOverlay triggerFrame={956} durationFrames={8} />
      <MosaicWipeOverlay triggerFrame={1375} durationFrames={10} />
      <MosaicWipeOverlay triggerFrame={1680} durationFrames={10} />
    </AbsoluteFill>
  );
};
