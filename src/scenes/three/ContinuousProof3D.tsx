import { ThreeCanvas } from "@remotion/three";
import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { createBlenderEeveeComposer } from "../../core/blenderPostFx";
import { upgradeSceneToPrismaPbr } from "../../core/prismaRealismLayer";
import { getOrBuildProceduralPmrem } from "../../core/proceduralPbrKit";
import { HinglishText } from "../../core/HinglishTypography";
import {
  apartExplodeK,
  gravityJumpCurve,
  lockImpactShake,
  squishWeightK,
  stretchWeightK,
} from "../../core/motionCurves.v9";

export interface ContinuousProof3DProps {
  qrPhotoPath?: string;
  qrDepthPath?: string;
  vaultPhotoPath?: string;
  vaultDepthPath?: string;
  audioPath?: string;
  captions?: Array<{ text: string; startSec: number; endSec: number; highlight?: string }>;
  enablePostFx?: boolean;
  includeAudio?: boolean;
}

const DEFAULT_QR_PHOTO = "";
const DEFAULT_QR_DEPTH = "";
const DEFAULT_VAULT_PHOTO = "";
const DEFAULT_VAULT_DEPTH = "";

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

function useLoadedTexture(relPath: string, isColor = true): THREE.Texture | null {
  const [tex, setTex] = useState<THREE.Texture | null>(() => (relPath ? _textureCache.get(relPath) ?? null : null));
  useEffect(() => {
    if (!relPath) {
      setTex(null);
      return;
    }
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
      () => continueRender(handle),
    );
    return () => {
      active = false;
    };
  }, [relPath, isColor]);
  return tex;
}

function makeScrollingTrackTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const key = "__scrolling_rail_track_v2__";
  const hit = _textureCache.get(key) as THREE.CanvasTexture | undefined;
  if (hit) return hit;

  const W = 512;
  const H = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Sunlit dusty railway ballast (matches Vigyan Recharge reference warmth)
  const bg = ctx.createLinearGradient(0, 0, W, 0);
  bg.addColorStop(0, "#75654D");
  bg.addColorStop(0.14, "#4A433B");
  bg.addColorStop(0.5, "#3D3831");
  bg.addColorStop(0.86, "#4A433B");
  bg.addColorStop(1, "#75654D");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Fine blurred gravel speed streaks
  for (let i = 0; i < 620; i++) {
    const x = random(`trk2-x-${i}`) * W;
    const y = random(`trk2-y-${i}`) * H;
    const len = 38 + random(`trk2-l-${i}`) * 130;
    const lum = Math.round(62 + random(`trk2-c-${i}`) * 75);
    ctx.fillStyle = `rgba(${lum + 18}, ${lum + 8}, ${lum - 10}, 0.25)`;
    ctx.fillRect(x, y, 2 + random(`trk2-w-${i}`) * 3.5, len);
  }

  const drawLane = (cx: number, railCol: string) => {
    for (let y = 0; y < H; y += 38) {
      ctx.fillStyle = "rgba(92, 70, 48, 0.72)";
      ctx.fillRect(cx - 70, y, 140, 14);
      ctx.fillStyle = "rgba(255, 240, 210, 0.16)";
      ctx.fillRect(cx - 70, y, 140, 3);
    }
    ctx.fillStyle = railCol;
    ctx.fillRect(cx - 46, 0, 7, H);
    ctx.fillRect(cx + 39, 0, 7, H);
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.fillRect(cx - 44, 0, 2, H);
    ctx.fillRect(cx + 41, 0, 2, H);
  };

  drawLane(134, "#BCC4CE");
  drawLane(378, "#9FE4EE");

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2.5);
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

