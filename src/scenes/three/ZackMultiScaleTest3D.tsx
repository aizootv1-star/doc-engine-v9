import { ThreeCanvas } from "@remotion/three";
import React, { useEffect, useMemo, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { HairlineCallout, IllustrationBadge, ZackMinimalCaption } from "../../core/EditorialReelKit";
import {
  freezeRampProgress,
  impactRippleState,
  wormholePortalScale,
} from "../../core/zackCinemaMath";
import type { SceneModuleProps } from "../sceneTypes";

// Deterministic hash (zero live randomness across parallel Cloud shards)
function detHash(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

// Module-level equirectangular Earth texture cache (proven SpaceCinema3D zero-strobe pattern)
let _earthTexCache: THREE.Texture | null = null;
let _earthTexInflight: Promise<THREE.Texture | null> | null = null;

function useEarthEquirectTexture(active: boolean): THREE.Texture | null {
  const [tex, setTex] = useState<THREE.Texture | null>(() => _earthTexCache);
  useEffect(() => {
    if (!active) return;
    if (_earthTexCache) {
      setTex(_earthTexCache);
      return;
    }
    let cancelled = false;
    let released = false;
    const handle = delayRender("ZackMultiScale Earth 2K equirect", { timeoutInMilliseconds: 120000 });
    const done = () => {
      if (!released) {
        released = true;
        continueRender(handle);
      }
    };
    if (!_earthTexInflight) {
      _earthTexInflight = new Promise((resolve) => {
        const loader = new THREE.TextureLoader();
        loader.load(
          staticFile("subsea-v4/earth_equirect_2k.jpg"),
          (t) => {
            t.colorSpace = THREE.SRGBColorSpace;
            t.anisotropy = 4;
            t.needsUpdate = true;
            _earthTexCache = t;
            resolve(t);
          },
          undefined,
          () => resolve(null),
        );
      });
    }
    _earthTexInflight.then((t) => {
      if (!cancelled) setTex(t);
      done();
    });
    return () => {
      cancelled = true;
      done();
    };
  }, [active]);
  return tex;
}

// Active 1-3 word caption picker driven by real Enceladus wordTimings
function activeShortPhrase(beat: SceneModuleProps["beat"], tSec: number): string {
  const wts = beat.wordTimings || [];
  if (wts.length === 0) {
    return (beat.displayText || beat.narration || "").split(/\s+/).slice(0, 3).join(" ");
  }
  let idx = 0;
  for (let i = 0; i < wts.length; i++) {
    if (tSec >= wts[i].startSec - 0.04) idx = i;
  }
  const chunkIdx = Math.floor(idx / 3);
  return wts
    .slice(chunkIdx * 3, chunkIdx * 3 + 3)
    .map((w) => w.word)
    .join(" ");
}

// ---------- SHOT 1: QUANTUM / MICRO CELLULAR WORLD (bright_physics_cyan, fog=0) ----------
const MicroCellWorld: React.FC<{ t: number; sec: number }> = ({ t, sec }) => {
  const camZ = interpolate(t, [0, 1], [6.4, 2.35], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const camRoll = Math.sin(sec * 0.7) * 0.08 + t * 0.14;

  const cellMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uCore: { value: new THREE.Color("#0284C7") },
          uRim: { value: new THREE.Color("#67E8F9") },
        },
        vertexShader: `
          uniform float uTime;
          varying vec3 vNormal;
          varying vec3 vViewPos;
          void main() {
            float wobble = sin(position.x * 3.8 + uTime * 2.2) * cos(position.y * 3.4 - uTime * 1.9) * 0.06;
            vec3 p = position + normal * wobble;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vViewPos = -mv.xyz;
            vNormal = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          uniform vec3 uCore;
          uniform vec3 uRim;
          varying vec3 vNormal;
          varying vec3 vViewPos;
          void main() {
            float ndv = clamp(dot(normalize(vNormal), normalize(vViewPos)), 0.0, 1.0);
            float fresnel = pow(1.0 - ndv, 2.2);
            vec3 col = mix(uCore * 0.55, uRim * 1.35, fresnel) + vec3(0.08, 0.24, 0.34) * pow(ndv, 3.0);
            gl_FragColor = vec4(col, 0.86);
          }
        `,
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
      }),
    [],
  );
  cellMat.uniforms.uTime.value = sec;

  const bgMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            float d = length(vUv - vec2(0.5, 0.48));
            float wave = 0.05 * sin(vUv.y * 10.0 + uTime * 1.4) + 0.04 * cos(vUv.x * 8.0 - uTime * 1.1);
            vec3 edge = vec3(0.05, 0.22, 0.34);
            vec3 mid = vec3(0.09, 0.44, 0.60);
            vec3 glow = vec3(0.42, 0.88, 0.96);
            vec3 c = mix(glow, mid, smoothstep(0.0, 0.46, d + wave));
            c = mix(c, edge, smoothstep(0.32, 0.92, d));
            gl_FragColor = vec4(c, 1.0);
          }
        `,
        depthWrite: false,
        side: THREE.BackSide,
      }),
    [],
  );
  bgMat.uniforms.uTime.value = sec;

  const vesicles = useMemo(
    () =>
      Array.from({ length: 44 }, (_, i) => ({
        x: (detHash(i * 3.1) - 0.5) * 7.2,
        y: (detHash(i * 7.3) - 0.5) * 11.4,
        z: -4.2 + detHash(i * 11.7) * 9.0,
        r: 0.07 + detHash(i * 17.9) * 0.24,
        spd: 0.5 + detHash(i * 23.1) * 1.4,
        hue: i % 3 === 0 ? "#A5F3FC" : i % 3 === 1 ? "#FDE047" : "#38BDF8",
      })),
    [],
  );

  // Double-helix strand geometry beside the hero cell
  const helixPts = useMemo(() => {
    const a: THREE.Vector3[] = [];
    const b: THREE.Vector3[] = [];
    for (let i = 0; i <= 48; i++) {
      const f = i / 48;
      const y = (f - 0.5) * 7.6;
      const ang = f * Math.PI * 5.2;
      a.push(new THREE.Vector3(Math.cos(ang) * 0.55 - 1.35, y, Math.sin(ang) * 0.55 - 1.4));
      b.push(new THREE.Vector3(Math.cos(ang + Math.PI) * 0.55 - 1.35, y, Math.sin(ang + Math.PI) * 0.55 - 1.4));
    }
    return {
      geoA: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(a), 64, 0.045, 8, false),
      geoB: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(b), 64, 0.045, 8, false),
    };
  }, []);

  const portal = wormholePortalScale(interpolate(t, [0.55, 1], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }), sec);

  return (
    <group position={[0, 0, -camZ + 4.4]} rotation={[Math.sin(sec * 0.5) * 0.08, t * 0.55, camRoll]}>
      <mesh material={bgMat}>
        <sphereGeometry args={[20, 32, 24]} />
      </mesh>
      <ambientLight intensity={0.75} color="#BAE6FD" />
      <directionalLight position={[4, 6, 6]} intensity={2.2} color="#FFFFFF" />
      <directionalLight position={[-5, -4, -3]} intensity={1.6} color="#22D3EE" />

      {/* Hero Translucent Cell Membrane + glowing nucleus */}
      <mesh material={cellMat} scale={1 + 0.045 * Math.sin(sec * 2.8)}>
        <icosahedronGeometry args={[1.42, 5]} />
      </mesh>
      <mesh rotation={[sec * 0.45, sec * 0.7, 0]}>
        <icosahedronGeometry args={[0.56, 3]} />
        <meshStandardMaterial color="#0EA5E9" emissive="#38BDF8" emissiveIntensity={1.25} roughness={0.22} />
      </mesh>
      <mesh rotation={[sec * 0.3, -sec * 0.5, 0.4]}>
        <torusGeometry args={[1.68, 0.032, 16, 72]} />
        <meshBasicMaterial color="#67E8F9" transparent opacity={0.85} />
      </mesh>

      {/* DNA double helix flanking left */}
      <group rotation={[0, sec * 0.45, -0.22]}>
        <mesh geometry={helixPts.geoA}>
          <meshStandardMaterial color="#38BDF8" emissive="#0EA5E9" emissiveIntensity={0.65} roughness={0.25} />
        </mesh>
        <mesh geometry={helixPts.geoB}>
          <meshStandardMaterial color="#FDE047" emissive="#F59E0B" emissiveIntensity={0.55} roughness={0.28} />
        </mesh>
      </group>

      {/* Orbiting lipid vesicles / organelles */}
      {vesicles.map((v, i) => (
        <mesh
          key={i}
          position={[
            v.x + Math.sin(sec * v.spd + i) * 0.28,
            v.y + Math.cos(sec * v.spd * 0.8 + i) * 0.34,
            v.z + ((t * 2.6 + i * 0.17) % 1) * 0.8,
          ]}
        >
          <sphereGeometry args={[v.r, 14, 12]} />
          <meshStandardMaterial color={v.hue} emissive={v.hue} emissiveIntensity={0.55} roughness={0.28} />
        </mesh>
      ))}

      {/* Expanding Cyan Portal Ring leading into Shot 2 (Heart) */}
      <mesh position={[0, 0, portal.zOffset + 0.3]} scale={[portal.ringScale * 0.9, portal.ringScale * 0.9, 1]}>
        <torusGeometry args={[1.05, 0.055, 16, 64]} />
        <meshBasicMaterial color="#E0F2FE" transparent opacity={Math.min(1, 0.45 + t * 0.6)} />
      </mesh>
    </group>
  );
};

// ---------- SHOT 2: INSIDE-BODY BEATING HEART CUTAWAY + SA SPARK + FREEZE DEMO ----------
const InsideHeartWorld: React.FC<{ t: number; durSec: number }> = ({ t, durSec }) => {
  const ramp = freezeRampProgress(t, 0.46, 0.74, 0.04);
  const bioSec = ramp.effectiveT * durSec;
  const beatWave = Math.pow(Math.max(0, Math.sin(bioSec * 6.2)), 2);
  const systole = 1 + 0.11 * beatWave;
  const ripple = impactRippleState(bioSec, 0.92, 0.55, 2.7);
  const yaw = interpolate(t, [0, 1], [-0.48, 0.72], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const push = interpolate(t, [0, 1], [-1.0, 0.85], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  // Sculpted organic heart chamber geometries (ventricles + atria + aorta + coronary vessels)
  const vesselGeos = useMemo(() => {
    const aorta = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.05, 0.45, 0.05),
      new THREE.Vector3(-0.08, 1.32, 0.0),
      new THREE.Vector3(0.45, 1.56, -0.14),
      new THREE.Vector3(0.88, 1.12, -0.35),
      new THREE.Vector3(0.75, -0.5, -0.55),
    ]);
    const venaCava = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.72, 1.65, -0.12),
      new THREE.Vector3(-0.66, 0.92, -0.05),
      new THREE.Vector3(-0.56, 0.25, 0.02),
    ]);
    const pulmonary = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.12, 0.52, 0.28),
      new THREE.Vector3(0.28, 1.05, 0.34),
      new THREE.Vector3(0.95, 1.08, 0.12),
    ]);
    const coronary = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.05, 0.65, 0.72),
      new THREE.Vector3(-0.18, 0.22, 0.84),
      new THREE.Vector3(0.12, -0.38, 0.76),
      new THREE.Vector3(0.05, -0.92, 0.52),
    ]);
    const conduction = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.56, 0.68, 0.58),
      new THREE.Vector3(-0.22, 0.32, 0.78),
      new THREE.Vector3(0.02, -0.18, 0.82),
      new THREE.Vector3(-0.28, -0.68, 0.66),
    ]);
    return {
      aorta: new THREE.TubeGeometry(aorta, 44, 0.22, 14, false),
      venaCava: new THREE.TubeGeometry(venaCava, 28, 0.17, 12, false),
      pulmonary: new THREE.TubeGeometry(pulmonary, 30, 0.15, 12, false),
      coronary: new THREE.TubeGeometry(coronary, 32, 0.048, 10, false),
      conductionCurve: conduction,
      conduction: new THREE.TubeGeometry(conduction, 32, 0.026, 8, false),
    };
  }, []);

  const sparkPos = vesselGeos.conductionCurve.getPoint(((bioSec * 0.95) % 1 + 1) % 1);

  const bgMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: `
          varying vec2 vUv;
          void main() {
            float d = length(vUv - vec2(0.5, 0.5));
            vec3 center = vec3(0.24, 0.30, 0.39);
            vec3 edge = vec3(0.07, 0.10, 0.15);
            gl_FragColor = vec4(mix(center, edge, smoothstep(0.05, 0.82, d)), 1.0);
          }
        `,
        depthWrite: false,
        side: THREE.BackSide,
      }),
    [],
  );

  // Streaming crimson red blood cells orbiting artery cavity (freeze mid-air during freezeDemo!)
  const rbcs = useMemo(
    () =>
      Array.from({ length: 42 }, (_, i) => ({
        ang: detHash(i * 5.7) * Math.PI * 2,
        rad: 1.55 + detHash(i * 9.3) * 1.15,
        yOff: (detHash(i * 13.1) - 0.5) * 3.8,
        spd: 0.9 + detHash(i * 19.7) * 0.9,
      })),
    [],
  );

  return (
    <group>
      <mesh material={bgMat}>
        <sphereGeometry args={[20, 24, 18]} />
      </mesh>
      {/* Overcast cinema Zack lighting (SAT 25-35%, crisp rim, readable mid-luma) */}
      <ambientLight intensity={0.85} color="#CBD5E1" />
      <directionalLight position={[5, 8, 7]} intensity={2.4} color="#F8FAFC" />
      <directionalLight position={[-6, 3, -4]} intensity={1.7} color="#38BDF8" />
      <pointLight position={[sparkPos.x, sparkPos.y, sparkPos.z + 0.5]} intensity={3.2} distance={5} color="#FDE047" />

      <group position={[0, -0.1, push]} rotation={[0.14, yaw, -0.12]}>
        {/* Sculpted Organic Heart Assembly */}
        <group scale={[systole, systole * 1.03, systole]}>
          {/* Left Ventricle (hero muscular apex) */}
          <mesh position={[0.18, -0.28, 0.04]} scale={[0.74, 1.06, 0.68]} rotation={[0, 0, -0.28]}>
            <sphereGeometry args={[0.92, 36, 28]} />
            <meshPhysicalMaterial color="#B91C1C" roughness={0.28} clearcoat={0.78} clearcoatRoughness={0.14} sheen={0.5} sheenColor="#FCA5A5" />
          </mesh>
          {/* Right Ventricle */}
          <mesh position={[-0.36, -0.14, 0.14]} scale={[0.68, 0.92, 0.64]} rotation={[0, 0, 0.22]}>
            <sphereGeometry args={[0.76, 32, 24]} />
            <meshPhysicalMaterial color="#991B1B" roughness={0.32} clearcoat={0.68} clearcoatRoughness={0.18} sheen={0.42} sheenColor="#FECACA" />
          </mesh>
          {/* Right Atrium */}
          <mesh position={[-0.56, 0.48, 0.02]} scale={[0.62, 0.58, 0.58]}>
            <sphereGeometry args={[0.68, 28, 20]} />
            <meshPhysicalMaterial color="#7F1D1D" roughness={0.34} clearcoat={0.65} />
          </mesh>
          {/* Left Atrium */}
          <mesh position={[0.38, 0.56, -0.14]} scale={[0.58, 0.52, 0.54]}>
            <sphereGeometry args={[0.64, 28, 20]} />
            <meshPhysicalMaterial color="#DC2626" roughness={0.3} clearcoat={0.72} />
          </mesh>
          {/* Major Vessels */}
          <mesh geometry={vesselGeos.aorta}>
            <meshPhysicalMaterial color="#E11D48" roughness={0.28} clearcoat={0.72} />
          </mesh>
          <mesh geometry={vesselGeos.venaCava}>
            <meshPhysicalMaterial color="#1D4ED8" roughness={0.32} clearcoat={0.6} />
          </mesh>
          <mesh geometry={vesselGeos.pulmonary}>
            <meshPhysicalMaterial color="#2563EB" roughness={0.32} clearcoat={0.6} />
          </mesh>
          <mesh geometry={vesselGeos.coronary}>
            <meshPhysicalMaterial color="#EF4444" emissive="#7F1D1D" emissiveIntensity={0.35} roughness={0.24} clearcoat={0.85} />
          </mesh>
          {/* SA-Node Electrical Conduction Wire + Glowing Gold Spark */}
          <mesh geometry={vesselGeos.conduction}>
            <meshBasicMaterial color="#FDE047" transparent opacity={0.75} />
          </mesh>
          <mesh position={[-0.56, 0.68, 0.58]}>
            <sphereGeometry args={[0.11 + beatWave * 0.05, 16, 16]} />
            <meshBasicMaterial color="#FEF08A" />
          </mesh>
          <mesh position={[sparkPos.x, sparkPos.y, sparkPos.z]}>
            <sphereGeometry args={[0.095, 16, 16]} />
            <meshBasicMaterial color="#FFFFFF" />
          </mesh>
        </group>

        {/* Surrounding translucent anatomical rib/X-ray scan cylinder */}
        <mesh position={[0, 0.0, 0]}>
          <cylinderGeometry args={[1.95, 1.75, 3.8, 32, 1, true, 0, Math.PI * 1.2]} />
          <meshBasicMaterial color="#7DD3FC" wireframe transparent opacity={0.18} side={THREE.DoubleSide} />
        </mesh>

        {/* Red Force-Ripple Shockwave Ring (REF_4 impactRippleState) */}
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.05, 0]} scale={[ripple.scale, ripple.scale, 1]}>
          <ringGeometry args={[0.88, 1.0, 56]} />
          <meshBasicMaterial color="#EF4444" transparent opacity={ripple.opacity} side={THREE.DoubleSide} />
        </mesh>

        {/* Orbiting biconcave Red Blood Cell discs */}
        {rbcs.map((r, i) => {
          const a = r.ang + bioSec * r.spd;
          return (
            <mesh
              key={i}
              position={[Math.cos(a) * r.rad, r.yOff + Math.sin(bioSec + i) * 0.14, Math.sin(a) * r.rad]}
              rotation={[bioSec * 0.8 + i, i * 0.5, 0]}
              scale={[1, 0.34, 1]}
            >
              <sphereGeometry args={[0.13, 14, 10]} />
              <meshPhysicalMaterial color="#DC2626" roughness={0.28} clearcoat={0.72} />
            </mesh>
          );
        })}
      </group>
    </group>
  );
};

// ---------- SHOT 3: EARTH ORBITAL ATMOSPHERE (2K Equirectangular + Rayleigh Limb, fog=0) ----------
const EarthOrbitWorld: React.FC<{ t: number; sec: number; tex: THREE.Texture | null }> = ({ t, sec, tex }) => {
  const rotY = -1.6 + t * 0.55;
  const pullZ = interpolate(t, [0, 1], [-0.4, -2.55], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const atmoMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: `
          varying vec3 vNormal;
          varying vec3 vView;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vView = -mv.xyz;
            vNormal = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          varying vec3 vNormal;
          varying vec3 vView;
          void main() {
            float rim = pow(clamp(1.0 - dot(normalize(vNormal), normalize(vView)), 0.0, 1.0), 2.6);
            vec3 c = mix(vec3(0.08, 0.42, 0.96), vec3(0.48, 0.88, 1.0), rim);
            gl_FragColor = vec4(c * 1.45, rim * 0.92);
          }
        `,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
      }),
    [],
  );

  const stars = useMemo(
    () =>
      Array.from({ length: 240 }, (_, i) => ({
        x: (detHash(i * 4.3) - 0.5) * 26,
        y: (detHash(i * 8.9) - 0.5) * 34,
        z: -6 - detHash(i * 12.1) * 14,
        r: 0.025 + detHash(i * 15.7) * 0.055,
      })),
    [],
  );

  const skyMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          varying vec2 vUv;
          void main() {
            float d = length(vUv - vec2(0.5, 0.52));
            vec3 glow = vec3(0.11, 0.22, 0.42);
            vec3 voidC = vec3(0.03, 0.05, 0.11);
            gl_FragColor = vec4(mix(glow, voidC, smoothstep(0.1, 0.88, d)), 1.0);
          }
        `,
        depthWrite: false,
        side: THREE.BackSide,
      }),
    [],
  );

  return (
    <group>
      <mesh material={skyMat}>
        <sphereGeometry args={[28, 24, 18]} />
      </mesh>
      <ambientLight intensity={0.42} color="#60A5FA" />
      <directionalLight position={[7, 4, 6]} intensity={3.0} color="#FFFBEB" />
      <directionalLight position={[-6, -3, -2]} intensity={0.85} color="#38BDF8" />

      {stars.map((s, i) => (
        <mesh key={i} position={[s.x, s.y, s.z]}>
          <sphereGeometry args={[s.r, 6, 6]} />
          <meshBasicMaterial color={i % 4 === 0 ? "#BAE6FD" : i % 5 === 0 ? "#FDE68A" : "#FFFFFF"} />
        </mesh>
      ))}

      <group position={[0.18, -0.35, pullZ]}>
        {/* Real 2K equirectangular Earth globe */}
        <mesh rotation={[0.26, rotY, 0.18]}>
          <sphereGeometry args={[1.65, 64, 48]} />
          <meshStandardMaterial
            map={tex || undefined}
            color={tex ? "#FFFFFF" : "#1D4ED8"}
            roughness={0.55}
            metalness={0.08}
          />
        </mesh>
        {/* Rayleigh Fresnel Blue Atmosphere Limb Halo */}
        <mesh material={atmoMat}>
          <sphereGeometry args={[1.79, 48, 36]} />
        </mesh>
        {/* Orbital Sat / Telemetry Ring (zero HUD box) */}
        <mesh rotation={[1.22, 0.25, sec * 0.22]}>
          <torusGeometry args={[2.32, 0.014, 10, 96]} />
          <meshBasicMaterial color="#7DD3FC" transparent opacity={0.72} />
        </mesh>
        <mesh
          position={[
            Math.cos(sec * 1.15) * 2.32,
            Math.sin(sec * 1.15) * 0.72,
            Math.sin(sec * 1.15) * 2.2,
          ]}
        >
          <sphereGeometry args={[0.075, 12, 12]} />
          <meshBasicMaterial color="#FEF08A" />
        </mesh>
      </group>
    </group>
  );
};

