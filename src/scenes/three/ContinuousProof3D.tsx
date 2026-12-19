import { ThreeCanvas } from "@remotion/three";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  continueRender,
  delayRender,
  interpolate,
  random,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { createBlenderEeveeComposer } from "../../core/blenderPostFx";
import { verticalFovFromLensCombo } from "../../core/cineLensPresets";
import { HinglishText } from "../../core/HinglishTypography";
import { RoughHighlighter } from "../../core/RoughHighlighter";
import {
  anticipationProgress,
  apartExplodeK,
  gravityJumpCurve,
  lockImpactShake,
  squishWeightK,
  stretchWeightK,
} from "../../core/motionCurves.v9";
import { WaveRibbon3D } from "../../core/PhysicalWorld3D";

export interface ContinuousProof3DProps {
  qrPhotoPath?: string;
  qrDepthPath?: string;
  vaultPhotoPath?: string;
  vaultDepthPath?: string;
  vaultGlbPath?: string;
  audioPath?: string;
  captions?: Array<{ text: string; startSec: number; endSec: number; highlight?: string }>;
  enablePostFx?: boolean;
  includeAudio?: boolean;
}

const DEFAULT_QR_PHOTO = "episodes/upi-04s-secret-90s/assets_raw/v3_p01_qr_dissolve.jpg";
const DEFAULT_QR_DEPTH = "episodes/upi-04s-secret-90s/assets_depth/v3_p01_qr_dissolve_depth.png";
const DEFAULT_VAULT_PHOTO = "episodes/upi-04s-secret-90s/assets_raw/v3_p07_sealed_vault.jpg";
const DEFAULT_VAULT_DEPTH = "episodes/upi-04s-secret-90s/assets_depth/v3_p07_sealed_vault_depth.png";
const DEFAULT_VAULT_GLB = "assets/3d/fintech_vault_prop.glb";

const DEFAULT_CAPTIONS: Array<{ text: string; startSec: number; endSec: number; highlight?: string }> = [
  { text: "Ek QR scan par paisa phone se nahi nikalta,", startSec: 0.0, endSec: 3.85, highlight: "paisa" },
  { text: "sirf ek encrypted signal daudta hai.", startSec: 3.85, endSec: 6.79, highlight: "signal" },
  { text: "Oct 2026: 25.47B txns, ₹31.53 lakh crore", startSec: 6.79, endSec: 10.26, highlight: "25.47B" },
  { text: "aur ek hidden bill badla.", startSec: 10.26, endSec: 13.2, highlight: "hidden" },
  { text: "PSP app sirf ek messaging window hai,", startSec: 13.2, endSec: 16.67, highlight: "messaging" },
  { text: "kabhi cash hold nahi karta.", startSec: 16.67, endSec: 19.61, highlight: "cash" },
  { text: "NPCI Mapper VPA ko switch corridor bhejta hai.", startSec: 19.61, endSec: 24.72, highlight: "NPCI" },
  { text: "763 live banks real-time network par jude hain.", startSec: 24.72, endSec: 30.0, highlight: "763" },
];

const _textureCache = new Map<string, THREE.Texture>();
const _glbCache = new Map<string, THREE.Group>();

function useLoadedTexture(relPath: string, isColor = true): THREE.Texture | null {
  const [tex, setTex] = useState<THREE.Texture | null>(() => _textureCache.get(relPath) ?? null);
  useEffect(() => {
    const cached = _textureCache.get(relPath);
    if (cached) {
      setTex(cached);
      return;
    }
    const handle = delayRender(`Load texture ${relPath}`);
    let active = true;
    const loader = new THREE.TextureLoader();
    loader.load(
      staticFile(relPath),
      (loaded) => {
        loaded.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        loaded.anisotropy = 4;
        loaded.needsUpdate = true;
        _textureCache.set(relPath, loaded);
        if (active) setTex(loaded);
        continueRender(handle);
      },
      undefined,
      () => {
        continueRender(handle);
      },
    );
    return () => {
      active = false;
    };
  }, [relPath, isColor]);
  return tex;
}

function useLoadedGlb(relPath: string): THREE.Group | null {
  const [group, setGroup] = useState<THREE.Group | null>(() => _glbCache.get(relPath) ?? null);
  useEffect(() => {
    const cached = _glbCache.get(relPath);
    if (cached) {
      setGroup(cached.clone(true));
      return;
    }
    const handle = delayRender(`Load GLB ${relPath}`);
    let active = true;
    const loader = new GLTFLoader();
    loader.load(
      staticFile(relPath),
      (gltf) => {
        _glbCache.set(relPath, gltf.scene);
        if (active) setGroup(gltf.scene.clone(true));
        continueRender(handle);
      },
      undefined,
      () => {
        continueRender(handle);
      },
    );
    return () => {
      active = false;
    };
  }, [relPath]);
  return group;
}

function makeScrollingTrackTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const key = "__scrolling_rail_track_v1__";
  const hit = _textureCache.get(key) as THREE.CanvasTexture | undefined;
  if (hit) return hit;

  const W = 512;
  const H = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Warm sunlit ballast earth + subtle motion streaks
  const bg = ctx.createLinearGradient(0, 0, W, 0);
  bg.addColorStop(0, "#5C4E3C");
  bg.addColorStop(0.16, "#3C3834");
  bg.addColorStop(0.5, "#2F2C29");
  bg.addColorStop(0.84, "#3C3834");
  bg.addColorStop(1, "#5C4E3C");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle vertical directional motion blur streaks (Vigyan Recharge track feel)
  for (let i = 0; i < 420; i++) {
    const x = random(`trk-x-${i}`) * W;
    const y = random(`trk-y-${i}`) * H;
    const len = 34 + random(`trk-l-${i}`) * 110;
    const lum = Math.round(52 + random(`trk-c-${i}`) * 65);
    ctx.fillStyle = `rgba(${lum + 14}, ${lum + 6}, ${lum - 8}, 0.28)`;
    ctx.fillRect(x, y, 2 + random(`trk-w-${i}`) * 4, len);
  }

  // Dual wooden sleepers (blurred rhythm)
  const drawLane = (cx: number, railCol: string) => {
    for (let y = 0; y < H; y += 44) {
      ctx.fillStyle = "rgba(88, 66, 44, 0.72)";
      ctx.fillRect(cx - 72, y, 144, 16);
      ctx.fillStyle = "rgba(255, 232, 198, 0.12)";
      ctx.fillRect(cx - 72, y, 144, 3);
    }
    ctx.fillStyle = railCol;
    ctx.fillRect(cx - 46, 0, 8, H);
    ctx.fillRect(cx + 38, 0, 8, H);
    // Specular rail glint
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fillRect(cx - 44, 0, 2, H);
    ctx.fillRect(cx + 40, 0, 2, H);
  };

  drawLane(132, "#B4BCC8");
  drawLane(380, "#9CE2EE");

  // Center digital fiber corridor glow
  const mid = ctx.createLinearGradient(232, 0, 280, 0);
  mid.addColorStop(0, "rgba(34,211,238,0)");
  mid.addColorStop(0.5, "rgba(34,211,238,0.45)");
  mid.addColorStop(1, "rgba(34,211,238,0)");
  ctx.fillStyle = mid;
  ctx.fillRect(232, 0, 48, H);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  _textureCache.set(key, tex);
  return tex;
}

const BevelBox: React.FC<{
  args: [number, number, number];
  radius?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  children: React.ReactNode;
}> = ({ args, radius, position, rotation, scale = [1, 1, 1], children }) => {
  const [w, h, d] = args;
  const r = radius ?? Math.min(w, h, d) * 0.12;
  const geo = useMemo(() => new RoundedBoxGeometry(w, h, d, 3, Math.max(0.008, r)), [w, h, d, r]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo} position={position} rotation={rotation} scale={scale} castShadow receiveShadow>
      {children}
    </mesh>
  );
};