// Smooth delicate curved luminous arc (NO jagged zig-zags!)
const SmoothSignalArc: React.FC<{
  points: Array<[number, number, number]>;
  radius?: number;
  color: string;
  opacity?: number;
}> = ({ points, radius = 0.016, color, opacity = 0.86 }) => {
  const pointsKey = JSON.stringify(points);
  const geo = useMemo(() => {
    const parsed = JSON.parse(pointsKey) as Array<[number, number, number]>;
    const curve = new THREE.CatmullRomCurve3(parsed.map((p) => new THREE.Vector3(...p)));
    return new THREE.TubeGeometry(curve, 64, radius, 10, false);
  }, [pointsKey, radius]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo}>
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite />
    </mesh>
  );
};

// ── WORLD A (0,0,0): Full-Frame DA2S 3D-Displaced Chai-Counter QR ────────────────────
const WorldAChaiQr3D: React.FC<{
  tSec: number;
  colorTex: THREE.Texture | null;
  depthTex: THREE.Texture | null;
}> = ({ tSec, colorTex, depthTex }) => {
  // Sized 4.5 x 8.0 so at fov=40 & D=9.6..8.2 the entire 9:16 frame fills edge-to-edge cleanly!
  const reliefGeo = useMemo(() => new THREE.PlaneGeometry(4.5, 8.0, 128, 224), []);
  useEffect(() => () => reliefGeo.dispose(), [reliefGeo]);

  const burst = apartExplodeK(tSec, 1.0, 9.2, 0, { outSec: 0.7, snapSec: 0.3 });

  return (
    <group position={[0, 0, 0]}>
      <mesh geometry={reliefGeo} position={[0, 0, -0.35]}>
        <meshStandardMaterial
          map={colorTex || undefined}
          emissive="#FFFFFF"
          emissiveMap={colorTex || undefined}
          emissiveIntensity={0.76}
          color={colorTex ? "#FFFFFF" : "#334155"}
          displacementMap={depthTex || undefined}
          displacementScale={depthTex ? 0.95 : 0}
          displacementBias={-0.25}
          roughness={0.62}
          metalness={0.05}
        />
      </mesh>

      {/* Delicate silky curved cyan & gold arcs following the REAL QR -> phone trajectory */}
      <SmoothSignalArc
        points={[
          [-0.25, -0.55, 0.52],
          [-0.75, 0.25, 0.72],
          [-0.58, 1.05, 0.85],
          [-0.12, 1.55, 0.75],
        ]}
        radius={0.014}
        color="#38BDF8"
        opacity={0.72}
      />
      <SmoothSignalArc
        points={[
          [-0.14, -0.45, 0.56],
          [-0.56, 0.32, 0.78],
          [-0.44, 0.98, 0.88],
          [-0.08, 1.48, 0.78],
        ]}
        radius={0.01}
        color="#FCD34D"
        opacity={0.65}
      />

      {/* Tiny crisp sparkling digital cube packets drifting softly along the real arc */}
      {Array.from({ length: 12 }).map((_, i) => {
        const u = (tSec * 0.42 + i / 12) % 1;
        const curveX = -0.22 - Math.sin(u * Math.PI) * 0.62 + (random(`px-${i}`) - 0.5) * 0.22 * (0.4 + burst * 0.6);
        const curveY = -0.62 + u * 2.18;
        const curveZ = 0.58 + Math.sin(u * Math.PI) * 0.52;
        const isGold = i % 3 === 0;
        const sz = 0.048 + Math.sin(u * Math.PI) * 0.042;
        return (
          <BevelBox
            key={i}
            args={[sz, sz, sz * 0.5]}
            position={[curveX, curveY, curveZ]}
            rotation={[tSec * 1.8 + i, tSec * 1.3 + i * 0.7, i * 0.5]}
          >
            <meshStandardMaterial
              color={isGold ? "#FBBF24" : "#38BDF8"}
              emissive={isGold ? "#F59E0B" : "#0EA5E9"}
              emissiveIntensity={1.4}
              roughness={0.2}
              metalness={0.7}
            />
          </BevelBox>
        );
      })}

      {/* Warm sunlit bokeh dust motes */}
      {Array.from({ length: 16 }).map((_, i) => {
        const x = (random(`dm-x-${i}`) - 0.5) * 3.8 + Math.sin(tSec * 0.7 + i) * 0.18;
        const y = (random(`dm-y-${i}`) - 0.5) * 5.8 + ((tSec * 0.26 + i * 0.22) % 1.2) - 0.6;
        const z = 1.2 + random(`dm-z-${i}`) * 1.6;
        return (
          <mesh key={i} position={[x, y, z]}>
            <sphereGeometry args={[0.018 + random(`dm-r-${i}`) * 0.016, 8, 8]} />
            <meshBasicMaterial color="#FEF3C7" transparent opacity={0.55} depthWrite />
          </mesh>
        );
      })}
    </group>
  );
};

