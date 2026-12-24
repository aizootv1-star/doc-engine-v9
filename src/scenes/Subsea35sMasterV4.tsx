import React, { useEffect, useMemo, useRef, useState } from "react";
import { ThreeCanvas } from "@remotion/three";
import { evolvePath } from "@remotion/paths";
import { noise2D } from "@remotion/noise";
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  createGlassRefractionMaterial,
  createOceanWaterMaterial,
  createUnderwaterCausticMaterial,
} from "../core/byoxShaderKit";
import { mulberry32, solveDropBounce } from "../core/deterministicPhysics";
import { GsapWiggleStamp } from "../core/GsapMotionKit";
import { AE_EASE_PRESETS, evalCubicBezier, evalNumberTrack } from "../core/keyframeTrack";
import { SHADER_NAMES } from "../core/shaderTransitions/registry";
import timestampsData from "../data/subseaV4Timestamps.json";

/** Code Bible §2 Rule 2: Independent on/off switches for every named 3D technique. */
export interface CodeBible3dToggles {
  aces: boolean;
  ibl: boolean;
  softShadows: boolean;
  heightFog: boolean;
  instancedParticles: boolean;
  godRays: boolean;
  selectiveGlow: boolean;
  filmGrade: boolean;
}

export const DEFAULT_3D_TOGGLES: CodeBible3dToggles = {
  aces: true,
  ibl: true,
  softShadows: true,
  heightFog: true,
  instancedParticles: true,
  godRays: true,
  selectiveGlow: true,
  filmGrade: true,
};

export interface Subsea35sMasterV4Props {
  /** Optional debug flag to display active factory engine badge per beat. */
  showEngineHud?: boolean;
  /** Independent Code Bible §2/§4 named technique switches (all ON by default). */
  effects?: Partial<CodeBible3dToggles>;
}

/** Shared `onCreated` configurator: ACES Filmic + sRGB + PMREM IBL + PCF soft shadows. */
function configureBibleRenderer(
  state: { gl: THREE.WebGLRenderer; scene: THREE.Scene },
  fx: CodeBible3dToggles,
  exposure = 1.12,
): void {
  const { gl, scene } = state;
  if (fx.aces) {
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = exposure;
    gl.outputColorSpace = THREE.SRGBColorSpace;
  } else {
    gl.toneMapping = THREE.NoToneMapping;
  }
  gl.shadowMap.enabled = fx.softShadows;
  gl.shadowMap.type = THREE.PCFShadowMap;

  if (fx.ibl && !scene.userData.__bibleIblReady) {
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();
    const env = new RoomEnvironment();
    const envRT = pmrem.fromScene(env, 0.04);
    scene.environment = envRT.texture;
    scene.userData.__bibleIblReady = true;
    env.dispose();
    pmrem.dispose();
  }
}

/** Shared 3D soft-beam additive volumetric god-rays (SwANGLE-safe, zero grey slab!). */
const VolumetricGodRays3D: React.FC<{ tSec: number; color?: string; opacity?: number }> = ({
  tSec,
  color = "#7DD3FC",
  opacity = 0.14,
}) => {
  const beamTex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 256;
    const ctx = c.getContext("2d");
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0.0, "rgba(255,255,255,0.0)");
      grad.addColorStop(0.18, "rgba(255,255,255,0.92)");
      grad.addColorStop(0.65, "rgba(255,255,255,0.32)");
      grad.addColorStop(1.0, "rgba(255,255,255,0.0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 256);
      // Soft horizontal edge fade
      const hGrad = ctx.createLinearGradient(0, 0, 64, 0);
      hGrad.addColorStop(0.0, "rgba(0,0,0,1)");
      hGrad.addColorStop(0.28, "rgba(0,0,0,0)");
      hGrad.addColorStop(0.72, "rgba(0,0,0,0)");
      hGrad.addColorStop(1.0, "rgba(0,0,0,1)");
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = hGrad;
      ctx.fillRect(0, 0, 64, 256);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }, []);
  useEffect(() => () => beamTex.dispose(), [beamTex]);

  const beams = useMemo(
    () => [
      { x: -1.6, z: -0.9, rotZ: -0.28, w: 1.5, phase: 0.0 },
      { x: -0.3, z: -1.2, rotZ: -0.14, w: 1.9, phase: 1.4 },
      { x: 1.1, z: -0.7, rotZ: -0.22, w: 1.4, phase: 2.7 },
    ],
    [],
  );

  return (
    <group position={[0, 1.35, 0.25]}>
      {beams.map((b, i) => (
        <mesh key={i} position={[b.x + Math.sin(tSec * 0.45 + b.phase) * 0.25, 0.6, b.z]} rotation={[0, 0, b.rotZ]}>
          <planeGeometry args={[b.w, 8.2]} />
          <meshBasicMaterial
            map={beamTex}
            color={color}
            transparent
            opacity={opacity * (0.75 + 0.25 * Math.sin(tSec * 0.9 + b.phase))}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );
};

/** Shared true 3D `<instancedMesh>` drifting marine snow particles (Mulberry32 seeded!). */
const InstancedMarineSnow3D: React.FC<{ tSec: number; count?: number; color?: string; liftBurst?: number }> = ({
  tSec,
  count = 110,
  color = "#CBEBFF",
  liftBurst = 0,
}) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => new THREE.SphereGeometry(0.022, 6, 6), []);
  const mat = useMemo(
    () => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.52, depthWrite: false }),
    [color],
  );
  const seeds = useMemo(() => {
    const rng = mulberry32(884422);
    return Array.from({ length: count }, () => ({
      x: (rng() - 0.5) * 6.4,
      y: (rng() - 0.5) * 8.4,
      z: (rng() - 0.5) * 3.8 + 0.6,
      s: 0.55 + rng() * 1.65,
      vy: 0.14 + rng() * 0.26,
      vx: (rng() - 0.5) * 0.12,
      ph: rng() * Math.PI * 2,
    }));
  }, [count]);

  useEffect(() => () => {
    geo.dispose();
    mat.dispose();
  }, [geo, mat]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    const im = meshRef.current;
    if (!im) return;
    for (let i = 0; i < seeds.length; i++) {
      const p = seeds[i];
      const yWrap = ((((p.y - tSec * p.vy + 4.2 + liftBurst * 1.4) % 8.4) + 8.4) % 8.4) - 4.2;
      const xDrift = p.x + Math.sin(tSec * 0.7 + p.ph) * 0.18 + tSec * p.vx;
      dummy.position.set(xDrift, yWrap, p.z);
      const sc = p.s * (1 + liftBurst * 0.8);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
  }, [tSec, seeds, dummy, liftBurst]);

  return <instancedMesh ref={meshRef} args={[geo, mat, count]} />;
};