// ── WORLD A (0,0,0): Real DA2S 3D-Displaced Chai-Counter QR + Signal Packets ──────────
const WorldAChaiQr3D: React.FC<{
  tSec: number;
  frame: number;
  fps: number;
  colorTex: THREE.Texture | null;
  depthTex: THREE.Texture | null;
}> = ({ tSec, frame, fps, colorTex, depthTex }) => {
  const reliefGeo = useMemo(() => new THREE.PlaneGeometry(4.35, 7.73, 128, 224), []);
  useEffect(() => () => reliefGeo.dispose(), [reliefGeo]);

  const burst = apartExplodeK(tSec, 1.2, 9.2, 0, { outSec: 0.7, snapSec: 0.3 });
  const pulse = stretchWeightK(tSec, 0.8);

  return (
    <group position={[0, 0, 0]}>
      {/* Real DA2S depth-displaced 3D relief photograph */}
      <mesh geometry={reliefGeo} position={[0, 0, -0.3]}>
        <meshStandardMaterial
          map={colorTex || undefined}
          emissive="#FFFFFF"
          emissiveMap={colorTex || undefined}
          emissiveIntensity={0.68}
          color={colorTex ? "#FFFFFF" : "#334155"}
          displacementMap={depthTex || undefined}
          displacementScale={depthTex ? 1.45 : 0}
          displacementBias={-0.38}
          roughness={0.55}
          metalness={0.08}
        />
      </mesh>

      {/* Real 3D glowing WaveRibbon3D encrypted signal arcs shooting out of QR */}
      <WaveRibbon3D
        from={[-0.28, -0.45, 0.72]}
        to={[0.42, 1.05, 1.45]}
        amplitude={0.28}
        frequency={2.8}
        phase={tSec * 7.2}
        radius={0.032}
        color="#22D3EE"
      />
      <WaveRibbon3D
        from={[-0.12, -0.35, 0.78]}
        to={[0.62, 0.82, 1.6]}
        amplitude={0.22}
        frequency={3.4}
        phase={tSec * 6.0 + 1.4}
        radius={0.024}
        color="#F59E0B"
      />

      {/* Exploding 3D geometric data packets + note chips flying toward lens */}
      {Array.from({ length: 14 }).map((_, i) => {
        const u = ((tSec * 0.48 + i / 14) % 1);
        const angle = i * 2.399 + tSec * 0.9;
        const spread = (0.28 + u * 0.95) * (0.65 + burst * 0.45);
        const x = -0.1 + Math.cos(angle) * spread * 0.85;
        const y = -0.55 + u * 2.65;
        const z = 0.75 + u * 2.25;
        const isGold = i % 3 === 0;
        const sc = 0.08 + Math.sin(u * Math.PI) * 0.095;
        return (
          <BevelBox
            key={i}
            args={[sc * (isGold ? 1.7 : 1.0), sc, sc * 0.35]}
            position={[x, y, z]}
            rotation={[tSec * 1.4 + i, tSec * 1.1 + i * 0.7, i * 0.4]}
          >
            <meshStandardMaterial
              color={isGold ? "#FBBF24" : "#38BDF8"}
              emissive={isGold ? "#F59E0B" : "#06B6D4"}
              emissiveIntensity={1.25}
              roughness={0.22}
              metalness={0.65}
            />
          </BevelBox>
        );
      })}

      {/* Warm sunlit floating dust motes (depth foreground) */}
      {Array.from({ length: 18 }).map((_, i) => {
        const x = (random(`wd-x-${i}`) - 0.5) * 4.2 + Math.sin(tSec * 0.8 + i) * 0.25;
        const y = (random(`wd-y-${i}`) - 0.5) * 6.2 + ((tSec * 0.32 + i * 0.2) % 1.4) - 0.7;
        const z = 1.6 + random(`wd-z-${i}`) * 2.1;
        return (
          <mesh key={i} position={[x, y, z]}>
            <sphereGeometry args={[0.022 + random(`wd-r-${i}`) * 0.024, 8, 8]} />
            <meshBasicMaterial color="#FEF3C7" transparent opacity={0.65} depthWrite />
          </mesh>
        );
      })}

      {/* 3D Floating Metric Monolith Pill rising subtly on Oct 2026 peak (6.5s-10s) */}
      {tSec > 5.8 && (
        <group
          position={[0.62, 1.32, 1.25]}
          scale={Math.min(1, anticipationProgress(Math.max(0, frame - Math.round(5.8 * fps)), fps, 16, 1, 0.08, 0.25)) * (0.9 + pulse * 0.1)}
          rotation={[0.08, -0.22, 0]}
        >
          <BevelBox args={[1.25, 0.44, 0.12]}>
            <meshStandardMaterial color="#C8321A" roughness={0.32} metalness={0.3} />
          </BevelBox>
        </group>
      )}
    </group>
  );
};