// ── WORLD B (0,-16,0): Full-View Top-Down Scrolling Dual Switch Rails ────────────────
const WorldBScrollingRails3D: React.FC<{ tSec: number; frame: number; fps: number }> = ({ tSec, frame, fps }) => {
  const trackTex = useMemo(() => makeScrollingTrackTexture(), []);
  const localT = Math.max(0, tSec - 9.4);

  if (trackTex) {
    trackTex.offset.y = -(tSec * 1.5) % 1;
  }

  const leftY = interpolate(localT, [0, 3.0, 7.8, 10.6], [-2.1, 0.04, 0.08, 2.3], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const rightY = Math.sin(localT * 0.85) * 0.1;
  const bridgeOpen = spring({
    frame: Math.max(0, frame - Math.round(11.8 * fps)),
    fps,
    config: { damping: 14, stiffness: 160 },
  });
  const blueprintFade = interpolate(localT, [6.4, 7.4, 9.8, 10.4], [0, 0.9, 0.9, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <group position={[0, -16, 0]}>
      {/* Endless scrolling railway ballast & fiber tracks (fills wide 9:16 cleanly) */}
      <mesh position={[0, 0, -0.45]}>
        <planeGeometry args={[6.4, 13.0]} />
        <meshStandardMaterial
          map={trackTex || undefined}
          emissive="#FFFFFF"
          emissiveMap={trackTex || undefined}
          emissiveIntensity={0.68}
          color="#FFFFFF"
          roughness={0.86}
        />
      </mesh>

      {/* Left Express Train Pod (detailed industrial roof vents + glowing side stripe + tapered nose!) */}
      <group position={[-1.08, leftY, 0.28]}>
        <BevelBox args={[0.98, 4.3, 0.56]} radius={0.14}>
          <meshStandardMaterial color="#334155" roughness={0.34} metalness={0.72} />
        </BevelBox>
        {/* Tapered orange nose cone */}
        <mesh position={[0, 2.35, -0.02]} scale={[0.49, 0.56, 0.28]}>
          <sphereGeometry args={[1, 20, 16]} />
          <meshStandardMaterial color="#F97316" emissive="#EA580C" emissiveIntensity={0.35} roughness={0.28} metalness={0.45} />
        </mesh>
        {/* Signature orange racing stripe */}
        <BevelBox args={[0.09, 4.05, 0.58]} position={[0.47, 0, 0]} radius={0.02}>
          <meshStandardMaterial color="#FB923C" emissive="#F97316" emissiveIntensity={0.65} roughness={0.22} />
        </BevelBox>
        {/* Roof HVAC vents & pantograph bars */}
        {[-1.35, -0.42, 0.52, 1.38].map((ry, idx) => (
          <group key={idx} position={[0, ry, 0.31]}>
            <BevelBox args={[0.66, 0.54, 0.12]} radius={0.03}>
              <meshStandardMaterial color="#1E293B" roughness={0.45} metalness={0.8} />
            </BevelBox>
            <BevelBox args={[0.44, 0.32, 0.14]} radius={0.02}>
              <meshStandardMaterial
                color={idx === 1 ? "#38BDF8" : "#64748B"}
                emissive={idx === 1 ? "#0EA5E9" : "#000000"}
                emissiveIntensity={idx === 1 ? 0.9 : 0}
                roughness={0.35}
                metalness={0.7}
              />
            </BevelBox>
          </group>
        ))}
        {blueprintFade > 0.02 && (
          <mesh position={[0, 0.08, 0.06]} scale={[1.06, 1.05, 1.08]}>
            <boxGeometry args={[1.04, 4.5, 0.62]} />
            <meshBasicMaterial color="#7DD3FC" wireframe transparent opacity={blueprintFade} depthWrite />
          </mesh>
        )}
      </group>

      {/* Right Teal-White UPI Feeder Tram Pod (detailed roof fans + teal stripe) */}
      <group position={[1.08, rightY, 0.26]}>
        <BevelBox args={[0.92, 3.9, 0.52]} radius={0.14}>
          <meshStandardMaterial color="#F1F5F9" roughness={0.38} metalness={0.22} />
        </BevelBox>
        {/* Rounded teal nose/tail bumpers */}
        <mesh position={[0, 2.02, -0.02]} scale={[0.46, 0.34, 0.25]}>
          <sphereGeometry args={[1, 20, 14]} />
          <meshStandardMaterial color="#0EA5E9" roughness={0.3} metalness={0.4} />
        </mesh>
        <mesh position={[0, -2.02, -0.02]} scale={[0.46, 0.34, 0.25]}>
          <sphereGeometry args={[1, 20, 14]} />
          <meshStandardMaterial color="#0EA5E9" roughness={0.3} metalness={0.4} />
        </mesh>
        <BevelBox args={[0.11, 3.7, 0.54]} position={[-0.43, 0, 0]} radius={0.02}>
          <meshStandardMaterial color="#06B6D4" emissive="#0891B2" emissiveIntensity={0.55} roughness={0.24} />
        </BevelBox>
        {/* Circular roof cooling fans */}
        {[-1.12, 0.0, 1.12].map((ry, idx) => (
          <group key={idx} position={[0, ry, 0.28]}>
            <BevelBox args={[0.62, 0.62, 0.1]} radius={0.03}>
              <meshStandardMaterial color="#CBD5E1" roughness={0.4} metalness={0.5} />
            </BevelBox>
            <mesh position={[0, 0, 0.06]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.21, 0.21, 0.04, 24]} />
              <meshStandardMaterial color="#1E293B" roughness={0.5} metalness={0.7} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Corrugated Metallic Gangway Bridge with glowing emerald safety rails */}
      <group position={[0, (leftY + rightY) * 0.5, 0.3]} scale={[Math.max(0.01, bridgeOpen), 1, 1]}>
        <BevelBox args={[1.18, 0.78, 0.14]} radius={0.03}>
          <meshStandardMaterial color="#94A3B8" roughness={0.36} metalness={0.72} />
        </BevelBox>
        {[-0.36, -0.18, 0, 0.18, 0.36].map((gx, i) => (
          <mesh key={i} position={[gx, 0, 0.08]}>
            <boxGeometry args={[0.04, 0.72, 0.03]} />
            <meshStandardMaterial color="#475569" roughness={0.4} metalness={0.8} />
          </mesh>
        ))}
        <BevelBox args={[1.2, 0.08, 0.19]} position={[0, 0.37, 0.02]}>
          <meshStandardMaterial color="#22C55E" emissive="#16A34A" emissiveIntensity={1.6} />
        </BevelBox>
        <BevelBox args={[1.2, 0.08, 0.19]} position={[0, -0.37, 0.02]}>
          <meshStandardMaterial color="#22C55E" emissive="#16A34A" emissiveIntensity={1.6} />
        </BevelBox>
      </group>

      {/* Live gold data cubes crossing the bridge left <-> right */}
      {bridgeOpen > 0.35 &&
        [0, 0.33, 0.66].map((off, idx) => {
          const px = interpolate((localT * 1.35 + off) % 1, [0, 1], [-0.52, 0.52]);
          return (
            <BevelBox
              key={idx}
              args={[0.11, 0.11, 0.08]}
              position={[px, (leftY + rightY) * 0.5 + (idx - 1) * 0.18, 0.48]}
              rotation={[0.2, tSec * 3 + idx, 0.2]}
            >
              <meshStandardMaterial color="#FDE047" emissive="#F59E0B" emissiveIntensity={1.8} />
            </BevelBox>
          );
        })}

      {/* High-speed blurred side markers */}
      {Array.from({ length: 8 }).map((_, i) => {
        const y = -6.0 + (((i / 8) - tSec * 0.44 + 100) % 1) * 12;
        return (
          <group key={i}>
            <mesh position={[-2.35, y, 0.55]}>
              <boxGeometry args={[0.16, 0.9, 0.14]} />
              <meshStandardMaterial color="#64748B" roughness={0.65} />
            </mesh>
            <mesh position={[2.35, y, 0.55]}>
              <boxGeometry args={[0.16, 0.9, 0.14]} />
              <meshStandardMaterial color="#64748B" roughness={0.65} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
};

// ── WORLD C (18,-16,0): Full-View DA2S Vault 3D Relief + Cash Bundles + Signal ──────
const WorldCVaultBypass3D: React.FC<{
  tSec: number;
  colorTex: THREE.Texture | null;
  depthTex: THREE.Texture | null;
}> = ({ tSec, colorTex, depthTex }) => {
  const reliefGeo = useMemo(() => new THREE.PlaneGeometry(4.6, 8.2, 128, 224), []);
  useEffect(() => () => reliefGeo.dispose(), [reliefGeo]);

  const localT = Math.max(0, tSec - 20.0);
  const jump = gravityJumpCurve(localT, 0.65, { heightM: 0.68, crouchSec: 0.14 });
  const impact = lockImpactShake(localT, jump.landSec);
  const sq = squishWeightK(localT, jump.landSec);
  const stretch = stretchWeightK(localT, 1.4);
  const isRed = tSec >= 25.5;

  return (
    <group position={[18 + impact * 0.08, -16 + impact * 0.05, 0]}>
      {/* Full-frame DA2S 3D-displaced Steel Bank Vault */}
      <mesh geometry={reliefGeo} position={[0, 0, -0.45]}>
        <meshStandardMaterial
          map={colorTex || undefined}
          emissive="#FFFFFF"
          emissiveMap={colorTex || undefined}
          emissiveIntensity={0.82}
          color={colorTex ? "#FFFFFF" : "#1E293B"}
          displacementMap={depthTex || undefined}
          displacementScale={depthTex ? 0.9 : 0}
          displacementBias={-0.25}
          roughness={0.52}
          metalness={0.28}
        />
      </mesh>

      {/* Hero Popping 3D Pink-Gold Cash-Bundle Stacks (grounded cleanly on concrete floor!) */}
      {[0, 1, 2, 3].map((i) => {
        const popT = Math.max(0, localT - (0.3 + i * 0.28));
        const pop = Math.min(1, popT * 2.8);
        const bounce = popT > 0 ? Math.abs(Math.sin(popT * 5.0 + i)) * 0.1 * Math.exp(-popT * 0.7) : 0;
        const h = (0.36 + i * 0.19) * Math.max(0.05, pop);
        return (
          <group key={i} position={[-0.95 + i * 0.48, -1.08 + h * 0.5 + bounce, 1.1]}>
            <BevelBox args={[0.38, h, 0.32]} radius={0.04}>
              <meshStandardMaterial color="#EC4899" roughness={0.42} metalness={0.2} />
            </BevelBox>
            <BevelBox args={[0.4, 0.065, 0.34]} radius={0.015}>
              <meshStandardMaterial color="#FBBF24" emissive="#D97706" emissiveIntensity={0.55} roughness={0.22} metalness={0.85} />
            </BevelBox>
          </group>
        );
      })}

      {/* 3D Floating Brushed-Gold Shield Cube (replaces untextured black GLB silhouette!) */}
      <group
        position={[0.88, -0.05 + jump.y * 0.85, 1.2]}
        rotation={[0.14, tSec * 0.75, jump.rock * 0.16]}
        scale={[1 + sq * 0.08, 1 - sq * 0.1 + stretch * 0.05, 1 + sq * 0.08]}
      >
        <BevelBox args={[0.68, 0.68, 0.32]} radius={0.09}>
          <meshStandardMaterial color="#F59E0B" emissive="#D97706" emissiveIntensity={0.35} roughness={0.22} metalness={0.92} />
        </BevelBox>
        <mesh position={[0, 0, 0.19]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.2, 0.2, 0.08, 24]} />
          <meshStandardMaterial color="#0F172A" roughness={0.25} metalness={0.8} />
        </mesh>
      </group>

      {/* Crisp 3D Railway Signal Pole (Emerald Green -> Crimson Red at 25.5s!) */}
      <group position={[-1.08, 0.45, 1.18]}>
        <mesh position={[0, -0.92, 0]}>
          <cylinderGeometry args={[0.04, 0.05, 1.85, 12]} />
          <meshStandardMaterial color="#475569" roughness={0.4} metalness={0.8} />
        </mesh>
        <BevelBox args={[0.26, 0.54, 0.2]} radius={0.06}>
          <meshStandardMaterial color="#0F172A" roughness={0.35} metalness={0.7} />
        </BevelBox>
        <mesh position={[0, 0.11, 0.11]}>
          <sphereGeometry args={[0.085, 16, 16]} />
          <meshStandardMaterial
            color={isRed ? "#EF4444" : "#1E293B"}
            emissive="#EF4444"
            emissiveIntensity={isRed ? 2.8 : 0.08}
          />
        </mesh>
        <mesh position={[0, -0.11, 0.11]}>
          <sphereGeometry args={[0.085, 16, 16]} />
          <meshStandardMaterial
            color={!isRed ? "#10B981" : "#1E293B"}
            emissive="#10B981"
            emissiveIntensity={!isRed ? 2.8 : 0.08}
          />
        </mesh>
      </group>
    </group>
  );
};

// ── Single Continuous Spline Camera (Snap Whips — NEVER lingering in void!) ─────────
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

  const camState = useMemo(() => {
    const segA = (u: number) => ({
      pos: [
        interpolate(u, [0, 1], [-0.28, 0.22]),
        interpolate(u, [0, 1], [-0.12, 0.18]),
        interpolate(u, [0, 1], [9.65, 8.25]),
      ] as [number, number, number],
      look: [0.0, 0.05, 0] as [number, number, number],
    });
    const segB = (u: number) => ({
      pos: [
        interpolate(u, [0, 1], [-0.18, 0.16]),
        -16 + interpolate(u, [0, 1], [-0.35, 0.35]),
        interpolate(u, [0, 1], [10.45, 9.2]),
      ] as [number, number, number],
      look: [0, -16, 0.1] as [number, number, number],
    });
    const segC = (u: number) => ({
      pos: [
        18 + interpolate(u, [0, 1], [-0.26, 0.24]),
        -16 + interpolate(u, [0, 1], [-0.08, 0.2]),
        interpolate(u, [0, 1], [9.7, 8.35]),
      ] as [number, number, number],
      look: [18, -16, 0.15] as [number, number, number],
    });

    const lerp3 = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] => [
      a[0] + (b[0] - a[0]) * k,
      a[1] + (b[1] - a[1]) * k,
      a[2] + (b[2] - a[2]) * k,
    ];

    // Fast 0.45s whip transitions so stills at 0, 6, 13, 21, 28s are ALWAYS fully locked inside a rich world!
    if (tSec < 9.5) return segA(tSec / 9.5);
    if (tSec < 10.0) {
      const k = Easing.inOut(Easing.cubic)((tSec - 9.5) / 0.5);
      return { pos: lerp3(segA(1).pos, segB(0).pos, k), look: lerp3(segA(1).look, segB(0).look, k) };
    }
    if (tSec < 19.9) return segB((tSec - 10.0) / 9.9);
    if (tSec < 20.4) {
      const k = Easing.inOut(Easing.cubic)((tSec - 19.9) / 0.5);
      return { pos: lerp3(segB(1).pos, segC(0).pos, k), look: lerp3(segB(1).look, segC(0).look, k) };
    }
    return segC(Math.min(1, (tSec - 20.4) / 9.6));
  }, [tSec]);

  const composer = useMemo(() => {
    if (!enablePostFx || !gl || !scene || !camera) return null;
    gl.toneMapping = THREE.NoToneMapping;
    return createBlenderEeveeComposer(gl, scene, camera, {
      width: Math.max(1, width),
      height: Math.max(1, height),
      toneMapping: "agx_punchy",
      enableN8ao: true,
      enableDof: false,
      bloomIntensity: 0.26,
      bloomThreshold: 1.05,
    });
  }, [enablePostFx, gl, scene, camera, width, height]);

  useEffect(() => {
    return () => {
      if (composer) composer.dispose();
      if (gl) gl.toneMapping = THREE.AgXToneMapping;
    };
  }, [composer, gl]);

  useEffect(() => {
    if (!scene) return;
    if (frame <= 2 || frame === 10 || frame % 60 === 0) {
      upgradeSceneToPrismaPbr(scene, {
        clampLaw4Albedo: true,
        enforceBinaryMetalness: true,
        enableSpecularAa: true,
        enableTurquinGgx: true,
        autoAttachMicroMaps: true,
        defaultMicroMapKind: "anodized_carbon",
      });
    }
  }, [scene, frame]);

  useEffect(() => {
    if (!camera) return;
    camera.position.set(camState.pos[0], camState.pos[1], camState.pos[2]);
    camera.lookAt(camState.look[0], camState.look[1], camState.look[2]);
    camera.updateMatrixWorld();
    if (composer) composer.render();
  }, [camera, camState, composer, frame]);

  return null;
};

export const ContinuousProof3D: React.FC<ContinuousProof3DProps> = ({
  qrPhotoPath = DEFAULT_QR_PHOTO,
  qrDepthPath = DEFAULT_QR_DEPTH,
  vaultPhotoPath = DEFAULT_VAULT_PHOTO,
  vaultDepthPath = DEFAULT_VAULT_DEPTH,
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

  const [stageCtx, setStageCtx] = useState<{ gl: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.Camera } | null>(null);

  const handleCreated = useCallback(
    (state: { gl: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.Camera }) => {
      state.gl.toneMapping = enablePostFx ? THREE.NoToneMapping : THREE.AgXToneMapping;
      state.gl.toneMappingExposure = 1.05;
      state.gl.outputColorSpace = THREE.SRGBColorSpace;
      state.gl.shadowMap.enabled = true;
      state.gl.shadowMap.type = THREE.PCFShadowMap;
      const procEnv = getOrBuildProceduralPmrem(state.gl, "studio_dark");
      if (procEnv) state.scene.environment = procEnv;
      upgradeSceneToPrismaPbr(state.scene, {
        clampLaw4Albedo: true,
        enforceBinaryMetalness: true,
        enableSpecularAa: true,
        enableTurquinGgx: true,
        autoAttachMicroMaps: true,
        defaultMicroMapKind: "anodized_carbon",
      });
      setStageCtx({ gl: state.gl, scene: state.scene, camera: state.camera });
    },
    [enablePostFx],
  );

  const activeCaption = captions.find((c) => tSec >= c.startSec && tSec < c.endSec) || captions[captions.length - 1];
  const worldTag =
    tSec < 9.75 ? "ANGLE 01 // DA2S 3D RELIEF QR" : tSec < 20.15 ? "ANGLE 02 // LIVE SWITCH RAILS" : "ANGLE 03 // VAULT 3D + PHYSICS";
  const inWorldB = tSec >= 10.1 && tSec <= 19.8;
  const inWorldC = tSec >= 20.5;

  return (
    <AbsoluteFill style={{ backgroundColor: "#0B1120", overflow: "hidden" }}>
      {includeAudio && audioPath ? <Audio src={staticFile(audioPath)} /> : null}

      <ThreeCanvas
        width={width}
        height={height}
        shadows
        camera={{ position: [-0.28, -0.12, 9.65], fov: 40, near: 0.1, far: 120 }}
        gl={{ antialias: true, alpha: false, powerPreference: "default" }}
        onCreated={handleCreated}
      >
        <color attach="background" args={["#0E172A"]} />
        <hemisphereLight args={["#FFFFFF", "#334155", 1.2]} />
        <directionalLight position={[6, 9, 10]} intensity={2.25} color="#FFF6E5" castShadow />
        <directionalLight position={[-7, -10, 8]} intensity={1.2} color="#38BDF8" />
        <directionalLight position={[20, -10, 10]} intensity={1.9} color="#FDE68A" />

        <WorldAChaiQr3D tSec={tSec} colorTex={qrColor} depthTex={qrDepth} />
        <WorldBScrollingRails3D tSec={tSec} frame={frame} fps={fps} />
        <WorldCVaultBypass3D tSec={tSec} colorTex={vaultColor} depthTex={vaultDepth} />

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

      {/* World B crisp SVG overlays: white speed chevrons + real glowing green 'H' gap alignment bracket */}
      {inWorldB && (
        <AbsoluteFill style={{ pointerEvents: "none" }}>
          {[0, 1, 2, 3].map((i) => {
            const cy = 1280 - ((tSec * 220 + i * 260) % 1040);
            return (
              <svg
                key={i}
                width="92"
                height="56"
                viewBox="0 0 104 62"
                style={{ position: "absolute", left: 196, top: cy, opacity: 0.9 }}
              >
                <path d="M12 50 L52 12 L92 50" fill="none" stroke="#FFFFFF" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            );
          })}

          {/* Crisp emerald 'H' alignment bracket between the two trains (Vigyan Recharge reference match!) */}
          <svg
            width="160"
            height="140"
            viewBox="0 0 160 140"
            style={{ position: "absolute", left: 460, top: 820, opacity: 0.95 }}
          >
            <path d="M18 16 L18 124 M142 16 L142 124 M18 70 L142 70" fill="none" stroke="#4ADE80" strokeWidth="10" strokeLinecap="round" />
          </svg>

          <div style={{ position: "absolute", left: 56, top: 530, padding: "10px 18px", borderRadius: 12, backgroundColor: "rgba(6,11,22,0.88)", border: "2px solid #FB923C" }}>
            <HinglishText text="user@upi" sizePx={24} variant="mono" weight={800} color="#FDBA74" />
          </div>
          <div style={{ position: "absolute", right: 56, top: 530, padding: "10px 18px", borderRadius: 12, backgroundColor: "rgba(6,11,22,0.88)", border: "2px solid #22D3EE" }}>
            <HinglishText text="BANK CODE" sizePx={24} variant="mono" weight={800} color="#67E8F9" />
          </div>
        </AbsoluteFill>
      )}

      {inWorldC && (
        <div
          style={{
            position: "absolute",
            right: 48,
            top: 76,
            padding: "8px 18px",
            borderRadius: 999,
            backgroundColor: "rgba(6,11,22,0.88)",
            border: `2px solid ${tSec >= 25.5 ? "#EF4444" : "#10B981"}`,
          }}
        >
          <HinglishText text={tSec >= 25.5 ? "COST / DELAY STOP" : "763 BANKS ACTIVE"} sizePx={18} variant="mono" weight={900} color={tSec >= 25.5 ? "#FCA5A5" : "#6EE7B7"} />
        </div>
      )}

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

      {/* Bottom caption bar (Shorts/Reels >=260px safe zone) */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 440,
          pointerEvents: "none",
          background: "linear-gradient(180deg, rgba(6,11,22,0) 0%, rgba(6,11,22,0.62) 72%, rgba(6,11,22,0.88) 100%)",
        }}
      />
      <div style={{ position: "absolute", left: 56, right: 56, bottom: 268, display: "flex", justifyContent: "center" }}>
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