interface WordItem {
  word: string;
  start: number;
  end: number;
}
interface SegmentItem {
  start: number;
  end: number;
  text: string;
}

const TS = timestampsData as {
  durationSec: number;
  segments: SegmentItem[];
  words: WordItem[];
};

const KEYWORDS = new Set([
  "reel", "message", "upi", "paisa", "99%", "550", "14", "35", "chakkar",
  "17", "millimeter", "roshni", "8,000", "titanic", "shark", "anchor", "70%",
  "offline", "cable",
]);

const BEATS = [
  { id: "b01", start: 0.0, end: 6.31, seam: "cinematic-zoom", engine: "CODE_3D_PHONE + KEYFRAME_TRACK" },
  { id: "b02", start: 6.31, end: 11.417, seam: "ripple-waves", engine: "BYOX_GERSTNER_OCEAN + CAUSTICS" },
  { id: "b03", start: 11.417, end: 17.427, seam: "sdf-iris", engine: "THREE_GLOBE_2K + PATHS_35X" },
  { id: "b04", start: 17.427, end: 23.436, seam: "domain-warp", engine: "DA2S_3D_MESH + DRAW_CALLOUTS" },
  { id: "b05", start: 23.436, end: 29.144, seam: "light-leak", engine: "BYOX_SILICA_TUNNEL + CALLBACK" },
  { id: "b06", start: 29.144, end: 35.454, seam: "whip-pan", engine: "DEPTH_SHAFT_8000M_VS_TITANIC" },
  { id: "b07", start: 35.454, end: 40.562, seam: "chromatic-split", engine: "DA2S_SHARK_3D + GSAP_WIGGLE" },
  { id: "b08", start: 40.562, end: 46.571, seam: "chromatic-split", engine: "DA2S_ANCHOR_3D + PHYSICS_DROP" },
  { id: "b09", start: 46.571, end: 52.58, seam: "cinematic-zoom", engine: "BLACKOUT + LOOP_TO_B01_PHONE" },
] as const;

const FONT_SANS = "'Inter', 'DejaVu Sans', 'Liberation Sans', 'Noto Sans', Arial, sans-serif";
const FONT_MONO = "'JetBrains Mono', 'DejaVu Sans Mono', monospace";