// ---------- SHOT 4: DEEP SPACE WORMHOLE RING + GARGANTUA BLACK HOLE (R3D_2, fog=0) ----------
const DeepSpaceWormholeWorld: React.FC<{ t: number; sec: number }> = ({ t, sec }) => {
  const portal = wormholePortalScale(t, sec);
  const diskMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: `
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            vec2 p = vUv - vec2(0.5);
            float r = length(p) * 2.0;
            float ang = atan(p.y, p.x);
            float swirl = sin(ang * 5.0 - r * 14.0 + uTime * 4.5) * 0.5 + 0.5;
            float ring = smoothstep(0.32, 0.44, r) * (1.0 - smoothstep(0.62, 0.99, r));
            vec3 hot = vec3(1.0, 0.94, 0.72);
            vec3 mid = vec3(0.98, 0.52, 0.14);
            vec3 rim = vec3(0.45, 0.25, 0.85);
            vec3 c = mix(rim, mid, smoothstep(0.92, 0.46, r));
            c = mix(c, hot, smoothstep(0.58, 0.36, r) * (0.55 + 0.45 * swirl));
            float doppler = 0.72 + 0.42 * cos(ang + 0.9);
            gl_FragColor = vec4(c * doppler * 1.35, ring * (0.65 + 0.35 * swirl));
          }
        `,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [],
  );
  diskMat.uniforms.uTime.value = sec;

  const tunnelMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            float streaks = sin(vUv.x * 84.0) * 0.5 + 0.5;
            float rings = sin(vUv.y * 42.0 - uTime * 8.0) * 0.5 + 0.5;
            vec3 c = mix(vec3(0.14, 0.18, 0.44), vec3(0.28, 0.82, 0.98), streaks * rings);
            float fade = smoothstep(0.0, 0.28, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
            gl_FragColor = vec4(c * 1.25, fade * 0.48);
          }
        `,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        side: THREE.BackSide,
      }),
    [],
  );
  tunnelMat.uniforms.uTime.value = sec;

  const skyMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          varying vec2 vUv;
          void main() {
            float d = length(vUv - vec2(0.5));
            vec3 nebula = vec3(0.18, 0.10, 0.30);
            vec3 deep = vec3(0.04, 0.03, 0.09);
            gl_FragColor = vec4(mix(nebula, deep, smoothstep(0.1, 0.9, d)), 1.0);
          }
        `,
        depthWrite: false,
        side: THREE.BackSide,
      }),
    [],
  );

  const warpStars = useMemo(
    () =>
      Array.from({ length: 120 }, (_, i) => ({
        ang: detHash(i * 6.1) * Math.PI * 2,
        rad: 1.5 + detHash(i * 10.3) * 3.8,
        z0: -14 + detHash(i * 14.7) * 18,
      })),
    [],
  );

  return (
    <group>
      <mesh material={skyMat}>
        <sphereGeometry args={[28, 24, 18]} />
      </mesh>
      <ambientLight intensity={0.45} color="#A78BFA" />
      <directionalLight position={[4, 6, 5]} intensity={1.8} color="#FDE68A" />

      {/* Warp Tunnel */}
      <mesh material={tunnelMat} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -2]}>
        <cylinderGeometry args={[4.4, 4.4, 18, 40, 1, true]} />
      </mesh>

      {/* Warp Streaks flying past camera */}
      {warpStars.map((s, i) => {
        const z = ((s.z0 + sec * 7.5 + 14) % 18) - 14;
        return (
          <mesh key={i} position={[Math.cos(s.ang) * s.rad, Math.sin(s.ang) * s.rad, z]}>
            <boxGeometry args={[0.028, 0.028, 0.72]} />
            <meshBasicMaterial color={i % 3 === 0 ? "#67E8F9" : i % 3 === 1 ? "#FDE68A" : "#C4B5FD"} />
          </mesh>
        );
      })}

      {/* Gargantua Event Horizon + Accretion Disk + Lensing Halo */}
      <group position={[0, 0, -1.8 + t * 2.1]} rotation={[0.12, 0, -0.18]}>
        <mesh>
          <sphereGeometry args={[0.92, 40, 32]} />
          <meshBasicMaterial color="#030306" />
        </mesh>
        <mesh material={diskMat} rotation={[Math.PI / 2 - 0.22, 0, sec * 0.45]}>
          <planeGeometry args={[5.4, 5.4]} />
        </mesh>
        <mesh material={diskMat} rotation={[0.12, 0, -sec * 0.32]} scale={[0.92, 0.92, 1]}>
          <planeGeometry args={[3.4, 3.4]} />
        </mesh>
      </group>

      {/* R3D_2 Glowing Wormhole Portal Ring expanding past camera */}
      <mesh position={[0, 0, portal.zOffset + 0.5]} scale={[portal.ringScale * 1.15, portal.ringScale * 1.15, 1]}>
        <torusGeometry args={[1.25, 0.055, 18, 72]} />
        <meshBasicMaterial color="#A5F3FC" transparent opacity={portal.glowOpacity} />
      </mesh>
    </group>
  );
};