// ── WORLD B (0,-14,0): Top-Down Scrolling Dual Switch Rails (Vigyan Recharge Match) ──
const WorldBScrollingRails3D: React.FC<{ tSec: number; frame: number; fps: number }> = ({ tSec, frame, fps }) => {
  const trackTex = useMemo(() => makeScrollingTrackTexture(), []);
  const localT = Math.max(0, tSec - 9.4);

  // Continuous infinite scroll (offset mutated deterministically per frame)
  if (trackTex) {
    trackTex.offset.y = -(tSec * 1.45) % 1;
  }

  const leftY = interpolate(localT, [0, 3.2, 8.5, 11.6], [-2.2, 0.05, 0.15, 2.8], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const rightY = Math.sin(localT * 0.9) * 0.14;
  const bridgeOpen = spring({
    frame: Math.max(0, frame - Math.round(12.2 * fps)),
    fps,
    config: { damping: 14, stiffness: 160 },
  });
  const blueprintFade = interpolate(localT, [7.2, 8.4, 10.6, 11.4], [0, 0.92, 0.92, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <group position={[0, -14, 0]}>
      {/* Endless scrolling blurred railway ballast + fiber tracks */}
      <mesh position={[0, 0, -0.45]}>
        <planeGeometry args={[5.6, 12.0]} />
        <meshStandardMaterial
          map={trackTex || undefined}
          emissive="#FFFFFF"
          emissiveMap={trackTex || undefined}
          emissiveIntensity={0.62}
          color="#FFFFFF"
          roughness={0.85}
        />
      </mesh>

      {/* Left Lane: Express Orange-Charcoal 3D Payment Train Pod */}
      <group position={[-0.9, leftY, 0.25]}>
        <BevelBox args={[0.92, 4.15, 0.56]} radius={0.14}>
          <meshStandardMaterial color="#1E293B" roughness={0.32} metalness={0.65} />
        </BevelBox>
        {/* Nose bevel accent */}
        <BevelBox args={[0.88, 0.55, 0.42]} position={[0, 2.08, -0.02]} radius={0.18}>
          <meshStandardMaterial color="#F97316" emissive="#EA580C" emissiveIntensity={0.45} roughness={0.25} metalness={0.45} />
        </BevelBox>
        {/* Orange racing stripe down side */}
        <BevelBox args={[0.1, 3.8, 0.58]} position={[0.42, -0.05, 0]} radius={0.02}>
          <meshStandardMaterial color="#FB923C" emissive="#F97316" emissiveIntensity={0.6} roughness={0.25} />
        </BevelBox>
        {/* Cutaway top bays revealing glowing packet ledger cores */}
        {[-1.1, -0.2, 0.7].map((ry, idx) => (
          <BevelBox key={idx} args={[0.56, 0.62, 0.14]} position={[0, ry, 0.28]} radius={0.04}>
            <meshStandardMaterial
              color="#38BDF8"
              emissive="#0EA5E9"
              emissiveIntensity={0.95 + Math.sin(tSec * 6 + idx) * 0.25}
              roughness={0.2}
            />
          </BevelBox>
        ))}
        {/* Blueprint ghost wireframe sweep (reference 00:22 tribute!) */}
        {blueprintFade > 0.02 && (
          <mesh position={[0, 0, 0.05]} scale={[1.06, 1.04, 1.08]}>
            <boxGeometry args={[0.96, 4.3, 0.6]} />
            <meshBasicMaterial color="#7DD3FC" wireframe transparent opacity={blueprintFade} depthWrite />
          </mesh>
        )}
      </group>

      {/* Right Lane: Teal-White 3D UPI Feeder Tram Pod */}
      <group position={[0.9, rightY, 0.25]}>
        <BevelBox args={[0.88, 3.85, 0.52]} radius={0.14}>
          <meshStandardMaterial color="#E2E8F0" roughness={0.35} metalness={0.25} />
        </BevelBox>
        {/* Teal roof stripe */}
        <BevelBox args={[0.14, 3.6, 0.56]} position={[-0.39, 0, 0]} radius={0.03}>
          <meshStandardMaterial color="#0EA5E9" emissive="#0284C7" emissiveIntensity={0.5} roughness={0.24} />
        </BevelBox>
        {/* Cutaway interior pods */}
        {[-1.15, 0, 1.15].map((ry, idx) => (
          <BevelBox key={idx} args={[0.54, 0.72, 0.14]} position={[0, ry, 0.26]} radius={0.04}>
            <meshStandardMaterial color="#10B981" emissive="#059669" emissiveIntensity={0.75} roughness={0.24} />
          </BevelBox>
        ))}
      </group>

      {/* Extending Sealed Optical Gangway Bridge between matched pods */}
      <group position={[0, (leftY + rightY) * 0.5, 0.3]} scale={[Math.max(0.01, bridgeOpen), 1, 1]}>
        <BevelBox args={[0.95, 0.82, 0.18]} radius={0.04}>
          <meshStandardMaterial color="#CBD5E1" roughness={0.35} metalness={0.55} />
        </BevelBox>
        <BevelBox args={[0.98, 0.1, 0.22]} position={[0, 0.38, 0]}>
          <meshStandardMaterial color="#22C55E" emissive="#16A34A" emissiveIntensity={1.2} />
        </BevelBox>
        <BevelBox args={[0.98, 0.1, 0.22]} position={[0, -0.38, 0]}>
          <meshStandardMaterial color="#22C55E" emissive="#16A34A" emissiveIntensity={1.2} />
        </BevelBox>
      </group>

      {/* Live encrypted data packets racing across the bridge */}
      {bridgeOpen > 0.35 &&
        [0, 0.33, 0.66].map((off, idx) => {
          const px = interpolate((localT * 1.6 + off) % 1, [0, 1], [-0.55, 0.55]);
          return (
            <mesh key={idx} position={[px, (leftY + rightY) * 0.5 + (idx - 1) * 0.18, 0.54]}>
              <sphereGeometry args={[0.075, 14, 14]} />
              <meshStandardMaterial color="#FBBF24" emissive="#F59E0B" emissiveIntensity={1.6} />
            </mesh>
          );
        })}

      {/* 3D Side Motion-Blurred Environment Poles rushing down at 1.4x speed */}
      {Array.from({ length: 8 }).map((_, i) => {
        const y = -5.5 + (((i / 8) - tSec * 0.42 + 100) % 1) * 11;
        return (
          <group key={i}>
            <mesh position={[-2.05, y, 0.65]}>
              <boxGeometry args={[0.14, 0.85, 0.14]} />
              <meshStandardMaterial color="#475569" roughness={0.65} />
            </mesh>
            <mesh position={[2.05, y, 0.65]}>
              <boxGeometry args={[0.14, 0.85, 0.14]} />
              <meshStandardMaterial color="#475569" roughness={0.65} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
};

// ── WORLD C (16,-14,0): DA2S Vault Relief + Real .GLB + Cash Stacks + Signal ─────────
const WorldCVaultBypass3D: React.FC<{
  tSec: number;
  colorTex: THREE.Texture | null;
  depthTex: THREE.Texture | null;
  vaultGlb: THREE.Group | null;
}> = ({ tSec, colorTex, depthTex, vaultGlb }) => {
  const reliefGeo = useMemo(() => new THREE.PlaneGeometry(4.5, 8.0, 128, 224), []);
  useEffect(() => () => reliefGeo.dispose(), [reliefGeo]);

  const localT = Math.max(0, tSec - 20.6);
  const jump = gravityJumpCurve(localT, 1.0, { heightM: 0.72, crouchSec: 0.16 });
  const impact = lockImpactShake(localT, jump.landSec);
  const sq = squishWeightK(localT, jump.landSec);
  const isRed = tSec >= 25.8;

  // Foreground blurred pillar sweeping across at 1.8x parallax speed
  const pillarX = interpolate(localT, [0, 9.4], [-3.4, 3.6], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <group position={[16 + impact * 0.08, -14 + impact * 0.06, 0]}>
      {/* Real DA2S depth-displaced Steel Vault 3D relief */}
      <mesh geometry={reliefGeo} position={[0, 0, -0.5]}>
        <meshStandardMaterial
          map={colorTex || undefined}
          emissive="#FFFFFF"
          emissiveMap={colorTex || undefined}
          emissiveIntensity={0.78}
          color={colorTex ? "#FFFFFF" : "#1E293B"}
          displacementMap={depthTex || undefined}
          displacementScale={depthTex ? 1.35 : 0}
          displacementBias={-0.3}
          roughness={0.5}
          metalness={0.28}
        />
      </mesh>

      {/* REAL loaded assets/3d/fintech_vault_prop.glb dropping with gravityJumpCurve + squish */}
      {vaultGlb && (
        <primitive
          object={vaultGlb}
          position={[0.65, -0.95 + jump.y * 0.9, 1.35]}
          rotation={[0.08, tSec * 0.6, jump.rock * 0.2]}
          scale={[0.58 + sq * 0.08, 0.58 - sq * 0.1, 0.58 + sq * 0.08]}
        />
      )}

      {/* Popping 3D Cash-Bundle Stacks (reference 00:24 pink-gold stacks tribute!) */}
      {[0, 1, 2, 3].map((i) => {
        const popT = Math.max(0, localT - (0.55 + i * 0.35));
        const pop = Math.min(1, popT * 2.8);
        const bounce = popT > 0 ? Math.abs(Math.sin(popT * 5.2 + i)) * 0.12 * Math.exp(-popT * 0.8) : 0;
        const h = (0.38 + i * 0.18) * Math.max(0.01, pop);
        return (
          <group key={i} position={[-1.08 + i * 0.42, -1.25 + h * 0.5 + bounce, 1.15]}>
            <BevelBox args={[0.34, h, 0.28]} radius={0.04}>
              <meshStandardMaterial color="#EC4899" roughness={0.45} metalness={0.18} />
            </BevelBox>
            {/* Gold currency band around each bundle */}
            <BevelBox args={[0.355, 0.06, 0.295]} radius={0.015}>
              <meshStandardMaterial color="#FBBF24" emissive="#D97706" emissiveIntensity={0.45} roughness={0.25} metalness={0.8} />
            </BevelBox>
          </group>
        );
      })}

      {/* 3D Signal Pole: Glowing Emerald Green -> Crimson Red (reference 00:26!) */}
      <group position={[-0.95, 0.35, 1.48]}>
        <mesh position={[0, -1.0, 0]}>
          <cylinderGeometry args={[0.045, 0.055, 2.0, 12]} />
          <meshStandardMaterial color="#334155" roughness={0.4} metalness={0.8} />
        </mesh>
        <BevelBox args={[0.28, 0.56, 0.22]} radius={0.06}>
          <meshStandardMaterial color="#0F172A" roughness={0.35} metalness={0.65} />
        </BevelBox>
        <mesh position={[0, 0.11, 0.11]}>
          <sphereGeometry args={[0.09, 16, 16]} />
          <meshStandardMaterial
            color={isRed ? "#EF4444" : "#1E293B"}
            emissive="#EF4444"
            emissiveIntensity={isRed ? 2.6 : 0.1}
          />
        </mesh>
        <mesh position={[0, -0.11, 0.11]}>
          <sphereGeometry args={[0.09, 16, 16]} />
          <meshStandardMaterial
            color={!isRed ? "#10B981" : "#1E293B"}
            emissive="#10B981"
            emissiveIntensity={!isRed ? 2.6 : 0.1}
          />
        </mesh>
      </group>

      {/* Blurred high-speed foreground pillar sweeping across for AE-style depth */}
      <mesh position={[pillarX, 0, 3.25]}>
        <boxGeometry args={[0.38, 7.6, 0.42]} />
        <meshStandardMaterial color="#0B1120" transparent opacity={0.34} roughness={0.9} />
      </mesh>
    </group>
  );
};

// ── Single Continuous Spline Camera + N8AO/AgX/DoF/Bloom Post-FX Bridge ───────────────
const ContinuousCameraAndPostFx: React.FC<{
  gl: THREE.WebGLRenderer | null;
  scene: THREE.Scene | null;
  camera: THREE.Camera | null;
  width: number;
  height: number;
  tSec: number;
  enablePostFx: boolean;
}> = ({ gl, scene, camera, width, height, tSec, enablePostFx }) => {
  const frame = useCurrentFrame();

  // Compute single continuous camera position & lookTarget across all 3 worlds (zero slideshow reset!)
  const camState = useMemo(() => {
    const segA = (u: number) => ({
      pos: [
        interpolate(u, [0, 1], [-0.32, 0.28]),
        interpolate(u, [0, 1], [-0.18, 0.28]),
        interpolate(u, [0, 1], [8.55, 6.45]),
      ] as [number, number, number],
      look: [
        interpolate(u, [0, 1], [0.0, 0.08]),
        interpolate(u, [0, 1], [0.0, 0.18]),
        0,
      ] as [number, number, number],
    });
    const segB = (u: number) => ({
      pos: [
        interpolate(u, [0, 1], [-0.24, 0.22]),
        -14 + interpolate(u, [0, 1], [-0.55, 0.48]),
        interpolate(u, [0, 1], [8.95, 7.35]),
      ] as [number, number, number],
      look: [0, -14 + interpolate(u, [0, 1], [-0.15, 0.2]), 0.1] as [number, number, number],
    });
    const segC = (u: number) => ({
      pos: [
        16 + interpolate(u, [0, 1], [-0.35, 0.3]),
        -14 + interpolate(u, [0, 1], [-0.1, 0.26]),
        interpolate(u, [0, 1], [8.85, 6.55]),
      ] as [number, number, number],
      look: [16, -14 + 0.05, 0.4] as [number, number, number],
    });

    const lerp3 = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] => [
      a[0] + (b[0] - a[0]) * k,
      a[1] + (b[1] - a[1]) * k,
      a[2] + (b[2] - a[2]) * k,
    ];

    if (tSec < 9.2) return segA(tSec / 9.2);
    if (tSec < 10.4) {
      const k = Easing.inOut(Easing.cubic)((tSec - 9.2) / 1.2);
      const a = segA(1);
      const b = segB(0);
      return { pos: lerp3(a.pos, b.pos, k), look: lerp3(a.look, b.look, k) };
    }
    if (tSec < 20.2) return segB((tSec - 10.4) / 9.8);
    if (tSec < 21.4) {
      const k = Easing.inOut(Easing.cubic)((tSec - 20.2) / 1.2);
      const b = segB(1);
      const c = segC(0);
      return { pos: lerp3(b.pos, c.pos, k), look: lerp3(b.look, c.look, k) };
    }
    return segC(Math.min(1, (tSec - 21.4) / 8.6));
  }, [tSec]);

  const composer = useMemo(() => {
    if (!enablePostFx || !gl || !scene || !camera) return null;
    gl.toneMapping = THREE.NoToneMapping;
    return createBlenderEeveeComposer(gl, scene, camera, {
      width: Math.max(1, width),
      height: Math.max(1, height),
      enableN8ao: true,
      enableDof: false,
      bloomIntensity: 0.34,
      bloomThreshold: 0.9,
    });
  }, [enablePostFx, gl, scene, camera, width, height]);

  useEffect(() => {
    return () => {
      if (composer) composer.dispose();
      if (gl) gl.toneMapping = THREE.AgXToneMapping;
    };
  }, [composer, gl]);

  useEffect(() => {
    if (!camera) return;
    camera.position.set(camState.pos[0], camState.pos[1], camState.pos[2]);
    camera.lookAt(camState.look[0], camState.look[1], camState.look[2]);
    camera.updateMatrixWorld();
    if (composer) {
      composer.render();
    }
  }, [camera, camState, composer, frame]);

  return null;
};

export const ContinuousProof3D: React.FC<ContinuousProof3DProps> = ({
  qrPhotoPath = DEFAULT_QR_PHOTO,
  qrDepthPath = DEFAULT_QR_DEPTH,
  vaultPhotoPath = DEFAULT_VAULT_PHOTO,
  vaultDepthPath = DEFAULT_VAULT_DEPTH,
  vaultGlbPath = DEFAULT_VAULT_GLB,
  audioPath,
  captions = DEFAULT_CAPTIONS,
  enablePostFx = true,
  includeAudio = false,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const tSec = frame / fps;

  const qrColor = useLoadedTexture(qrPhotoPath, true);
  const qrDepth = useLoadedTexture(qrDepthPath, false);
  const vaultColor = useLoadedTexture(vaultPhotoPath, true);
  const vaultDepth = useLoadedTexture(vaultDepthPath, false);
  const vaultGlb = useLoadedGlb(vaultGlbPath);

  const stageRef = useRef<{ gl: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.Camera } | null>(null);
  const [stageCtx, setStageCtx] = useState<{ gl: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.Camera } | null>(null);

  const handleCreated = useCallback(
    (state: { gl: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.Camera }) => {
      state.gl.toneMapping = THREE.AgXToneMapping;
      state.gl.toneMappingExposure = 1.06;
      state.gl.outputColorSpace = THREE.SRGBColorSpace;
      state.gl.shadowMap.enabled = true;
      state.gl.shadowMap.type = THREE.PCFSoftShadowMap;
      stageRef.current = { gl: state.gl, scene: state.scene, camera: state.camera };
      setStageCtx(stageRef.current);
    },
    [],
  );

  const resolvedFov = verticalFovFromLensCombo("s35-35", 38);
  const activeCaption = captions.find((c) => tSec >= c.startSec && tSec < c.endSec) || captions[captions.length - 1];
  const worldTag =
    tSec < 9.8 ? "ANGLE 01 // DA2S 3D RELIEF QR" : tSec < 20.8 ? "ANGLE 02 // LIVE SWITCH RAILS" : "ANGLE 03 // VAULT 3D + GLB PHYSICS";
  const inWorldB = tSec >= 10.2 && tSec <= 20.3;
  const inWorldC = tSec >= 21.3;

  return (
    <AbsoluteFill style={{ backgroundColor: "#0B1120", overflow: "hidden" }}>
      {includeAudio && audioPath ? <Audio src={staticFile(audioPath)} /> : null}

      <ThreeCanvas
        width={width}
        height={height}
        shadows
        camera={{ position: [-0.32, -0.18, 8.55], fov: resolvedFov, near: 0.1, far: 120 }}
        gl={{ antialias: true, alpha: false, powerPreference: "default" }}
        onCreated={handleCreated}
      >
        <color attach="background" args={["#0E172A"]} />
        <hemisphereLight args={["#FFFFFF", "#334155", 1.15]} />
        <directionalLight position={[6, 9, 10]} intensity={2.2} color="#FFF6E5" castShadow />
        <directionalLight position={[-7, -10, 8]} intensity={1.15} color="#38BDF8" />
        <directionalLight position={[18, -10, 9]} intensity={1.65} color="#FDE68A" />

        <WorldAChaiQr3D tSec={tSec} frame={frame} fps={fps} colorTex={qrColor} depthTex={qrDepth} />
        <WorldBScrollingRails3D tSec={tSec} frame={frame} fps={fps} />
        <WorldCVaultBypass3D tSec={tSec} colorTex={vaultColor} depthTex={vaultDepth} vaultGlb={vaultGlb} />

        {stageCtx && (
          <ContinuousCameraAndPostFx
            gl={stageCtx.gl}
            scene={stageCtx.scene}
            camera={stageCtx.camera}
            width={width}
            height={height}
            tSec={tSec}
            enablePostFx={enablePostFx}
          />
        )}
      </ThreeCanvas>

      {/* World B Overlays: White speed chevrons + RoughHighlighter emerald 'H' alignment bracket (Vigyan Recharge match!) */}
      {inWorldB && (
        <AbsoluteFill style={{ pointerEvents: "none" }}>
          {/* Speed chevrons climbing along left lane */}
          {[0, 1, 2, 3].map((i) => {
            const cy = 1280 - (((tSec * 220 + i * 260) % 1040));
            return (
              <svg
                key={i}
                width="104"
                height="62"
                viewBox="0 0 104 62"
                style={{ position: "absolute", left: 266, top: cy, opacity: 0.88 }}
              >
                <path d="M12 50 L52 12 L92 50" fill="none" stroke="#FFFFFF" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            );
          })}

          {/* Hand-drawn roughjs emerald H gap alignment bracket between pods */}
          <div style={{ position: "absolute", left: 454, top: 820, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
            <RoughHighlighter width={172} height={36} kind="underline" color="#22C55E" strokeWidth={6} startFrame={Math.round(12.2 * fps)} durationFrames={20} seed={7} />
            <div style={{ padding: "5px 14px", borderRadius: 999, backgroundColor: "rgba(6,11,22,0.88)", border: "2px solid #22C55E" }}>
              <HinglishText text="SYNC LOCK" sizePx={20} variant="mono" weight={900} color="#4ADE80" />
            </div>
          </div>

          {/* Crisp route telemetry pills */}
          <div style={{ position: "absolute", left: 66, top: 610, padding: "10px 18px", borderRadius: 12, backgroundColor: "rgba(6,11,22,0.88)", border: "2px solid #FB923C" }}>
            <HinglishText text="user@upi" sizePx={24} variant="mono" weight={800} color="#FDBA74" />
          </div>
          <div style={{ position: "absolute", right: 66, top: 610, padding: "10px 18px", borderRadius: 12, backgroundColor: "rgba(6,11,22,0.88)", border: "2px solid #22D3EE" }}>
            <HinglishText text="BANK CODE" sizePx={24} variant="mono" weight={800} color="#67E8F9" />
          </div>
        </AbsoluteFill>
      )}

      {/* World C Overlay badge */}
      {inWorldC && (
        <div
          style={{
            position: "absolute",
            right: 54,
            top: 170,
            padding: "12px 22px",
            borderRadius: 14,
            backgroundColor: "rgba(6,11,22,0.86)",
            border: `2px solid ${tSec >= 25.8 ? "#EF4444" : "#10B981"}`,
          }}
        >
          <HinglishText text={tSec >= 25.8 ? "COST / DELAY STOP" : "763 BANKS ACTIVE"} sizePx={22} variant="mono" weight={900} color={tSec >= 25.8 ? "#FCA5A5" : "#6EE7B7"} />
        </div>
      )}

      {/* Subtle top-left active camera angle pill */}
      <div
        style={{
          position: "absolute",
          top: 76,
          left: 48,
          padding: "8px 16px",
          borderRadius: 999,
          backgroundColor: "rgba(10,16,29,0.78)",
          border: "1.5px solid rgba(255,255,255,0.28)",
        }}
      >
        <HinglishText text={worldTag} sizePx={17} variant="mono" weight={800} color="#F8FAFC" />
      </div>

      {/* Bottom subtitle scrim + crisp Shorts/Reels safe-zone caption (`>=260px` bottom clear) */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 460,
          pointerEvents: "none",
          background: "linear-gradient(180deg, rgba(6,11,22,0) 0%, rgba(6,11,22,0.68) 72%, rgba(6,11,22,0.9) 100%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 58,
          right: 58,
          bottom: 268,
          display: "flex",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            padding: "14px 26px",
            borderRadius: 14,
            backgroundColor: "rgba(251,248,240,0.96)",
            border: "2.5px solid #14110E",
            boxShadow: "6px 6px 0 #14110E",
            textAlign: "center",
          }}
        >
          <HinglishText text={activeCaption.text} sizePx={34} variant="display" weight={900} color="#14110E" />
        </div>
      </div>
    </AbsoluteFill>
  );
};