/** Synchronous Remotion-safe texture loader with cache + disposal guard. */
const _texCache = new Map<string, THREE.Texture>();
function useCachedTexture(relPath: string | undefined, isColor: boolean): THREE.Texture | null {
  const [tex, setTex] = useState<THREE.Texture | null>(() => (relPath ? _texCache.get(relPath) ?? null : null));

  useEffect(() => {
    if (!relPath) {
      setTex(null);
      return;
    }
    const hit = _texCache.get(relPath);
    if (hit) {
      setTex(hit);
      return;
    }
    let cancelled = false;
    const handle = delayRender(`v4 tex: ${relPath}`);
    const loader = new THREE.TextureLoader();
    loader.load(
      staticFile(relPath),
      (loaded) => {
        if (cancelled) {
          loaded.dispose();
          continueRender(handle);
          return;
        }
        loaded.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        loaded.wrapS = THREE.ClampToEdgeWrapping;
        loaded.wrapT = THREE.ClampToEdgeWrapping;
        loaded.needsUpdate = true;
        _texCache.set(relPath, loaded);
        setTex(loaded);
        continueRender(handle);
      },
      undefined,
      () => {
        if (!cancelled) setTex(null);
        continueRender(handle);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [relPath, isColor]);

  return tex;
}

/** Real DA2S Depth-Displaced 3D Mesh (IBL + ACES + Fog + God Rays + 3D Instanced Marine Snow). */
const Da2sReliefScene: React.FC<{
  colorPath: string;
  depthPath: string;
  localF: number;
  durF: number;
  fps: number;
  fx: CodeBible3dToggles;
  fogColor?: string;
  fogDensity?: number;
  dispScale?: number;
  yawRange?: [number, number];
  pitchRange?: [number, number];
  zRange?: [number, number];
  impactYOffset?: number;
  burstStrength?: number;
}> = ({
  colorPath,
  depthPath,
  localF,
  durF,
  fps,
  fx,
  fogColor = "#04121E",
  fogDensity = 0.085,
  dispScale = 1.05,
  yawRange = [-0.17, 0.17],
  pitchRange = [-0.07, 0.06],
  zRange = [0.25, 1.05],
  impactYOffset = 0,
  burstStrength = 0,
}) => {
  const colorTex = useCachedTexture(colorPath, true);
  const depthTex = useCachedTexture(depthMapOrFallback(depthPath), false);
  const geo = useMemo(() => new THREE.PlaneGeometry(3.55, 6.3, 96, 168), []);
  useEffect(() => () => geo.dispose(), [geo]);

  const p = Math.max(0, Math.min(1, localF / Math.max(1, durF)));
  const e = evalCubicBezier(p, AE_EASE_PRESETS.cinematicDrift);
  const yaw = yawRange[0] + (yawRange[1] - yawRange[0]) * e;
  const pitch = pitchRange[0] + (pitchRange[1] - pitchRange[0]) * e;
  const z = zRange[0] + (zRange[1] - zRange[0]) * e;
  const tSec = localF / Math.max(1, fps);

  return (
    <>
      <color attach="background" args={[fogColor]} />
      {fx.heightFog && <fogExp2 attach="fog" args={[fogColor, fogDensity]} />}
      <ambientLight intensity={0.58} color="#CBEBFF" />
      <directionalLight
        position={[2.4, 3.8, 4.2]}
        intensity={1.55}
        color="#FFFFFF"
        castShadow={fx.softShadows}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <directionalLight position={[-2.6, -0.8, 2.5]} intensity={0.62} color="#38BDF8" />
      <group position={[0, impactYOffset, z]} rotation={[pitch + Math.sin(tSec * 0.9) * 0.015, yaw, 0]}>
        {colorTex && depthTex && (
          <mesh geometry={geo} castShadow={fx.softShadows} receiveShadow={fx.softShadows}>
            <meshStandardMaterial
              map={colorTex}
              displacementMap={depthTex}
              displacementScale={dispScale}
              displacementBias={-dispScale * 0.42}
              roughness={0.72}
              metalness={0.14}
              envMapIntensity={0.85}
              side={THREE.DoubleSide}
            />
          </mesh>
        )}
      </group>
      {fx.godRays && <VolumetricGodRays3D tSec={tSec} color="#7DD3FC" opacity={0.12} />}
      {fx.instancedParticles && <InstancedMarineSnow3D tSec={tSec} count={96} liftBurst={burstStrength} />}
    </>
  );
};

function depthMapOrFallback(p: string): string {
  return p;
}

/** B02: Real 3D Gerstner Ocean Surface + Underwater Caustics + God Rays + 3D Instanced Snow. */
const OceanWavesScene: React.FC<{ localF: number; durF: number; fps: number; fx: CodeBible3dToggles }> = ({
  localF,
  durF,
  fps,
  fx,
}) => {
  const tSec = localF / Math.max(1, fps);
  const oceanMat = useMemo(() => createOceanWaterMaterial({ waveAmplitude: 0.46, waveSpeed: 1.3 }), []);
  const causticMat = useMemo(() => createUnderwaterCausticMaterial({ intensity: 0.56, scale: 1.65 }), []);
  useEffect(() => () => {
    oceanMat.dispose();
    causticMat.dispose();
  }, [oceanMat, causticMat]);

  oceanMat.uniforms.uTime.value = tSec;
  causticMat.uniforms.uTime.value = tSec;

  const p = Math.max(0, Math.min(1, localF / Math.max(1, durF)));
  const e = evalCubicBezier(p, AE_EASE_PRESETS.easyEase);
  const waveY = interpolate(e, [0, 1], [-0.35, 2.35], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const fiberX = interpolate(p, [0, 1], [-3.2, 3.2]);

  return (
    <>
      <color attach="background" args={["#041522"]} />
      {fx.heightFog && <fogExp2 attach="fog" args={["#041522", 0.08]} />}
      <ambientLight intensity={0.55} color="#7DD3FC" />
      <directionalLight position={[3, 7, 4]} intensity={1.9} color="#E0F2FE" castShadow={fx.softShadows} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, waveY, -2]} material={oceanMat}>
        <planeGeometry args={[28, 28, 92, 92]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -2.15, -1.5]} material={causticMat}>
        <planeGeometry args={[14, 14]} />
      </mesh>
      <mesh rotation={[0, 0.25, Math.PI / 2]} position={[0, -1.9, -0.4]} castShadow={fx.softShadows} receiveShadow={fx.softShadows}>
        <cylinderGeometry args={[0.17, 0.17, 12, 28]} />
        <meshStandardMaterial color="#1E293B" roughness={0.38} metalness={0.78} envMapIntensity={1.2} />
      </mesh>
      {/* Selective emissive fiber light pulse */}
      <mesh position={[fiberX, -1.9, -0.4 + fiberX * 0.25]}>
        <sphereGeometry args={[0.20, 18, 18]} />
        <meshBasicMaterial color="#E0F2FE" />
      </mesh>
      {fx.selectiveGlow && (
        <mesh position={[fiberX, -1.9, -0.4 + fiberX * 0.25]}>
          <sphereGeometry args={[0.52, 18, 18]} />
          <meshBasicMaterial color="#38BDF8" transparent opacity={0.32} depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
      )}
      {fx.godRays && <VolumetricGodRays3D tSec={tSec} color="#7DD3FC" opacity={0.18} />}
      {fx.instancedParticles && <InstancedMarineSnow3D tSec={tSec} count={90} />}
    </>
  );
};

/** B03: Real 3D Rotating Earth Globe (NASA Blue Marble 2K + Fresnel Atmosphere + Orbital Rings). */
const Globe3DScene: React.FC<{ localF: number; durF: number; fps: number; fx: CodeBible3dToggles }> = ({
  localF,
  durF,
  fps,
  fx,
}) => {
  const tSec = localF / Math.max(1, fps);
  const earthTex = useCachedTexture("subsea-v4/earth_blue_marble_2k.jpg", true);
  const atmosMat = useMemo(() => createGlassRefractionMaterial({ tint: "#38BDF8", opacity: 0.04, rimIntensity: 0.72 }), []);
  const p = Math.max(0, Math.min(1, localF / Math.max(1, durF)));
  const spin = p * Math.PI * 0.9 + 0.4;
  const ringGeos = useMemo(() => {
    const arr: THREE.TorusGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      arr.push(new THREE.TorusGeometry(1.80 + i * 0.045, 0.015, 8, 96, Math.PI * 2));
    }
    return arr;
  }, []);
  useEffect(() => () => {
    ringGeos.forEach((g) => g.dispose());
    atmosMat.dispose();
  }, [ringGeos, atmosMat]);

  return (
    <>
      <color attach="background" args={["#02060D"]} />
      <ambientLight intensity={0.62} color="#CBEBFF" />
      <directionalLight position={[4, 3, 5]} intensity={1.85} color="#FFFFFF" />
      <directionalLight position={[-4, -2, -3]} intensity={0.58} color="#38BDF8" />
      <group position={[0, -0.15, interpolate(p, [0, 1], [-0.4, 0.55])]}>
        <mesh rotation={[0.24, spin, 0.08]}>
          <sphereGeometry args={[1.68, 64, 64]} />
          {earthTex ? (
            <meshStandardMaterial map={earthTex} roughness={0.58} metalness={0.12} envMapIntensity={0.85} />
          ) : (
            <meshStandardMaterial color="#0E3A5C" roughness={0.6} />
          )}
        </mesh>
        {fx.selectiveGlow && (
          <mesh material={atmosMat}>
            <sphereGeometry args={[1.76, 48, 48]} />
          </mesh>
        )}
        {ringGeos.map((rg, idx) => (
          <mesh key={idx} geometry={rg} rotation={[0.45 + idx * 0.34, spin * 0.4 + idx * 0.55, idx * 0.28]}>
            <meshBasicMaterial
              color={idx % 2 === 0 ? "#38BDF8" : "#FACC15"}
              transparent
              opacity={Math.min(0.9, Math.max(0, p * 1.4 - idx * 0.14))}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>
      {fx.instancedParticles && <InstancedMarineSnow3D tSec={tSec} count={80} color="#E0F2FE" />}
    </>
  );
};

/** B05: Real 3D Silica Optical Fiber Tunnel (SwANGLE-safe Refraction + Selective Glow + Fog). */
const FiberTunnelScene: React.FC<{ localF: number; durF: number; fps: number; fx: CodeBible3dToggles }> = ({
  localF,
  fps,
  fx,
}) => {
  const tSec = localF / Math.max(1, fps);
  const glassMat = useMemo(() => createGlassRefractionMaterial({ tint: "#58D8FF", opacity: 0.14, rimIntensity: 0.94 }), []);
  useEffect(() => () => glassMat.dispose(), [glassMat]);

  const rings = useMemo(() => Array.from({ length: 18 }, (_, i) => i), []);

  return (
    <>
      <color attach="background" args={["#020912"]} />
      {fx.heightFog && <fogExp2 attach="fog" args={["#020912", 0.085]} />}
      <ambientLight intensity={0.45} color="#38BDF8" />
      <pointLight position={[0, 0, -2]} intensity={3.8} color="#38BDF8" distance={18} />
      {rings.map((i) => {
        const z = ((i * 1.3 + tSec * 8.0) % 23) - 18;
        const glow = i % 3 === 0 ? "#FACC15" : "#38BDF8";
        return (
          <group key={i} position={[0, 0, z]}>
            <mesh material={glassMat}>
              <torusGeometry args={[2.1, 0.14, 16, 48]} />
            </mesh>
            <mesh>
              <torusGeometry args={[2.02, 0.032, 8, 48]} />
              <meshBasicMaterial color={glow} transparent opacity={0.86} blending={THREE.AdditiveBlending} depthWrite={false} />
            </mesh>
          </group>
        );
      })}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -7]} material={glassMat}>
        <cylinderGeometry args={[2.35, 2.35, 24, 32, 1, true]} />
      </mesh>
      {fx.instancedParticles && <InstancedMarineSnow3D tSec={tSec * 2.2} count={85} color="#7DD3FC" />}
    </>
  );
};

/** Code-drawn 3D tilted smartphone UI (used identically in B01 Opening & B09 Seamless Loop!). */
const PhoneHeroUI: React.FC<{ progress: number; isLoopReturn: boolean; localF: number; fps: number }> = ({
  progress,
  isLoopReturn,
  localF,
  fps,
}) => {
  const scrollY = -interpolate(progress, [0, 0.65], [0, 260], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const msgPop = isLoopReturn ? 1 : evalCubicBezier(Math.max(0, Math.min(1, (localF - 46) / 14)), AE_EASE_PRESETS.backOvershoot);
  const upiPop = isLoopReturn ? 1 : evalCubicBezier(Math.max(0, Math.min(1, (localF - 88) / 14)), AE_EASE_PRESETS.backOvershoot);

  // Dive straight INTO the phone screen at end of B01; inverse fly OUT at end of B09!
  const zoomDive = isLoopReturn
    ? evalNumberTrack(localF, [
        { frame: 0, value: 4.8, ease: "expoOut" },
        { frame: Math.round(fps * 1.4), value: 1.0, ease: "cinematicDrift" },
        { frame: Math.round(fps * 4.5), value: 1.02 },
      ])
    : evalNumberTrack(localF, [
        { frame: 0, value: 0.96, ease: "expoOut" },
        { frame: Math.round(fps * 4.6), value: 1.04, ease: "power2In" },
        { frame: Math.round(fps * 6.3), value: 4.8 },
      ]);

  const tiltX = isLoopReturn ? 4 : interpolate(progress, [0, 0.72, 1], [12, 5, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const tiltY = isLoopReturn ? -4 : interpolate(progress, [0, 0.72, 1], [-14, -4, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", background: "radial-gradient(circle at 50% 45%, #0D2A3D 0%, #030910 72%)" }}>
      <div
        style={{
          width: 470,
          height: 860,
          borderRadius: 56,
          backgroundColor: "#0B111A",
          border: "8px solid #1E293B",
          boxShadow: "0 45px 90px rgba(0,0,0,0.75), 0 0 60px rgba(56,189,248,0.22)",
          padding: 18,
          overflow: "hidden",
          transform: `perspective(1200px) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg) scale(${zoomDive.toFixed(4)})`,
        }}
      >
        {/* Inner Glowing Screen */}
        <div style={{ width: "100%", height: "100%", borderRadius: 40, overflow: "hidden", position: "relative", backgroundColor: "#050E18" }}>
          {/* Scrolling Reel Feed Cards */}
          <div style={{ transform: `translateY(${scrollY.toFixed(1)}px)` }}>
            {[
              { bg: "linear-gradient(160deg,#0EA5E9 0%,#0F172A 100%)", tag: "REEL #1", txt: "Ocean Fiber Network" },
              { bg: "linear-gradient(160deg,#14B8A6 0%,#09131C 100%)", tag: "REEL #2", txt: "Next Video Loading..." },
            ].map((card, i) => (
              <div
                key={i}
                style={{
                  height: 760,
                  margin: 14,
                  borderRadius: 28,
                  background: card.bg,
                  padding: 28,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                }}
              >
                <div style={{ alignSelf: "flex-start", padding: "6px 14px", borderRadius: 20, backgroundColor: "rgba(0,0,0,0.45)", color: "#F8FAFC", fontSize: 18, fontWeight: 800, fontFamily: FONT_MONO }}>
                  {card.tag}
                </div>
                <div>
                  <div style={{ width: 64, height: 64, borderRadius: "50%", backgroundColor: "rgba(255,255,255,0.2)", marginBottom: 14, display: "flex", alignItems: "center", justifyContent: "center", color: "#FFFFFF", fontSize: 28 }}>
                    ▶
                  </div>
                  <div style={{ fontSize: 34, fontWeight: 900, color: "#FFFFFF" }}>{card.txt}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Friend Message Notification Pop */}
          {msgPop > 0.02 && (
            <div
              style={{
                position: "absolute",
                left: 18,
                right: 18,
                top: 44,
                padding: "16px 20px",
                borderRadius: 20,
                backgroundColor: "rgba(15,23,42,0.95)",
                border: "2px solid #38BDF8",
                boxShadow: "0 12px 30px rgba(0,0,0,0.5)",
                transform: `translateY(${((1 - msgPop) * -40).toFixed(1)}px) scale(${(0.85 + 0.15 * msgPop).toFixed(3)})`,
                opacity: Math.min(1, msgPop),
                display: "flex",
                alignItems: "center",
                gap: 14,
              }}
            >
              <div style={{ width: 42, height: 42, borderRadius: "50%", backgroundColor: "#38BDF8", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, color: "#04101A", fontSize: 22 }}>
                R
              </div>
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, color: "#38BDF8", fontFamily: FONT_MONO }}>MESSAGE RECEIVED</div>
                <div style={{ fontSize: 21, fontWeight: 700, color: "#FFFFFF" }}>Bhai ₹250 bhej de!</div>
              </div>
            </div>
          )}

          {/* UPI Green Check Slam */}
          {upiPop > 0.02 && (
            <div
              style={{
                position: "absolute",
                left: 24,
                right: 24,
                bottom: 54,
                padding: "18px 22px",
                borderRadius: 22,
                backgroundColor: "#052E16",
                border: "2.5px solid #22C55E",
                boxShadow: "0 14px 36px rgba(34,197,94,0.35)",
                transform: `scale(${(0.7 + 0.3 * upiPop).toFixed(3)})`,
                opacity: Math.min(1, upiPop),
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, color: "#86EFAC", fontFamily: FONT_MONO }}>UPI INSTANT PAY</div>
                <div style={{ fontSize: 30, fontWeight: 900, color: "#FFFFFF", fontVariantNumeric: "tabular-nums" }}>₹250 SENT</div>
              </div>
              <div style={{ width: 52, height: 52, borderRadius: "50%", backgroundColor: "#22C55E", color: "#052E16", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 32, fontWeight: 900 }}>
                ✓
              </div>
            </div>
          )}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const Subsea35sMasterV4: React.FC<Subsea35sMasterV4Props> = ({ showEngineHud = false, effects }) => {
  const fx: CodeBible3dToggles = { ...DEFAULT_3D_TOGGLES, ...(effects || {}) };
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const t = frame / fps;

  // Deterministic marine snow particles (Mulberry32 seeded — zero Math.random())
  const particles = useMemo(() => {
    const rng = mulberry32(20261225);
    return Array.from({ length: 44 }, (_, i) => ({
      id: i,
      x: rng() * width,
      y: rng() * height,
      r: 1.4 + rng() * 3.0,
      vy: 16 + rng() * 38,
      vx: (rng() - 0.5) * 14,
      a: 0.14 + rng() * 0.34,
    }));
  }, [width, height]);

  // Active beat index (ONLY ONE WebGL <ThreeCanvas> mounted at a time -> zero SwANGLE context leaks!)
  const beatIdx = Math.max(0, BEATS.findIndex((b) => t >= b.start && t < b.end));
  const activeBeat = BEATS[beatIdx === -1 ? BEATS.length - 1 : beatIdx];
  const localT = Math.max(0, t - activeBeat.start);
  const localDur = Math.max(0.2, activeBeat.end - activeBeat.start);
  const localF = Math.round(localT * fps);
  const durF = Math.max(1, Math.round(localDur * fps));
  const beatProg = Math.min(1, localT / localDur);

  // Physics drop solver for B08 anchor impact (`deterministicPhysics.ts`!)
  const anchorDrop = activeBeat.id === "b08"
    ? solveDropBounce(localT, { startHeight: 1.65, groundY: 0, gravity: 11.5, restitution: 0.32 })
    : null;
  const shakeX = anchorDrop && anchorDrop.impactStrength > 0.02
    ? noise2D("ancX", frame * 2.1, 0.5) * 18 * anchorDrop.impactStrength
    : 0;
  const shakeY = anchorDrop && anchorDrop.impactStrength > 0.02
    ? noise2D("ancY", 0.5, frame * 2.3) * 16 * anchorDrop.impactStrength
    : 0;

  // Active caption segment & word list locked in bottom safe zone (>= 280px clear!)
  const activeSeg = useMemo(
    () => TS.segments.find((s) => t >= s.start && t < s.end) || TS.segments[TS.segments.length - 1],
    [t],
  );
  const segWords = useMemo(
    () => (activeSeg ? TS.words.filter((w) => w.start >= activeSeg.start - 0.02 && w.end <= activeSeg.end + 0.02) : []),
    [activeSeg],
  );

  // B09 "poora desh offline" blackout flicker (47.8s - 48.55s)
  const offlineFlicker =
    activeBeat.id === "b09" && t >= 47.8 && t <= 48.55
      ? (Math.sin(frame * 2.4) > 0.1 ? 0.78 : 0.12)
      : 0;

  // Verified shader transition availability check (from hyperframes Apache-2.0 registry)
  const seamActive = localF < 10 && activeBeat.id !== "b01" && SHADER_NAMES.includes(activeBeat.seam as (typeof SHADER_NAMES)[number]);
  const seamAlpha = seamActive ? (1 - localF / 10) * 0.55 : 0;

  // B06 vertical depth shaft metrics (0m -> 3,800m Titanic -> 8,000m Japan Trench!)
  const depthMeters = Math.round(evalCubicBezier(beatProg, AE_EASE_PRESETS.easyEase) * 8000);
  const depthY = interpolate(depthMeters, [0, 8000], [180, 1460]);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#040A12",
        overflow: "hidden",
        fontFamily: FONT_SANS,
        transform: `translate3d(${shakeX.toFixed(1)}px, ${shakeY.toFixed(1)}px, 0)`,
      }}
    >
      {/* ==================== B01: 3D CODE-DRAWN PHONE DIVE ==================== */}
      {activeBeat.id === "b01" && (
        <PhoneHeroUI progress={beatProg} isLoopReturn={false} localF={localF} fps={fps} />
      )}

      {/* ==================== B02: REAL 3D GERSTNER OCEAN + CAUSTICS ==================== */}
      {activeBeat.id === "b02" && (
        <AbsoluteFill>
          <ThreeCanvas
            width={width}
            height={height}
            camera={{ position: [0, 1.4, 5.2], fov: 44 }}
            shadows={fx.softShadows}
            gl={{ antialias: true }}
            onCreated={(st) => configureBibleRenderer(st, fx, 1.16)}
          >
            <OceanWavesScene localF={localF} durF={durF} fps={fps} fx={fx} />
          </ThreeCanvas>
          <div style={{ position: "absolute", top: 96, left: 68, right: 68 }}>
            <div style={{ display: "inline-block", padding: "8px 16px", background: "rgba(4,16,28,0.85)", border: "2px solid #38BDF8", borderRadius: 6, fontSize: 22, fontWeight: 800, color: "#38BDF8", fontFamily: FONT_MONO }}>
              MYTH BUST · LIVE 3D OCEAN
            </div>
            <div style={{ fontSize: 120, fontWeight: 900, color: "#FFFFFF", lineHeight: 0.96, marginTop: 12, fontVariantNumeric: "tabular-nums" }}>
              {Math.round(99 * evalCubicBezier(Math.min(1, localF / 24), AE_EASE_PRESETS.expoOut))}%
            </div>
            <div style={{ fontSize: 34, fontWeight: 800, color: "#FACC15", fontFamily: FONT_MONO }}>
              INTERNET UNDER THE SEA
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* ==================== B03: REAL 3D GLOBE (NASA BLUE MARBLE 2K) + 35x LAPS ==================== */}
      {activeBeat.id === "b03" && (
        <AbsoluteFill>
          <ThreeCanvas
            width={width}
            height={height}
            camera={{ position: [0, 0.25, 5.8], fov: 40 }}
            shadows={fx.softShadows}
            gl={{ antialias: true }}
            onCreated={(st) => configureBibleRenderer(st, fx, 1.14)}
          >
            <Globe3DScene localF={localF} durF={durF} fps={fps} fx={fx} />
          </ThreeCanvas>
          <div style={{ position: "absolute", top: 96, left: 68, right: 68 }}>
            <div style={{ display: "inline-block", padding: "8px 16px", background: "rgba(4,16,28,0.85)", border: "2px solid #38BDF8", borderRadius: 6, fontSize: 22, fontWeight: 800, color: "#38BDF8", fontFamily: FONT_MONO }}>
              GLOBAL SCALE · NASA 2K
            </div>
            <div style={{ fontSize: 102, fontWeight: 900, color: "#FFFFFF", lineHeight: 1.0, marginTop: 12, fontVariantNumeric: "tabular-nums" }}>
              {Math.round(35 * evalCubicBezier(Math.min(1, localF / 42), AE_EASE_PRESETS.expoOut))}× EARTH
            </div>
            <div style={{ fontSize: 32, fontWeight: 800, color: "#FACC15", fontFamily: FONT_MONO }}>
              550+ CABLES · 14 LAKH KM
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* ==================== B04: REAL DA2S 2.5D DISPLACED 3D CABLE CUTAWAY ==================== */}
      {activeBeat.id === "b04" && (
        <AbsoluteFill>
          <ThreeCanvas
            width={width}
            height={height}
            camera={{ position: [0, 0, 5.8], fov: 42 }}
            shadows={fx.softShadows}
            gl={{ antialias: true }}
            onCreated={(st) => configureBibleRenderer(st, fx, 1.12)}
          >
            <Da2sReliefScene
              colorPath="subsea-v4/plate_cable_cutaway.jpg"
              depthPath="subsea-v4/plate_cable_cutaway_depth.png"
              localF={localF}
              durF={durF}
              fps={fps}
              fx={fx}
              fogColor="#04101A"
              fogDensity={0.07}
              dispScale={1.15}
              yawRange={[-0.22, 0.20]}
              pitchRange={[-0.08, 0.06]}
            />
          </ThreeCanvas>
          {/* Animated @remotion/paths leader-line callouts (nudged cleanly off the fiber tip!) */}
          <svg viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
            {[
              { label: "PE JACKET", tx: 295, ty: 785, lx: 84, ly: 610, delay: 14 },
              { label: "STEEL ARMOR", tx: 490, ty: 880, lx: 675, ly: 605, delay: 30 },
              { label: "COPPER TUBE", tx: 650, ty: 970, lx: 690, ly: 800, delay: 46 },
              { label: "GLASS FIBERS", tx: 810, ty: 1120, lx: 430, ly: 1290, delay: 62 },
            ].map((c) => {
              const cp = evalCubicBezier(Math.max(0, Math.min(1, (localF - c.delay) / 22)), AE_EASE_PRESETS.expoOut);
              if (cp <= 0.02) return null;
              const d = `M ${c.tx} ${c.ty} L ${c.lx} ${c.ly}`;
              const ev = evolvePath(cp, d);
              return (
                <g key={c.label} opacity={cp}>
                  <circle cx={c.tx} cy={c.ty} r={9} fill="#FACC15" stroke="#04101A" strokeWidth={3} />
                  <path d={d} fill="none" stroke="#FACC15" strokeWidth={4} strokeDasharray={ev.strokeDasharray} strokeDashoffset={ev.strokeDashoffset} />
                  <rect x={c.lx - 12} y={c.ly - 30} width={c.label.length * 16 + 26} height={42} rx={6} fill="rgba(4,12,20,0.9)" stroke="#FACC15" strokeWidth={2} />
                  <text x={c.lx + 2} y={c.ly - 1} fill="#FFFFFF" fontSize={22} fontWeight={800} fontFamily={FONT_MONO}>{c.label}</text>
                </g>
              );
            })}
          </svg>
          <div style={{ position: "absolute", top: 96, left: 68, right: 68 }}>
            <div style={{ fontSize: 112, fontWeight: 900, color: "#FFFFFF", lineHeight: 0.96, fontVariantNumeric: "tabular-nums" }}>17mm</div>
            <div style={{ fontSize: 32, fontWeight: 800, color: "#FACC15", fontFamily: FONT_MONO }}>BAAG KE PIPE JITNI PATLI</div>
          </div>
        </AbsoluteFill>
      )}

      {/* ==================== B05: SILICA OPTICAL TUNNEL + B01 3-ICON CALLBACK ==================== */}
      {activeBeat.id === "b05" && (
        <AbsoluteFill>
          <ThreeCanvas
            width={width}
            height={height}
            camera={{ position: [0, 0, 4.2], fov: 62 }}
            gl={{ antialias: true }}
            onCreated={(st) => configureBibleRenderer(st, fx, 1.22)}
          >
            <FiberTunnelScene localF={localF} durF={durF} fps={fps} fx={fx} />
          </ThreeCanvas>
          {/* Exact 3 icons from B01 (Reel, Chat, UPI ₹) streaking down the glowing tunnel */}
          {[
            { label: "REEL", glyph: "▶", color: "#38BDF8", offset: 0.0, x: -210 },
            { label: "CHAT", glyph: "💬", color: "#FACC15", offset: 0.32, x: 0 },
            { label: "UPI ₹", glyph: "✓", color: "#22C55E", offset: 0.64, x: 210 },
          ].map((it) => {
            const k = (beatProg * 1.45 - it.offset + 1) % 1;
            const sc = 0.4 + k * 0.9;
            const op = Math.sin(k * Math.PI);
            return (
              <div
                key={it.label}
                style={{
                  position: "absolute",
                  left: width / 2 + it.x * (0.4 + k * 0.7) - 74,
                  top: height * 0.48 - 74,
                  width: 148,
                  height: 148,
                  borderRadius: 34,
                  backgroundColor: "rgba(4,16,28,0.88)",
                  border: `3.5px solid ${it.color}`,
                  boxShadow: `0 0 36px ${it.color}88`,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: op,
                  transform: `scale(${sc.toFixed(3)})`,
                }}
              >
                <div style={{ fontSize: 52, color: it.color, fontWeight: 900 }}>{it.glyph}</div>
                <div style={{ fontSize: 22, color: "#FFFFFF", fontWeight: 900, fontFamily: FONT_MONO }}>{it.label}</div>
              </div>
            );
          })}
          <div style={{ position: "absolute", top: 96, left: 68, right: 68 }}>
            <div style={{ fontSize: 92, fontWeight: 900, color: "#FFFFFF", lineHeight: 0.98 }}>LIGHT SPEED</div>
            <div style={{ fontSize: 32, fontWeight: 800, color: "#38BDF8", fontFamily: FONT_MONO }}>REEL · MESSAGE · UPI ₹</div>
          </div>
        </AbsoluteFill>
      )}

      {/* ==================== B06: 0m -> 3,800m TITANIC -> 8,000m JAPAN TRENCH SHAFT ==================== */}
      {activeBeat.id === "b06" && (
        <AbsoluteFill
          style={{
            background: `linear-gradient(180deg, ${
              depthMeters < 2000 ? "#0D5D78" : depthMeters < 4500 ? "#062A3E" : "#02060C"
            } 0%, #010408 100%)`,
          }}
        >
          {/* Vertical sonar depth ruler */}
          <div style={{ position: "absolute", left: 118, top: 180, bottom: 420, width: 6, backgroundColor: "rgba(148,163,184,0.32)" }} />
          {[
            { m: 0, label: "SURFACE 0m", color: "#7DD3FC" },
            { m: 3800, label: "TITANIC ~3,800m", color: "#FACC15" },
            { m: 8000, label: "JAPAN TRENCH ~8,000m", color: "#F97316" },
          ].map((mk) => {
            const my = interpolate(mk.m, [0, 8000], [180, 1460]);
            const lit = depthMeters >= mk.m - 300;
            return (
              <div key={mk.m} style={{ position: "absolute", left: 146, top: my - 22, opacity: lit ? 1 : 0.35, display: "flex", alignItems: "center", gap: 16 }}>
                <div style={{ width: 28, height: 4, backgroundColor: mk.color }} />
                <div style={{ fontSize: 30, fontWeight: 900, color: mk.color, fontFamily: FONT_MONO }}>{mk.label}</div>
              </div>
            );
          })}
          {/* Crisp Titanic Wreck Silhouette at 3,800m */}
          <svg viewBox="0 0 420 120" style={{ position: "absolute", right: 72, top: interpolate(3800, [0, 8000], [180, 1460]) - 50, width: 340, opacity: depthMeters > 2200 ? 0.72 : 0.15 }}>
            <path d="M 20 85 L 365 85 L 400 50 L 340 50 L 320 62 L 60 62 L 20 85 Z" fill="#1E293B" stroke="#FACC15" strokeWidth="2.5" />
            <rect x="130" y="34" width="22" height="28" fill="#1E293B" stroke="#FACC15" strokeWidth="2" />
            <rect x="182" y="30" width="22" height="32" fill="#1E293B" stroke="#FACC15" strokeWidth="2" />
            <rect x="234" y="34" width="22" height="28" fill="#1E293B" stroke="#FACC15" strokeWidth="2" />
          </svg>
          {/* Live descending cable probe marker */}
          <div style={{ position: "absolute", left: 96, top: depthY - 22, width: 50, height: 44, borderRadius: 22, backgroundColor: "#38BDF8", boxShadow: "0 0 36px #38BDF8", display: "flex", alignItems: "center", justifyContent: "center", color: "#04101A", fontSize: 22, fontWeight: 900 }}>
            ▼
          </div>
          <div style={{ position: "absolute", top: 96, right: 68, textAlign: "right" }}>
            <div style={{ fontSize: 108, fontWeight: 900, color: "#FFFFFF", fontVariantNumeric: "tabular-nums", lineHeight: 0.95 }}>
              {depthMeters.toLocaleString()}m
            </div>
            <div style={{ fontSize: 30, fontWeight: 800, color: "#F97316", fontFamily: FONT_MONO }}>
              {depthMeters > 3800 ? "DEEPER THAN TITANIC" : "DESCENDING..."}
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* ==================== B07: REAL DA2S 3D SHARK + GSAP WIGGLE STAMP ==================== */}
      {activeBeat.id === "b07" && (
        <AbsoluteFill>
          <ThreeCanvas
            width={width}
            height={height}
            camera={{ position: [0, 0, 5.7], fov: 42 }}
            shadows={fx.softShadows}
            gl={{ antialias: true }}
            onCreated={(st) => configureBibleRenderer(st, fx, 1.1)}
          >
            <Da2sReliefScene
              colorPath="subsea-v4/plate_shark_cable.jpg"
              depthPath="subsea-v4/plate_shark_cable_depth.png"
              localF={localF}
              durF={durF}
              fps={fps}
              fx={fx}
              fogColor="#03111B"
              fogDensity={0.09}
              dispScale={0.95}
              yawRange={[-0.18, 0.16]}
              pitchRange={[-0.04, 0.04]}
            />
          </ThreeCanvas>
          <div style={{ position: "absolute", top: 108, left: 68, right: 68 }}>
            <GsapWiggleStamp label="SHARK?" accentHex="#C8321A" />
            <div style={{ marginTop: 18, fontSize: 34, fontWeight: 800, color: "#FACC15", fontFamily: FONT_MONO }}>
              SABSE BADA DUSHMAN NAHI...
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* ==================== B08: REAL DA2S 3D ANCHOR + PHYSICS DROP + ICPC BAR CHART ==================== */}
      {activeBeat.id === "b08" && (
        <AbsoluteFill>
          <ThreeCanvas
            width={width}
            height={height}
            camera={{ position: [0, 0, 5.6], fov: 42 }}
            shadows={fx.softShadows}
            gl={{ antialias: true }}
            onCreated={(st) => configureBibleRenderer(st, fx, 1.14)}
          >
            <Da2sReliefScene
              colorPath="subsea-v4/plate_anchor_threat.jpg"
              depthPath="subsea-v4/plate_anchor_threat_depth.png"
              localF={localF}
              durF={durF}
              fps={fps}
              fx={fx}
              fogColor="#041822"
              fogDensity={0.08}
              dispScale={1.15}
              yawRange={[-0.14, 0.14]}
              pitchRange={[-0.05, 0.05]}
              impactYOffset={anchorDrop ? anchorDrop.y * 0.45 : 0}
              burstStrength={anchorDrop ? anchorDrop.impactStrength : 0}
            />
          </ThreeCanvas>
          <div style={{ position: "absolute", top: 88, left: 68, right: 68 }}>
            <div style={{ fontSize: 104, fontWeight: 900, color: "#FFFFFF", lineHeight: 0.96, fontVariantNumeric: "tabular-nums" }}>
              {Math.round(70 * evalCubicBezier(Math.min(1, localF / 24), AE_EASE_PRESETS.expoOut))}%+ FAULTS
            </div>
            {/* Sleek compact comparison bar cleanly ABOVE anchor chain */}
            <div style={{ marginTop: 22, backgroundColor: "rgba(4,10,18,0.86)", border: "2px solid #F97316", borderRadius: 12, padding: "16px 22px" }}>
              {[
                { lbl: "ANCHORS & TRAWLERS", pct: 70, color: "#F97316", txt: "70%+" },
                { lbl: "SHARKS", pct: 3, color: "#64748B", txt: "<1%" },
              ].map((b) => {
                const w = b.pct * evalCubicBezier(Math.max(0, Math.min(1, (localF - 12) / 28)), AE_EASE_PRESETS.expoOut);
                return (
                  <div key={b.lbl} style={{ marginBottom: b.lbl === "SHARKS" ? 0 : 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 20, fontWeight: 800, color: "#F8FAFC", marginBottom: 6, fontFamily: FONT_MONO }}>
                      <span>{b.lbl}</span>
                      <span style={{ color: b.color }}>{b.txt}</span>
                    </div>
                    <div style={{ width: "100%", height: 14, borderRadius: 7, backgroundColor: "rgba(148,163,184,0.22)", overflow: "hidden" }}>
                      <div style={{ width: `${Math.max(2, w)}%`, height: "100%", backgroundColor: b.color, borderRadius: 7 }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* ==================== B09: OFFLINE BLACKOUT + SEAMLESS LOOP BACK TO B01 PHONE ==================== */}
      {activeBeat.id === "b09" && (
        <AbsoluteFill>
          <PhoneHeroUI progress={0} isLoopReturn={true} localF={localF} fps={fps} />
          {offlineFlicker > 0.05 && (
            <AbsoluteFill style={{ backgroundColor: "#000000", opacity: offlineFlicker, justifyContent: "center", alignItems: "center" }}>
              <div style={{ fontSize: 78, fontWeight: 900, color: "#C8321A", fontFamily: FONT_MONO, letterSpacing: 4 }}>
                OFFLINE
              </div>
            </AbsoluteFill>
          )}
        </AbsoluteFill>
      )}

      {/* Ambient seeded marine snow (keeps every frame alive) */}
      <svg viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
        {particles.map((pt) => (
          <circle
            key={pt.id}
            cx={(pt.x + pt.vx * t + width * 2) % width}
            cy={(pt.y + pt.vy * t) % height}
            r={pt.r}
            fill="#CBEBFF"
            opacity={pt.a}
          />
        ))}
      </svg>

      {/* Locked Word-by-Word Captions + Signature Code Bible #2E7CF6 Selection Box (bottom >= 280px safe!) */}
      <div
        style={{
          position: "absolute",
          left: 68,
          right: 68,
          bottom: 342,
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
          gap: "12px 14px",
          pointerEvents: "none",
        }}
      >
        {segWords.map((w, wi) => {
          const clean = w.word.replace(/[.,—–!?₹]/g, "").toLowerCase();
          const isCur = t >= w.start && t <= w.end;
          const isPast = t > w.end;
          const isFut = t < w.start;
          const isKw = KEYWORDS.has(clean);
          const ageF = Math.max(0, (t - w.start) * fps);
          const op = isFut ? 0 : isPast && !isKw ? 0.72 : Math.min(1, ageF / 3.5);
          const pop = isKw && !isFut ? 0.92 + 0.08 * evalCubicBezier(Math.max(0, Math.min(1, (ageF - 2) / 5)), AE_EASE_PRESETS.expoOut) : 1;

          return (
            <span
              key={`${wi}_${w.word}`}
              style={{
                position: "relative",
                display: "inline-block",
                fontSize: 46,
                fontWeight: isCur || isKw ? 900 : 700,
                color: isCur ? "#FFFFFF" : isPast ? "#CBD5E1" : "#FFFFFF",
                opacity: op,
                padding: isKw ? "4px 12px" : "2px 2px",
                backgroundColor: isKw && !isFut ? "rgba(6,18,32,0.9)" : "transparent",
                border: isKw && !isFut ? "2.5px solid #2E7CF6" : "2.5px solid transparent",
                borderRadius: 4,
                transform: `scale(${pop.toFixed(4)})`,
                textShadow: "0 4px 14px rgba(0,0,0,0.95)",
              }}
            >
              {isKw && !isFut && (
                <>
                  <span style={{ position: "absolute", left: -4, top: -4, width: 7, height: 7, borderRadius: "50%", backgroundColor: "#2E7CF6" }} />
                  <span style={{ position: "absolute", right: -4, top: -4, width: 7, height: 7, borderRadius: "50%", backgroundColor: "#2E7CF6" }} />
                  <span style={{ position: "absolute", left: -4, bottom: -4, width: 7, height: 7, borderRadius: "50%", backgroundColor: "#2E7CF6" }} />
                  <span style={{ position: "absolute", right: -4, bottom: -4, width: 7, height: 7, borderRadius: "50%", backgroundColor: "#2E7CF6" }} />
                </>
              )}
              {w.word}
            </span>
          );
        })}
      </div>

      {/* Subtle Bottom Progress Line */}
      <div style={{ position: "absolute", left: 68, right: 68, bottom: 280, height: 4, backgroundColor: "rgba(255,255,255,0.18)", borderRadius: 2 }}>
        <div style={{ width: `${Math.min(100, (t / Math.max(1, TS.durationSec)) * 100)}%`, height: "100%", backgroundColor: "#38BDF8", borderRadius: 2 }} />
      </div>

      {/* Optional Engine Telemetry HUD */}
      {showEngineHud && (
        <div style={{ position: "absolute", left: 24, top: 24, padding: "6px 12px", backgroundColor: "rgba(0,0,0,0.75)", border: "1px solid #38BDF8", borderRadius: 4, fontSize: 16, fontFamily: FONT_MONO, color: "#38BDF8" }}>
          {activeBeat.id.toUpperCase()} · {activeBeat.engine} · SEAM:{activeBeat.seam}
        </div>
      )}

      {/* Code Bible §4: Locked Filmic Vignette + Unified Color Grade */}
      {fx.filmGrade && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            background: "radial-gradient(ellipse at 50% 48%, rgba(0,0,0,0) 56%, rgba(2,6,12,0.52) 100%)",
          }}
        />
      )}

      {/* Velocity-Matched Seam Flash Pulse */}
      {seamAlpha > 0.01 && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            opacity: seamAlpha,
            background: activeBeat.seam === "chromatic-split"
              ? "linear-gradient(90deg, rgba(249,115,22,0.55) 0%, rgba(0,0,0,0) 40%, rgba(56,189,248,0.55) 100%)"
              : "radial-gradient(circle, rgba(56,189,248,0.45) 0%, rgba(0,0,0,0) 70%)",
          }}
        />
      )}
    </AbsoluteFill>
  );
};