export const ZackMultiScaleTest3D: React.FC<SceneModuleProps> = ({ beat }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const sec = frame / Math.max(1, fps);
  const t = Math.min(1, frame / Math.max(1, beatFrames));
  const preset = beat.visualData?.gsapPreset || "zack_multiscale_01_micro";
  const isEarth = preset.includes("03_earth");
  const isMicro = preset.includes("01_micro");
  const isHeart = preset.includes("02_heart");
  const earthTex = useEarthEquirectTexture(isEarth);
  const caption = beat.displayText || activeShortPhrase(beat, sec);

  // Clean subtle cyan/white portal flash on shot entry & exit (zero ghost double-exposure)
  const flashIn = interpolate(frame, [0, 6], [0.42, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const flashOut = interpolate(frame, [beatFrames - 6, beatFrames], [0, 0.48], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const flashOp = Math.max(flashIn, flashOut);

  return (
    <AbsoluteFill style={{ backgroundColor: isMicro ? "#0A3348" : isHeart ? "#111824" : "#070B16", overflow: "hidden" }}>
      <ThreeCanvas
        width={width}
        height={height}
        shadows={false}
        camera={{ fov: isMicro ? 38 : isHeart ? 35 : isEarth ? 36 : 42, position: [0, 0, 5.2], near: 0.1, far: 100 }}
        gl={{ antialias: true, alpha: false, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.12 }}
      >
        {isMicro ? (
          <MicroCellWorld t={t} sec={sec} />
        ) : isHeart ? (
          <InsideHeartWorld t={t} durSec={beat.durationSec} />
        ) : isEarth ? (
          <EarthOrbitWorld t={t} sec={sec} tex={earthTex} />
        ) : (
          <DeepSpaceWormholeWorld t={t} sec={sec} />
        )}
      </ThreeCanvas>

      {/* Portal entry/exit light flash matching R3D_1 / R3D_2 */}
      {flashOp > 0.01 && (
        <AbsoluteFill
          style={{
            background: "radial-gradient(circle at 50% 50%, rgba(224,242,254,0.92) 0%, rgba(56,189,248,0.45) 42%, rgba(0,0,0,0) 76%)",
            opacity: flashOp,
            pointerEvents: "none",
          }}
        />
      )}

      {/* Bare Hairline Callouts (R3D_5 — ZERO boxed HUD cards) */}
      {isHeart && (
        <HairlineCallout
          label="SA Node"
          anchorX={Math.round(width * 0.39)}
          anchorY={Math.round(height * 0.43)}
          labelX={Math.round(width * 0.14)}
          labelY={Math.round(height * 0.34)}
        />
      )}
      {isEarth && (
        <HairlineCallout
          label="12,742 km"
          anchorX={Math.round(width * 0.66)}
          anchorY={Math.round(height * 0.47)}
          labelX={Math.round(width * 0.72)}
          labelY={Math.round(height * 0.35)}
        />
      )}

      {/* Subtle Corner Honesty Disclosure Tag */}
      {(isMicro || isHeart || !isEarth) && (
        <IllustrationBadge label="illustration" leftPx={38} bottomPx={128} />
      )}

      {/* Bare 1-3 Word Floating Bold Caption (ZERO box/pill clutter) */}
      <ZackMinimalCaption text={caption} bottomPx={300} fontSize={62} />
    </AbsoluteFill>
  );
};
