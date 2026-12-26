import React, { useEffect, useMemo, useState } from "react";
import {
  AbsoluteFill,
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
import {
  DEFAULT_STUDIO_HDRI,
  PhysicalWorld3D,
  RoundedBevelBox,
  WaveRibbon3D,
} from "../../core/PhysicalWorld3D";
import { createOpticalGlassMaterial } from "../../core/img2threejsMaterials";
import { resolveActiveRealismProfile } from "../../core/proceduralPbrKit";
import { apartExplodeK, lockImpactShake } from "../../core/motionCurves.v9";
import { HinglishText } from "../../core/HinglishTypography";

const OpticalApertureLens: React.FC<{ position: [number, number, number] }> = ({ position }) => {
  const glassMat = useMemo(() => {
    const prof = resolveActiveRealismProfile();
    return createOpticalGlassMaterial(
      { color: "#DCEFFF", ior: 1.52, thickness: 0.75, roughness: 0.03, opacity: 0.22, rimIntensity: 0.9 },
      prof.backend,
    );
  }, []);
  useEffect(() => () => glassMat.dispose(), [glassMat]);
  return (
    <mesh position={position} rotation={[Math.PI / 2, 0, 0]} material={glassMat} castShadow>
      <cylinderGeometry args={[0.58, 0.58, 0.14, 64]} />
    </mesh>
  );
};

export interface Showcase30sV10Props {
  hdriPath?: string;
  accentHex?: string;
  dangerHex?: string;
  goldHex?: string;
}

function useSoftCircleSprite(): THREE.CanvasTexture | null {
  const tex = useMemo(() => {
    if (typeof document === "undefined") return null;
    const size = 64;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, "rgba(255,255,255,1.0)");
    grad.addColorStop(0.38, "rgba(224,242,254,0.65)");
    grad.addColorStop(1, "rgba(224,242,254,0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c);
    t.needsUpdate = true;
    return t;
  }, []);
  useEffect(() => () => tex?.dispose(), [tex]);
  return tex;
}

function useConcretePbr() {
  const [maps, setMaps] = useState<{
    diff: THREE.Texture | null;
    rough: THREE.Texture | null;
    nor: THREE.Texture | null;
  }>({ diff: null, rough: null, nor: null });

  useEffect(() => {
    let cancelled = false;
    const loaded: THREE.Texture[] = [];
    const handle = delayRender("Showcase30s concrete PBR");
    const loader = new THREE.TextureLoader();

    const loadOne = (suffix: string, isColor: boolean) =>
      new Promise<THREE.Texture | null>((resolve) => {
        loader.load(
          staticFile(`assets/textures/concrete_floor_worn_001/concrete_floor_worn_001_${suffix}_1k.jpg`),
          (t) => {
            t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            t.wrapS = THREE.RepeatWrapping;
            t.wrapT = THREE.RepeatWrapping;
            t.repeat.set(6, 6);
            t.anisotropy = 4;
            loaded.push(t);
            resolve(t);
          },
          undefined,
          () => resolve(null),
        );
      });

    Promise.all([loadOne("diff", true), loadOne("rough", false), loadOne("nor_gl", false)]).then(
      ([diff, rough, nor]) => {
        if (cancelled) {
          for (const t of loaded) t.dispose();
        } else {
          setMaps({ diff, rough, nor });
        }
        continueRender(handle);
      },
    );
    return () => {
      cancelled = true;
      for (const t of loaded) t.dispose();
    };
  }, []);

  return maps;
}

const BokehDustField: React.FC<{ tSec: number }> = ({ tSec }) => {
  const sprite = useSoftCircleSprite();
  const geo = useMemo(() => {
    const count = 110;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      pos[i * 3 + 0] = (random(`s30-dx-${i}`) - 0.5) * 10.5;
      pos[i * 3 + 1] = 0.2 + random(`s30-dy-${i}`) * 5.2;
      pos[i * 3 + 2] = -4.5 + random(`s30-dz-${i}`) * 8.5;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  useEffect(() => () => geo.dispose(), [geo]);

  return (
    <points geometry={geo} position={[Math.sin(tSec * 0.18) * 0.18, Math.cos(tSec * 0.14) * 0.1, 0]}>
      <pointsMaterial
        map={sprite || undefined}
        color="#BAE6FD"
        size={0.14}
        transparent
        opacity={0.48}
        depthWrite={false}
        sizeAttenuation
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
};

const OrbitalConstellation: React.FC<{ tSec: number; showK: number; accentHex: string; goldHex: string }> = ({
  tSec,
  showK,
  accentHex,
  goldHex,
}) => {
  const nodes = useMemo(() => {
    const arr: Array<{ angle: number; radius: number; yOff: number; sz: number; gold: boolean }> = [];
    for (let i = 0; i < 24; i += 1) {
      arr.push({
        angle: (i / 24) * Math.PI * 2,
        radius: 2.35 + (i % 2) * 0.22,
        yOff: Math.sin(i * 1.1) * 0.18,
        sz: i % 4 === 0 ? 0.085 : 0.052,
        gold: i % 6 === 0,
      });
    }
    return arr;
  }, []);

  if (showK <= 0.01) return null;
  return (
    <group position={[0, 1.32, 0]} rotation={[0.24, tSec * 0.42, -0.08]} scale={0.65 + 0.35 * showK}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[2.38, 0.016, 10, 96]} />
        <meshBasicMaterial color={accentHex} transparent opacity={0.55 * showK} />
      </mesh>
      <mesh rotation={[Math.PI / 2 - 0.18, 0.22, 0]}>
        <torusGeometry args={[2.75, 0.01, 8, 96]} />
        <meshBasicMaterial color={goldHex} transparent opacity={0.35 * showK} />
      </mesh>
      {nodes.map((n, idx) => {
        const a = n.angle + tSec * 0.2;
        return (
          <mesh key={idx} position={[Math.cos(a) * n.radius, n.yOff, Math.sin(a) * n.radius]}>
            <sphereGeometry args={[n.sz, 12, 10]} />
            <meshBasicMaterial color={n.gold ? goldHex : accentHex} transparent opacity={0.85 * showK} />
          </mesh>
        );
      })}
    </group>
  );
};

const ShowcaseWorldInner: React.FC<{
  accentHex: string;
  dangerHex: string;
  goldHex: string;
}> = ({ accentHex, dangerHex, goldHex }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const tSec = frame / Math.max(1, fps);
  const pbr = useConcretePbr();

  // ---- Beat 1: Anticipation + expo-out entry (0.0 -> 4.5s) ----
  const enterSp = spring({ frame, fps, config: { damping: 14, stiffness: 120, mass: 0.9 } });
  const dip = interpolate(tSec, [0.0, 0.22, 0.55], [0.93, 0.87, 1.0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const idleBreathe = 1 + Math.sin(tSec * 2.0) * 0.014;

  // ---- Beat 2: Cutaway peel (4.5 -> 9.5s), stays open through Beats 3 & 4, snaps shut at t=22.0s ----
  const clipPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(-1, 0, 0), 2.5), []);
  useEffect(() => {
    const openK = interpolate(tSec, [4.45, 7.6], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.16, 1, 0.3, 1),
    });
    const closeK = interpolate(tSec, [21.35, 21.95], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.in(Easing.cubic),
    });
    const cutAmt = Math.max(0, openK - closeK);
    clipPlane.constant = interpolate(cutAmt, [0, 1], [1.6, -0.05], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  }, [clipPlane, tSec]);

  // ---- Beat 3 -> 5: Exploded stack (9.5 -> 22.0s lock slam!) ----
  const lockAt = 22.0;
  const explodeK = apartExplodeK(tSec, 9.5, lockAt, 0.06);
  const wobble =
    Math.sin((tSec - 9.5) * 8.0) * Math.exp(-Math.max(0, tSec - 9.5) * 2.6) * (tSec >= 9.5 && tSec < lockAt ? 0.05 : 0);
  const lockShake = lockImpactShake(tSec, lockAt);

  // Squash-and-stretch on impact lock (volume-preserving sx*sy ≈ 1)
  const impactSquash = interpolate(tSec, [lockAt - 0.04, lockAt + 0.04, lockAt + 0.22, lockAt + 0.45], [0, 0.09, -0.03, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const sX = (0.86 + 0.14 * enterSp) * dip * idleBreathe * (1 + impactSquash);
  const sY = (0.86 + 0.14 * enterSp) * dip * idleBreathe * (1 / (1 + impactSquash));

  // ---- Beat 4: Optical Blueprint Shift + EM Wave Ribbons (15.0 -> 20.5s) ----
  const waveK = interpolate(tSec, [14.9, 15.6, 20.1, 20.8], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const whipTilt = interpolate(tSec, [14.95, 15.18, 15.55], [0, 0.21, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  // ---- Beat 5: Shockwave expansion ring at lockAt (22.0s) ----
  const shockT = tSec >= lockAt ? Math.min(1, (tSec - lockAt) / 1.15) : -1;
  const shockScale = shockT >= 0 ? 0.55 + shockT * 3.1 : 0.01;
  const shockOp = shockT >= 0 ? Math.max(0, (1 - shockT) * 0.72) : 0;

  // ---- Beat 6: Orbital Finale Constellation (24.8 -> 30.0s) ----
  const orbitK = interpolate(tSec, [24.6, 26.2], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  // ---- Continuous 30s Non-Linear Camera Rig (world Z/Y shift keeps shadows crisp) ----
  const worldYaw = interpolate(
    tSec,
    [0, 4.5, 9.5, 15.0, 20.5, 22.0, 25.0, 30.0],
    [-0.56, -0.14, 0.54, -0.52, -0.26, 0.06, -0.18, 0.14],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) },
  );
  const worldPitch = interpolate(
    tSec,
    [0, 4.5, 9.5, 15.0, 22.0, 30.0],
    [0.14, 0.06, 0.12, 0.04, 0.11, 0.16],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.quad) },
  );
  const dollyZ = interpolate(
    tSec,
    [0, 4.5, 9.5, 15.0, 20.5, 21.9, 22.15, 24.8, 30.0],
    [-1.4, -0.3, -0.85, -0.55, 0.35, 0.65, 1.35, 0.55, -0.95],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.16, 1, 0.3, 1) },
  );

  // Housing albedo shifts from brushed titanium -> sapphire blueprint during Beat 4
  const housingCol = useMemo(() => {
    const ti = new THREE.Color("#5A6577");
    const bp = new THREE.Color("#1E4B8A");
    return ti.lerp(bp, waveK);
  }, [waveK]);

  const corePulse =
    0.55 +
    interpolate(tSec, [4.5, 7.5, 15.0, 17.5, 20.5, 21.9, 22.05, 23.2, 30.0], [0, 0.6, 0.85, 1.15, 0.35, 0.4, 1.65, 0.65, 0.55], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });

  return (
    <group position={[lockShake * 0.05, lockShake * 0.032 - 0.18, dollyZ]} rotation={[0, 0, whipTilt]}>
      {/* Seamless dark studio horizon fog (eliminates hard floor-to-sky cut line!) */}
      <fog attach="fog" args={["#0A0F1A", 7.2, 20.5]} />
      <hemisphereLight args={["#C4B5FD", "#1E1B4B", 0.58]} />
      <directionalLight position={[-6.5, 5.5, 4.5]} intensity={1.15} color="#DBEAFE" />
      <pointLight position={[0, 1.25, 0.7]} color={waveK > 0.35 ? accentHex : dangerHex} intensity={corePulse * 3.0} distance={6.5} decay={2} />

      {/* Dark matte worn-concrete PBR floor blending seamlessly into fog */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[48, 48]} />
        <meshStandardMaterial
          map={pbr.diff || undefined}
          roughnessMap={pbr.rough || undefined}
          normalMap={pbr.nor || undefined}
          color="#242C3B"
          roughness={0.78}
          metalness={0.14}
        />
      </mesh>

      {/* Beveled dark titanium studio plinth */}
      <RoundedBevelBox args={[3.15, 0.24, 3.15]} radius={0.04} position={[0, 0.1, 0]}>
        <meshStandardMaterial color="#252C3A" roughness={0.3} metalness={0.74} />
      </RoundedBevelBox>
      <mesh position={[0, 0.23, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.18, 1.24, 72]} />
        <meshBasicMaterial color={waveK > 0.35 ? goldHex : accentHex} transparent opacity={0.85} />
      </mesh>

      {/* Shockwave lock impact ring expanding across pedestal */}
      {shockOp > 0.01 && (
        <mesh position={[0, 0.25, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[shockScale, shockScale, 1]}>
          <ringGeometry args={[0.75, 0.9, 64]} />
          <meshBasicMaterial color={accentHex} transparent opacity={shockOp} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      )}

      {/* Soft circular bokeh floating dust particles */}
      <BokehDustField tSec={tSec} />

      {/* Hero Mechanical / Optical Semiconductor Assembly (scaled cleanly below top 250px header!) */}
      <group
        position={[0, 1.32 + Math.sin(tSec * 2.0) * 0.038, 0]}
        rotation={[worldPitch + wobble * 0.35, worldYaw + wobble, lockShake * 0.02]}
        scale={[sX * 0.88, sY * 0.88, sX * 0.88]}
      >
        {/* Outer brushed titanium housing with clipping cutaway */}
        <RoundedBevelBox args={[1.64, 1.64, 0.68]} radius={0.1} smoothness={4}>
          <meshStandardMaterial
            color={housingCol}
            roughness={0.28}
            metalness={0.78}
            emissive={waveK > 0.2 ? "#1D4ED8" : "#111827"}
            emissiveIntensity={0.08 + waveK * 0.35}
            side={THREE.DoubleSide}
            clippingPlanes={[clipPlane]}
            clipShadows
          />
        </RoundedBevelBox>

        {/* Internal glowing core */}
        <mesh position={[0, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.35, 0.35, 0.62, 48]} />
          <meshStandardMaterial
            color={dangerHex}
            metalness={0.72}
            roughness={0.2}
            emissive={dangerHex}
            emissiveIntensity={corePulse}
          />
        </mesh>

        {/* Exposed golden silicon wafer die behind lens (visible during cutaway / explode!) */}
        <mesh position={[0, 0, 0.28 + 0.32 * explodeK]}>
          <boxGeometry args={[0.68, 0.68, 0.04]} />
          <meshStandardMaterial color={goldHex} metalness={0.94} roughness={0.16} emissive="#92400E" emissiveIntensity={0.22 + waveK * 0.6} />
        </mesh>
        <mesh position={[0, 0, 0.305 + 0.32 * explodeK]}>
          <planeGeometry args={[0.56, 0.56]} />
          <meshBasicMaterial color="#0F172A" wireframe transparent opacity={0.5 + waveK * 0.35} />
        </mesh>

        {/* Dual counter-rotating copper & brass baffle rings */}
        <mesh position={[0, 0, 0.14 * explodeK]} rotation={[0, 0, tSec * 1.4]}>
          <torusGeometry args={[0.49, 0.052, 16, 48]} />
          <meshStandardMaterial color="#D97736" metalness={0.96} roughness={0.18} />
        </mesh>
        <mesh position={[0, 0, -0.22 * explodeK]} rotation={[0, 0, -tSec * 1.15]}>
          <torusGeometry args={[0.45, 0.042, 14, 48]} />
          <meshStandardMaterial color={goldHex} metalness={0.95} roughness={0.2} />
        </mesh>

        {/* Backend-aware optical glass aperture lens (ior 1.52: Fresnel+Beer-Lambert on SwANGLE, real transmission on GPU) */}
        <OpticalApertureLens position={[0, 0, 0.42 + 0.72 * explodeK]} />

        {/* Precision anodized cyan outer rim */}
        <mesh position={[0, 0, 0.51 + 0.96 * explodeK]} rotation={[0, 0, tSec * 0.4]}>
          <torusGeometry args={[0.6, 0.048, 18, 64]} />
          <meshStandardMaterial color={accentHex} metalness={0.94} roughness={0.16} />
        </mesh>

        {/* Rear counterweight backplate */}
        <RoundedBevelBox args={[1.38, 1.38, 0.16]} radius={0.045} position={[0, 0, -0.45 - 0.58 * explodeK]}>
          <meshStandardMaterial color="#475569" metalness={0.86} roughness={0.26} />
        </RoundedBevelBox>

        {/* EM Laser Wave Ribbons (`depthWrite: true` so optics never blur out) */}
        {waveK > 0.05 && (
          <group>
            <WaveRibbon3D from={[0, 0.16, 1.55]} to={[0, 0.16, 0.28]} amplitude={0.09} frequency={3.5} phase={tSec * 7.5} radius={0.024} color={accentHex} opacity={0.9 * waveK} />
            <WaveRibbon3D from={[0, 0, 1.65]} to={[0, 0, 0.28]} amplitude={0.12} frequency={4.2} phase={tSec * 8.5 + 1.2} radius={0.028} color={goldHex} opacity={0.92 * waveK} />
            <WaveRibbon3D from={[0, -0.16, 1.55]} to={[0, -0.16, 0.28]} amplitude={0.09} frequency={3.5} phase={tSec * 7.5 + 2.4} radius={0.024} color="#F43F5E" opacity={0.88 * waveK} />
          </group>
        )}
      </group>

      {/* Finale Orbital Data Constellation Ring */}
      <OrbitalConstellation tSec={tSec} showK={orbitK} accentHex={accentHex} goldHex={goldHex} />
    </group>
  );
};

/**
 * 30-second V10 Omni Real-3D Showcase (`1080×1920`, `900f @ 30fps`).
 * Fixes all 5 flaws found in the 10s proof render:
 *   1. Seamless dark floor fog (no harsh horizon line)
 *   2. Dark-pill bottom telemetry bar (crisp WCAG readability)
 *   3. Brushed titanium albedo + stronger rim (zero crushed near-black housing)
 *   4. Compact hero framing below safe-zone header (`top: 264px`, zero overlap)
 *   5. Soft radial circular bokeh dust sprites (zero square point pixels)
 */
export const Showcase30sV10: React.FC<Showcase30sV10Props> = ({
  hdriPath = DEFAULT_STUDIO_HDRI,
  accentHex = "#38BDF8",
  dangerHex = "#E11D48",
  goldHex = "#F59E0B",
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const tSec = frame / Math.max(1, fps);
  const p = Math.min(1, Math.max(0, frame / Math.max(1, durationInFrames - 1)));

  const beats = [
    { start: 0, end: 4.5, tag: "01 · COLD HOOK", title: "0.2 mm MIRROR", sub: "GLOBAL BOTTLENECK" },
    { start: 4.5, end: 9.5, tag: "02 · CUTAWAY PEEL", title: "INNER CORE", sub: "DUAL COPPER BAFFLES" },
    { start: 9.5, end: 15.0, tag: "03 · EXPLODED VIEW", title: "SILICON WAFER", sub: "STAGGERED OPTICS STACK" },
    { start: 15.0, end: 20.5, tag: "04 · EM WAVE OPTICS", title: "2 nm LASER", sub: "REFRACTION PASS" },
    { start: 20.5, end: 25.0, tag: "05 · LOCK IMPACT", title: "SEALED CORE", sub: "TOLERANCE LOCKED" },
    { start: 25.0, end: 30.1, tag: "06 · V10 FINALE", title: "V10 OMNI STUDIO", sub: "ZERO BLENDER · PURE CODE" },
  ];
  const cur = beats.find((b) => tSec >= b.start && tSec < b.end) || beats[beats.length - 1];
  const localF = Math.max(0, Math.round((tSec - cur.start) * fps));
  const titleIn = interpolate(localF, [0, 14], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const calloutIn = interpolate(tSec, [10.0, 10.6, 14.3, 14.9], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ backgroundColor: "#0A0F1A", overflow: "hidden" }}>
      <PhysicalWorld3D
        preset="noir-maquette"
        cameraPos={[0.85, 2.35, 7.8]}
        fov={40}
        showFloor={false}
        hdriPath={hdriPath}
      >
        <ShowcaseWorldInner accentHex={accentHex} dangerHex={dangerHex} goldHex={goldHex} />
      </PhysicalWorld3D>

      {/* Subtle top/bottom vignette scrims keeping center 3D crystal sharp */}
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          background:
            "linear-gradient(180deg, rgba(10,15,26,0.58) 0%, rgba(10,15,26,0.0) 24%, rgba(10,15,26,0.0) 68%, rgba(10,15,26,0.72) 100%)",
        }}
      />

      {/* Safe-zone editorial header (`top: 264px` — zero overlap with hero housing!) */}
      <div
        style={{
          position: "absolute",
          top: 264,
          left: 56,
          maxWidth: width - 112,
          backgroundColor: "rgba(8, 12, 22, 0.86)",
          borderLeft: `6px solid ${cur.tag.includes("04") ? goldHex : cur.tag.includes("05") ? dangerHex : accentHex}`,
          borderTop: "1px solid rgba(148,163,184,0.28)",
          borderRight: "1px solid rgba(148,163,184,0.28)",
          borderBottom: "1px solid rgba(148,163,184,0.28)",
          padding: "16px 24px",
          opacity: titleIn,
          transform: `translate3d(${Math.round((1 - titleIn) * -26)}px, 0, 0)`,
          pointerEvents: "none",
          zIndex: 16,
        }}
      >
        <HinglishText text={`${cur.tag} // ${cur.sub}`} sizePx={19} variant="mono" weight={800} color="#93C5FD" />
        <div style={{ marginTop: 6 }}>
          <HinglishText text={cur.title} sizePx={52} variant="display" weight={900} color="#F8FAFC" />
        </div>
      </div>

      {/* Exploded-view HUD callout chips (Beat 3 only, positioned away from lens center) */}
      {calloutIn > 0.02 && (
        <svg
          width={width}
          height={height}
          style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: calloutIn, zIndex: 15 }}
        >
          <line x1={250} y1={775} x2={395} y2={845} stroke={goldHex} strokeWidth={2.5} />
          <circle cx={395} cy={845} r={6} fill={goldHex} />
          <rect x={80} y={736} width={220} height={44} rx={4} fill="rgba(8,12,22,0.9)" stroke={goldHex} strokeWidth={2} />
          <text x={190} y={765} textAnchor="middle" fill="#FDE68A" fontSize={18} fontFamily="monospace" fontWeight={800}>
            WAFER DIE
          </text>

          <line x1={810} y1={1155} x2={690} y2={1060} stroke={accentHex} strokeWidth={2.5} />
          <circle cx={690} cy={1060} r={6} fill={accentHex} />
          <rect x={760} y={1145} width={240} height={44} rx={4} fill="rgba(8,12,22,0.9)" stroke={accentHex} strokeWidth={2} />
          <text x={880} y={1174} textAnchor="middle" fill="#BAE6FD" fontSize={18} fontFamily="monospace" fontWeight={800}>
            IOR 1.52 LENS
          </text>
        </svg>
      )}

      {/* High-contrast dark-pill bottom phase telemetry (outside bottom 400px UI overlay!) */}
      <div
        style={{
          position: "absolute",
          bottom: 424,
          left: 56,
          right: 56,
          backgroundColor: "rgba(8, 12, 22, 0.88)",
          border: "1px solid rgba(148,163,184,0.32)",
          padding: "14px 20px",
          display: "flex",
          flexDirection: "column",
          gap: 10,
          pointerEvents: "none",
          zIndex: 16,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <HinglishText text={cur.tag} sizePx={21} variant="mono" weight={800} color="#F8FAFC" />
          <HinglishText
            text={`${tSec.toFixed(1)}s / ${(durationInFrames / fps).toFixed(0)}s`}
            sizePx={20}
            variant="mono"
            weight={700}
            color="#93C5FD"
          />
        </div>
        <div style={{ width: "100%", height: 6, backgroundColor: "rgba(248, 250, 252, 0.16)", overflow: "hidden" }}>
          <div
            style={{
              width: `${(p * 100).toFixed(1)}%`,
              height: "100%",
              backgroundColor: cur.tag.includes("04") ? goldHex : cur.tag.includes("05") ? dangerHex : accentHex,
            }}
          />
        </div>
      </div>
    </AbsoluteFill>
  );
};
