import { ThreeCanvas } from "@remotion/three";
import React, { useEffect, useMemo, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { HairlineCallout, IllustrationBadge, ZackMinimalCaption } from "../../core/EditorialReelKit";
import { getProceduralPbrMaps } from "../../core/proceduralPbrKit";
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

// Organic vertex-displaced myocardial geometry helper (muscle grooves, zero plastic balloon spheres)
function makeDisplacedOrganGeo(radius: number, sx: number, sy: number, sz: number, grooveAmp = 0.055): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 48, 36);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      Math.sin(x * 8.5 + y * 5.2) * Math.cos(z * 7.1) * 0.55 +
      Math.sin(y * 14.0 - x * 6.0) * 0.25 +
      Math.cos(z * 11.0 + y * 9.0) * 0.2;
    const f = 1 + n * grooveAmp;
    pos.setXYZ(i, x * f * sx, y * f * sy, z * f * sz);
  }
  geo.computeVertexNormals();
  return geo;
}

// Smooth true biconcave Red Blood Cell LatheGeometry (Evans-Fung profile, zero sharp edges)
function makeRbcGeo(outerR = 0.14): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const N = 32;
  for (let i = 0; i <= N; i++) {
    const theta = (i / N) * Math.PI;
    const r = Math.sin(theta) * outerR;
    const rr = Math.sin(theta);
    const rr2 = rr * rr;
    const halfScale = 0.58 * (0.207 + 2.003 * rr2 - 1.123 * rr2 * rr2);
    const y = Math.cos(theta) * halfScale * outerR;
    pts.push(new THREE.Vector2(Math.max(0.002, r), y));
  }
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.computeVertexNormals();
  return geo;
}

// Module-level equirectangular Earth texture cache (proven zero-strobe L074/L093 pattern)
interface EarthTexState {
  tex: THREE.Texture | null;
  ready: boolean;
}
let _earthTexCache: THREE.Texture | null = null;
let _earthTexInflight: Promise<THREE.Texture | null> | null = null;

function useEarthEquirectTexture(active: boolean): EarthTexState {
  const [state, setState] = useState<EarthTexState>(() =>
    _earthTexCache ? { tex: _earthTexCache, ready: true } : { tex: null, ready: false },
  );
  useEffect(() => {
    if (!active) return;
    if (_earthTexCache) {
      setState({ tex: _earthTexCache, ready: true });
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
      if (!cancelled) setState({ tex: t, ready: true });
      done();
    });
    return () => {
      cancelled = true;
      done();
    };
  }, [active]);
  return state;
}

// ---------- SHOT 1: QUANTUM / MICRO CELLULAR WORLD (smooth high-res Fresnel + DNA + depth layers) ----------
const MicroCellWorld: React.FC<{ t: number; sec: number }> = ({ t, sec }) => {
  const zoomZ = interpolate(t, [0, 1], [-1.8, 1.35], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const cellMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uDeep: { value: new THREE.Color("#03466B") },
          uMid: { value: new THREE.Color("#0EA5E9") },
          uRim: { value: new THREE.Color("#A5F3FC") },
        },
        vertexShader: `
          uniform float uTime;
          varying vec3 vNormal;
          varying vec3 vViewPos;
          varying vec3 vLocal;
          void main() {
            vLocal = position;
            float n = sin(position.x * 5.0 + uTime * 1.9) * cos(position.y * 4.5 - uTime * 1.6) * sin(position.z * 5.5 + uTime * 1.2);
            vec3 p = position + normal * (n * 0.032);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vViewPos = -mv.xyz;
            vNormal = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uDeep;
          uniform vec3 uMid;
          uniform vec3 uRim;
          varying vec3 vNormal;
          varying vec3 vViewPos;
          varying vec3 vLocal;
          void main() {
            vec3 N = normalize(vNormal);
            vec3 V = normalize(vViewPos);
            float ndv = clamp(dot(N, V), 0.0, 1.0);
            float fresnel = pow(1.0 - ndv, 2.4);
            float spec = pow(clamp(dot(reflect(-normalize(vec3(0.5, 0.8, 0.9)), N), V), 0.0, 1.0), 36.0);
            float micro = 0.5 + 0.5 * sin(vLocal.x * 16.0 + vLocal.y * 12.0 + uTime * 1.4) * cos(vLocal.z * 14.0 - uTime);
            vec3 col = mix(uDeep, uMid, 0.35 + 0.3 * micro);
            col = mix(col, uRim * 1.32, fresnel * 0.95);
            col += vec3(0.85, 0.97, 1.0) * spec * 0.72;
            float alpha = clamp(0.28 + fresnel * 0.72, 0.25, 0.96);
            gl_FragColor = vec4(col, alpha);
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
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            float d = length((vUv - vec2(0.5, 0.48)) * vec2(1.15, 1.0));
            float rays = 0.03 * sin(atan(vUv.y - 0.5, vUv.x - 0.5) * 9.0 + uTime * 0.6);
            vec3 core = vec3(0.18, 0.62, 0.76);
            vec3 mid = vec3(0.06, 0.30, 0.44);
            vec3 edge = vec3(0.02, 0.11, 0.19);
            vec3 c = mix(core, mid, smoothstep(0.0, 0.42, d + rays));
            c = mix(c, edge, smoothstep(0.32, 0.86, d));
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
      Array.from({ length: 42 }, (_, i) => ({
        x: (detHash(i * 3.1) - 0.5) * 6.8,
        y: (detHash(i * 7.3) - 0.5) * 10.6,
        z: -5.5 + detHash(i * 11.7) * 7.5,
        r: 0.055 + detHash(i * 17.9) * 0.16,
        spd: 0.55 + detHash(i * 23.1) * 1.1,
        hue: i % 4 === 0 ? "#FDE047" : i % 3 === 0 ? "#A5F3FC" : "#38BDF8",
      })),
    [],
  );

  // Smooth DNA double helix + base-pair rungs floating cleanly on left side
  const helixData = useMemo(() => {
    const a: THREE.Vector3[] = [];
    const b: THREE.Vector3[] = [];
    const rungs: Array<{ mid: [number, number, number]; rotZ: number; rotY: number }> = [];
    const N = 40;
    for (let i = 0; i <= N; i++) {
      const f = i / N;
      const y = (f - 0.5) * 5.8;
      const ang = f * Math.PI * 4.5;
      const va = new THREE.Vector3(Math.cos(ang) * 0.36, y, Math.sin(ang) * 0.36);
      const vb = new THREE.Vector3(Math.cos(ang + Math.PI) * 0.36, y, Math.sin(ang + Math.PI) * 0.36);
      a.push(va);
      b.push(vb);
      if (i % 3 === 0 && i > 0 && i < N) {
        rungs.push({ mid: [0, y, 0], rotZ: Math.PI / 2, rotY: -ang });
      }
    }
    return {
      geoA: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(a), 72, 0.036, 10, false),
      geoB: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(b), 72, 0.036, 10, false),
      rungs,
    };
  }, []);

  const innerOrganelles = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const ang = (i / 12) * Math.PI * 2;
        const rad = 0.55 + (i % 3) * 0.14;
        return {
          x: Math.cos(ang) * rad,
          y: Math.sin(ang * 1.4) * 0.45,
          z: Math.sin(ang) * rad,
          r: 0.08 + (i % 2) * 0.035,
          col: i % 2 === 0 ? "#F59E0B" : "#34D399",
        };
      }),
    [],
  );

  const portal = wormholePortalScale(interpolate(t, [0.45, 1], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }), sec);

  return (
    <group>
      <mesh material={bgMat}>
        <sphereGeometry args={[28, 32, 24]} />
      </mesh>
      <ambientLight intensity={0.78} color="#BAE6FD" />
      <directionalLight position={[5, 7, 7]} intensity={2.2} color="#FFFFFF" />
      <directionalLight position={[-5, -3, 2]} intensity={1.4} color="#22D3EE" />

      <group position={[0.1, 0.25, zoomZ]} rotation={[Math.sin(sec * 0.4) * 0.08, t * 0.55, sec * 0.08]}>
        {/* Smooth Hero Cell Membrane (64x48 — ZERO faceted edges!) */}
        <mesh position={[0, 0, 0]}>
          <sphereGeometry args={[0.42, 48, 36]} />
          <meshStandardMaterial color="#0284C7" emissive="#38BDF8" emissiveIntensity={1.15} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0, 0]}>
          <sphereGeometry args={[0.24, 32, 24]} />
          <meshBasicMaterial color="#E0F2FE" />
        </mesh>

        {/* Internal mitochondria & vesicles inside translucent membrane */}
        {innerOrganelles.map((o, i) => (
          <mesh
            key={`o-${i}`}
            position={[
              o.x * (1 + 0.08 * Math.sin(sec * 2 + i)),
              o.y + Math.cos(sec * 1.4 + i) * 0.06,
              o.z,
            ]}
            rotation={[sec * 0.4 + i, i, 0]}
            scale={[1.45, 0.72, 0.72]}
          >
            <sphereGeometry args={[o.r, 16, 12]} />
            <meshStandardMaterial color={o.col} emissive={o.col} emissiveIntensity={0.48} roughness={0.3} />
          </mesh>
        ))}

        {/* High-res translucent outer plasma membrane */}
        <mesh material={cellMat} scale={1 + 0.03 * Math.sin(sec * 2.6)}>
          <sphereGeometry args={[1.18, 64, 48]} />
        </mesh>

        {/* Neighbor out-of-focus background cells for true microscope depth */}
        {[
          [-1.85, 2.25, -3.2, 0.72],
          [1.9, -1.75, -2.6, 0.62],
          [1.65, 2.6, -4.4, 0.85],
        ].map(([x, y, z, r], i) => (
          <mesh key={`bgc-${i}`} position={[x, y, z]} material={cellMat} scale={r}>
            <sphereGeometry args={[1, 48, 36]} />
          </mesh>
        ))}

        {/* Crisp DNA Double Helix on left flank */}
        <group position={[-1.48, -0.35, -0.6]} rotation={[0.14, sec * 0.55, -0.22]} scale={0.78}>
          <mesh geometry={helixData.geoA}>
            <meshStandardMaterial color="#38BDF8" emissive="#0EA5E9" emissiveIntensity={0.7} roughness={0.22} />
          </mesh>
          <mesh geometry={helixData.geoB}>
            <meshStandardMaterial color="#FDE047" emissive="#F59E0B" emissiveIntensity={0.58} roughness={0.22} />
          </mesh>
          {helixData.rungs.map((rg, i) => (
            <mesh key={`r-${i}`} position={rg.mid} rotation={[0, rg.rotY, rg.rotZ]}>
              <cylinderGeometry args={[0.015, 0.015, 0.72, 8]} />
              <meshBasicMaterial color="#E0F2FE" transparent opacity={0.8} />
            </mesh>
          ))}
        </group>

        {/* Thin glowing portal ring leading straight into Shot 2 (Heart) */}
        <mesh position={[0, 0, portal.zOffset * 0.35]} scale={[portal.ringScale * 0.72, portal.ringScale * 0.72, 1]}>
          <torusGeometry args={[1.38, 0.022, 16, 96]} />
          <meshBasicMaterial color="#E0F2FE" transparent opacity={0.78} />
        </mesh>
      </group>

      {/* Depth-scattered lipid vesicles */}
      {vesicles.map((v, i) => (
        <mesh
          key={i}
          position={[
            v.x + Math.sin(sec * v.spd + i) * 0.24,
            v.y + Math.cos(sec * v.spd * 0.8 + i) * 0.28,
            v.z + ((t * 1.8 + i * 0.13) % 1) * 0.65,
          ]}
        >
          <sphereGeometry args={[v.r, 16, 12]} />
          <meshStandardMaterial color={v.hue} emissive={v.hue} emissiveIntensity={0.45} roughness={0.26} />
        </mesh>
      ))}
    </group>
  );
};

// ---------- SHOT 2: INSIDE-BODY SCULPTED HEART + PBR TISSUE + BICONCAVE RBCs + SA SPARK ----------
const InsideHeartWorld: React.FC<{ t: number; durSec: number }> = ({ t, durSec }) => {
  const ramp = freezeRampProgress(t, 0.44, 0.72, 0.04);
  const bioSec = ramp.effectiveT * durSec;
  const beatWave = Math.pow(Math.max(0, Math.sin(bioSec * 6.0)), 2);
  const systole = 1 + 0.085 * beatWave;
  const ripple = impactRippleState(bioSec, 0.96, 0.75, 2.55);
  const yaw = interpolate(t, [0, 1], [-0.42, 0.58], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const push = interpolate(t, [0, 1], [-1.8, -0.85], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  // Real procedural micro-tissue PBR maps (eliminates shiny plastic balloon look!)
  const tissueMaps = useMemo(() => getProceduralPbrMaps("stone_pores", 88, 256, 3), []);

  const geos = useMemo(() => {
    const lv = makeDisplacedOrganGeo(0.86, 0.76, 1.12, 0.72, 0.06);
    const rv = makeDisplacedOrganGeo(0.72, 0.72, 0.94, 0.68, 0.055);
    const ra = makeDisplacedOrganGeo(0.56, 0.78, 0.74, 0.72, 0.05);
    const la = makeDisplacedOrganGeo(0.52, 0.74, 0.68, 0.66, 0.05);
    const rbc = makeRbcGeo(0.145);

    const aorta = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.02, 0.48, 0.0),
      new THREE.Vector3(-0.06, 1.28, -0.05),
      new THREE.Vector3(0.42, 1.54, -0.18),
      new THREE.Vector3(0.82, 1.12, -0.32),
      new THREE.Vector3(0.68, -0.35, -0.48),
    ]);
    const venaCava = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.62, 1.52, -0.14),
      new THREE.Vector3(-0.56, 0.9, -0.06),
      new THREE.Vector3(-0.5, 0.34, 0.02),
    ]);
    const pulmonary = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.14, 0.56, 0.24),
      new THREE.Vector3(0.24, 1.0, 0.28),
      new THREE.Vector3(0.86, 1.04, 0.08),
    ]);
    const coronaryMain = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.02, 0.58, 0.56),
      new THREE.Vector3(-0.12, 0.16, 0.67),
      new THREE.Vector3(0.12, -0.36, 0.6),
      new THREE.Vector3(0.08, -0.82, 0.38),
    ]);
    const coronaryBranch = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.1, 0.18, 0.67),
      new THREE.Vector3(-0.42, -0.08, 0.56),
      new THREE.Vector3(-0.54, -0.48, 0.38),
    ]);
    const conduction = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.52, 0.58, 0.44),
      new THREE.Vector3(-0.22, 0.26, 0.64),
      new THREE.Vector3(-0.04, -0.14, 0.66),
      new THREE.Vector3(-0.26, -0.58, 0.52),
    ]);
    return {
      lv,
      rv,
      ra,
      la,
      rbc,
      aorta: new THREE.TubeGeometry(aorta, 48, 0.18, 16, false),
      venaCava: new THREE.TubeGeometry(venaCava, 28, 0.14, 14, false),
      pulmonary: new THREE.TubeGeometry(pulmonary, 32, 0.125, 14, false),
      coronaryMain: new THREE.TubeGeometry(coronaryMain, 32, 0.032, 10, false),
      coronaryBranch: new THREE.TubeGeometry(coronaryBranch, 24, 0.02, 8, false),
      conductionCurve: conduction,
      conduction: new THREE.TubeGeometry(conduction, 36, 0.016, 8, false),
    };
  }, []);

  const sparkPos = geos.conductionCurve.getPoint(((bioSec * 0.92) % 1 + 1) % 1);
  const sparkTail = geos.conductionCurve.getPoint(((bioSec * 0.92 - 0.06) % 1 + 1) % 1);

  const bgMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          varying vec2 vUv;
          void main() {
            float d = length((vUv - vec2(0.5, 0.52)) * vec2(1.2, 1.0));
            vec3 center = vec3(0.24, 0.31, 0.40);
            vec3 edge = vec3(0.06, 0.09, 0.14);
            gl_FragColor = vec4(mix(center, edge, smoothstep(0.04, 0.85, d)), 1.0);
          }
        `,
        depthWrite: false,
        side: THREE.BackSide,
      }),
    [],
  );

  const rbcs = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => ({
        ang: detHash(i * 5.7) * Math.PI * 2,
        rad: 1.72 + detHash(i * 9.3) * 0.78,
        yOff: (detHash(i * 13.1) - 0.5) * 3.4,
        spd: 0.75 + detHash(i * 19.7) * 0.65,
      })),
    [],
  );

  return (
    <group>
      <mesh material={bgMat}>
        <sphereGeometry args={[28, 24, 18]} />
      </mesh>
      {/* Overcast Cinema Zack soft balanced studio rig */}
      <ambientLight intensity={0.78} color="#CBD5E1" />
      <directionalLight position={[5, 8, 7]} intensity={1.95} color="#F8FAFC" />
      <directionalLight position={[-6, 3, -3]} intensity={1.45} color="#38BDF8" />
      <directionalLight position={[0, -5, 4]} intensity={0.55} color="#FCA5A5" />
      <pointLight position={[sparkPos.x, sparkPos.y, sparkPos.z + 0.4]} intensity={2.4} distance={3.5} color="#FDE047" />

      <group position={[0, 0.18, push]} rotation={[0.12, yaw, -0.08]}>
        <group scale={[systole, systole * 1.025, systole]}>
          {/* Textured organic myocardial chambers (NO balloon gloss!) */}
          <mesh geometry={geos.lv} position={[0.14, -0.26, 0.02]} rotation={[0, 0, -0.24]}>
            <meshPhysicalMaterial
              color="#991B1B"
              roughnessMap={tissueMaps.roughnessMap}
              normalMap={tissueMaps.normalMap}
              bumpMap={tissueMaps.bumpMap}
              bumpScale={0.04}
              roughness={0.52}
              metalness={0.0}
              clearcoat={0.34}
              clearcoatRoughness={0.38}
              sheen={0.48}
              sheenColor="#FCA5A5"
            />
          </mesh>
          <mesh geometry={geos.rv} position={[-0.32, -0.14, 0.12]} rotation={[0, 0, 0.2]}>
            <meshPhysicalMaterial
              color="#7F1D1D"
              roughnessMap={tissueMaps.roughnessMap}
              normalMap={tissueMaps.normalMap}
              bumpMap={tissueMaps.bumpMap}
              bumpScale={0.036}
              roughness={0.56}
              clearcoat={0.28}
              clearcoatRoughness={0.4}
              sheen={0.4}
              sheenColor="#FECACA"
            />
          </mesh>
          <mesh geometry={geos.ra} position={[-0.48, 0.46, 0.0]}>
            <meshPhysicalMaterial
              color="#6B1D1D"
              roughnessMap={tissueMaps.roughnessMap}
              bumpMap={tissueMaps.bumpMap}
              bumpScale={0.03}
              roughness={0.58}
              clearcoat={0.26}
            />
          </mesh>
          <mesh geometry={geos.la} position={[0.32, 0.52, -0.12]}>
            <meshPhysicalMaterial
              color="#A52424"
              roughnessMap={tissueMaps.roughnessMap}
              bumpMap={tissueMaps.bumpMap}
              bumpScale={0.03}
              roughness={0.54}
              clearcoat={0.28}
            />
          </mesh>

          {/* Major Vessels w/ tissue roughness */}
          <mesh geometry={geos.aorta}>
            <meshPhysicalMaterial color="#B91C1C" roughnessMap={tissueMaps.roughnessMap} bumpMap={tissueMaps.bumpMap} bumpScale={0.024} roughness={0.48} clearcoat={0.3} />
          </mesh>
          <mesh geometry={geos.venaCava}>
            <meshPhysicalMaterial color="#1E40AF" roughnessMap={tissueMaps.roughnessMap} bumpMap={tissueMaps.bumpMap} bumpScale={0.022} roughness={0.52} clearcoat={0.26} />
          </mesh>
          <mesh geometry={geos.pulmonary}>
            <meshPhysicalMaterial color="#2563EB" roughnessMap={tissueMaps.roughnessMap} bumpMap={tissueMaps.bumpMap} bumpScale={0.022} roughness={0.52} clearcoat={0.26} />
          </mesh>
          <mesh geometry={geos.coronaryMain}>
            <meshPhysicalMaterial color="#DC2626" roughness={0.4} clearcoat={0.45} />
          </mesh>
          <mesh geometry={geos.coronaryBranch}>
            <meshPhysicalMaterial color="#DC2626" roughness={0.4} clearcoat={0.45} />
          </mesh>

          {/* Thin glowing SA-Node electrical fiber + crisp spark beads (NOT a giant pancake!) */}
          <mesh geometry={geos.conduction}>
            <meshBasicMaterial color="#FACC15" transparent opacity={0.62} />
          </mesh>
          <mesh position={[-0.52, 0.58, 0.44]}>
            <sphereGeometry args={[0.068 + beatWave * 0.028, 16, 16]} />
            <meshBasicMaterial color="#FEF08A" />
          </mesh>
          <mesh position={[sparkPos.x, sparkPos.y, sparkPos.z]}>
            <sphereGeometry args={[0.065, 14, 14]} />
            <meshBasicMaterial color="#FFFFFF" />
          </mesh>
          <mesh position={[sparkTail.x, sparkTail.y, sparkTail.z]}>
            <sphereGeometry args={[0.044, 12, 12]} />
            <meshBasicMaterial color="#FDE047" transparent opacity={0.78} />
          </mesh>
        </group>

        {/* Subtle X-Ray radial ring cutaway */}
        <mesh position={[0, 0.0, 0]}>
          <cylinderGeometry args={[2.05, 1.85, 3.6, 36, 1, true, 0, Math.PI * 1.15]} />
          <meshBasicMaterial color="#7DD3FC" wireframe transparent opacity={0.14} side={THREE.DoubleSide} />
        </mesh>

        {/* Red Force-Ripple Shockwave Ring (REF_4 impactRippleState) */}
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.1, 0]} scale={[ripple.scale, ripple.scale, 1]}>
          <ringGeometry args={[0.88, 0.96, 64]} />
          <meshBasicMaterial color="#EF4444" transparent opacity={ripple.opacity} side={THREE.DoubleSide} />
        </mesh>

        {/* True Biconcave Red Blood Cells (paused mid-air during freezeDemo!) */}
        {rbcs.map((r, i) => {
          const a = r.ang + bioSec * r.spd;
          return (
            <mesh
              key={i}
              geometry={geos.rbc}
              position={[Math.cos(a) * r.rad, r.yOff + Math.sin(bioSec + i) * 0.12, Math.sin(a) * r.rad]}
              rotation={[bioSec * 0.65 + i, i * 0.7, 0.35]}
            >
              <meshPhysicalMaterial color="#B91C1C" roughness={0.44} clearcoat={0.38} sheen={0.35} sheenColor="#FCA5A5" />
            </mesh>
          );
        })}
      </group>
    </group>
  );
};

// ---------- SHOT 3: EARTH ORBITAL ATMOSPHERE (full curved globe + sunlit ocean + stars) ----------
const EarthOrbitWorld: React.FC<{ t: number; sec: number; tex: THREE.Texture | null }> = ({ t, sec, tex }) => {
  const rotY = -1.7 + t * 0.48;
  const pullZ = interpolate(t, [0, 1], [-1.95, -3.55], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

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
            float rim = pow(clamp(1.0 - dot(normalize(vNormal), normalize(vView)), 0.0, 1.0), 2.8);
            vec3 c = mix(vec3(0.12, 0.48, 0.98), vec3(0.55, 0.92, 1.0), rim);
            gl_FragColor = vec4(c * 1.4, rim * 0.9);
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
      Array.from({ length: 280 }, (_, i) => ({
        x: (detHash(i * 4.3) - 0.5) * 24,
        y: (detHash(i * 8.9) - 0.5) * 34,
        z: -9 - detHash(i * 12.1) * 14,
        r: 0.018 + detHash(i * 15.7) * 0.042,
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
            vec3 glow = vec3(0.10, 0.22, 0.42);
            vec3 voidC = vec3(0.025, 0.045, 0.10);
            gl_FragColor = vec4(mix(glow, voidC, smoothstep(0.08, 0.85, d)), 1.0);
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
        <sphereGeometry args={[32, 24, 18]} />
      </mesh>
      <ambientLight intensity={0.62} color="#60A5FA" />
      <directionalLight position={[6, 5, 8]} intensity={2.6} color="#FFFBEB" />
      <directionalLight position={[-6, -2, 3]} intensity={1.1} color="#38BDF8" />

      {stars.map((s, i) => (
        <mesh key={i} position={[s.x, s.y, s.z]}>
          <sphereGeometry args={[s.r, 6, 6]} />
          <meshBasicMaterial color={i % 4 === 0 ? "#BAE6FD" : i % 5 === 0 ? "#FDE68A" : "#FFFFFF"} />
        </mesh>
      ))}

      <group position={[0.04, 0.05, pullZ]}>
        {/* Real 2K equirectangular Earth globe — keyed on tex.uuid so R3F always compiles USE_MAP! */}
        <mesh rotation={[0.24, rotY, 0.16]}>
          <sphereGeometry args={[1.55, 64, 48]} />
          <meshStandardMaterial
            key={tex ? tex.uuid : "earth-fallback"}
            map={tex || undefined}
            color={tex ? "#FFFFFF" : "#1D4ED8"}
            roughness={0.5}
            metalness={0.12}
          />
        </mesh>
        {/* Crisp Rayleigh blue atmospheric limb halo */}
        <mesh material={atmoMat}>
          <sphereGeometry args={[1.66, 48, 36]} />
        </mesh>
        {/* Slim tilted orbital path ring */}
        <mesh rotation={[1.28, 0.22, sec * 0.18]}>
          <torusGeometry args={[2.08, 0.011, 10, 96]} />
          <meshBasicMaterial color="#7DD3FC" transparent opacity={0.78} />
        </mesh>
        <mesh
          position={[
            Math.cos(sec * 1.1) * 2.08,
            Math.sin(sec * 1.1) * 0.56,
            Math.sin(sec * 1.1) * 1.98,
          ]}
        >
          <sphereGeometry args={[0.068, 12, 12]} />
          <meshBasicMaterial color="#FEF08A" />
        </mesh>
      </group>
    </group>
  );
};

// ---------- SHOT 4: SEAMLESS WORMHOLE RING + GARGANTUA BLACK HOLE (R3D_2) ----------
const DeepSpaceWormholeWorld: React.FC<{ t: number; sec: number }> = ({ t, sec }) => {
  const portal = wormholePortalScale(t, sec);
  const diskMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            vec2 p = vUv - vec2(0.5);
            float r = length(p) * 2.0;
            float ang = atan(p.y, p.x);
            float bandA = sin(ang * 4.0 - r * 15.0 + uTime * 3.8) * 0.5 + 0.5;
            float bandB = sin(ang * 9.0 + r * 22.0 - uTime * 2.4) * 0.5 + 0.5;
            float swirl = mix(bandA, bandB, 0.35);
            float ring = smoothstep(0.24, 0.34, r) * (1.0 - smoothstep(0.62, 0.99, r));
            vec3 hot = vec3(1.0, 0.95, 0.78);
            vec3 gold = vec3(1.0, 0.56, 0.16);
            vec3 violet = vec3(0.46, 0.24, 0.88);
            vec3 c = mix(violet, gold, smoothstep(0.92, 0.42, r));
            c = mix(c, hot, smoothstep(0.54, 0.28, r) * (0.55 + 0.45 * swirl));
            float doppler = 0.78 + 0.38 * cos(ang + 0.8);
            gl_FragColor = vec4(c * doppler * 1.45, ring * (0.62 + 0.38 * swirl));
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

  // Seamless periodic tunnel shader (exact 2*PI integer cycles -> ZERO bottom seam!)
  const tunnelMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            float a = vUv.x * 6.2831853;
            float streaks = pow(sin(a * 14.0) * 0.5 + 0.5, 3.0);
            float rings = sin(vUv.y * 36.0 - uTime * 6.5) * 0.5 + 0.5;
            vec3 c = mix(vec3(0.18, 0.16, 0.46), vec3(0.32, 0.86, 1.0), streaks * rings);
            float fade = smoothstep(0.0, 0.3, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
            gl_FragColor = vec4(c * 1.2, fade * 0.36);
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
            vec3 nebula = vec3(0.20, 0.11, 0.34);
            vec3 deep = vec3(0.04, 0.03, 0.09);
            gl_FragColor = vec4(mix(nebula, deep, smoothstep(0.08, 0.9, d)), 1.0);
          }
        `,
        depthWrite: false,
        side: THREE.BackSide,
      }),
    [],
  );

  const photonHaloMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          varying vec2 vUv;
          void main() {
            float r = length(vUv - vec2(0.5)) * 2.0;
            float ring = exp(-pow((r - 0.36) * 11.0, 2.0));
            float corona = exp(-max(0.0, r - 0.34) * 4.5) * smoothstep(0.28, 0.38, r);
            float alpha = clamp(ring * 0.92 + corona * 0.52, 0.0, 1.0);
            vec3 c = mix(vec3(0.62, 0.28, 0.96), vec3(1.0, 0.88, 0.66), ring);
            gl_FragColor = vec4(c * 1.4, alpha);
          }
        `,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [],
  );

  // Subtle fine stars (kept outside bottom caption center band)
  const stars = useMemo(
    () =>
      Array.from({ length: 180 }, (_, i) => ({
        ang: detHash(i * 6.1) * Math.PI * 2,
        rad: 2.0 + detHash(i * 10.3) * 4.4,
        z0: -14 + detHash(i * 14.7) * 16,
      })),
    [],
  );

  return (
    <group>
      <mesh material={skyMat}>
        <sphereGeometry args={[32, 24, 18]} />
      </mesh>
      <ambientLight intensity={0.4} color="#A78BFA" />

      <mesh material={tunnelMat} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -2]}>
        <cylinderGeometry args={[4.6, 4.6, 20, 48, 1, true]} />
      </mesh>

      {stars.map((s, i) => {
        const z = ((s.z0 + sec * 5.2 + 14) % 16) - 14;
        return (
          <mesh key={i} position={[Math.cos(s.ang) * s.rad, Math.sin(s.ang) * s.rad, z]}>
            <sphereGeometry args={[0.024, 6, 6]} />
            <meshBasicMaterial color={i % 3 === 0 ? "#67E8F9" : i % 3 === 1 ? "#FDE68A" : "#FFFFFF"} />
          </mesh>
        );
      })}

      {/* Hero Gargantua Black Hole scaled cleanly so accretion disk + lensing arc dominate! */}
      <group position={[0, 0.25, -2.6 + t * 1.4]} rotation={[0.08, 0, -0.18]}>
        {/* Soft Gaussian photon ring & corona glow (ZERO hard donut edge!) */}
        <mesh material={photonHaloMat} position={[0, 0, -0.02]}>
          <planeGeometry args={[3.2, 3.2]} />
        </mesh>
        {/* Main equatorial accretion disk */}
        <mesh material={diskMat} rotation={[Math.PI / 2 - 0.24, 0, sec * 0.42]}>
          <planeGeometry args={[4.8, 4.8]} />
        </mesh>
        {/* Relativistic vertical Einstein lensing arc */}
        <mesh material={diskMat} rotation={[0.06, 0, -sec * 0.28]} position={[0, 0, -0.08]}>
          <planeGeometry args={[2.65, 2.65]} />
        </mesh>
        {/* Pure obsidian event horizon core */}
        <mesh>
          <sphereGeometry args={[0.56, 48, 36]} />
          <meshBasicMaterial color="#020205" />
        </mesh>
      </group>

      {/* Slim R3D_2 Cyan Glowing Wormhole Portal Ring */}
      <mesh position={[0, 0.25, portal.zOffset * 0.6]} scale={[portal.ringScale * 0.92, portal.ringScale * 0.92, 1]}>
        <torusGeometry args={[1.42, 0.024, 18, 96]} />
        <meshBasicMaterial color="#A5F3FC" transparent opacity={0.82} />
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
  const { tex: earthTex, ready: earthReady } = useEarthEquirectTexture(isEarth);
  const caption = beat.displayText || beat.narration;

  // Clean subtle cyan/white portal flash on shot entry & exit
  const flashIn = interpolate(frame, [0, 5], [0.35, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const flashOut = interpolate(frame, [beatFrames - 5, beatFrames], [0, 0.42], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const flashOp = Math.max(flashIn, flashOut);

  return (
    <AbsoluteFill style={{ backgroundColor: isMicro ? "#072636" : isHeart ? "#101722" : "#070B16", overflow: "hidden" }}>
      <ThreeCanvas
        width={width}
        height={height}
        shadows={false}
        camera={{ fov: isMicro ? 38 : isHeart ? 35 : isEarth ? 36 : 40, position: [0, 0, isHeart ? 6.9 : 6.2], near: 0.1, far: 100 }}
        gl={{ antialias: true, alpha: false, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.08 }}
      >
        {isMicro ? (
          <MicroCellWorld t={t} sec={sec} />
        ) : isHeart ? (
          <InsideHeartWorld t={t} durSec={beat.durationSec} />
        ) : isEarth ? (
          earthReady && earthTex ? <EarthOrbitWorld t={t} sec={sec} tex={earthTex} /> : null
        ) : (
          <DeepSpaceWormholeWorld t={t} sec={sec} />
        )}
      </ThreeCanvas>

      {flashOp > 0.01 && (
        <AbsoluteFill
          style={{
            background: "radial-gradient(circle at 50% 50%, rgba(224,242,254,0.9) 0%, rgba(56,189,248,0.4) 40%, rgba(0,0,0,0) 74%)",
            opacity: flashOp,
            pointerEvents: "none",
          }}
        />
      )}

      {/* Bare Hairline Callouts (R3D_5 — ZERO boxes, clear of orbital rings!) */}
      {isHeart && (
        <HairlineCallout
          label="SA Node"
          anchorX={Math.round(width * 0.42)}
          anchorY={Math.round(height * 0.42)}
          labelX={Math.round(width * 0.14)}
          labelY={Math.round(height * 0.31)}
        />
      )}
      {isEarth && (
        <HairlineCallout
          label="12,742 km"
          anchorX={Math.round(width * 0.66)}
          anchorY={Math.round(height * 0.35)}
          labelX={Math.round(width * 0.68)}
          labelY={Math.round(height * 0.25)}
        />
      )}

      {(isMicro || isHeart || !isEarth) && (
        <IllustrationBadge label="illustration" leftPx={38} bottomPx={128} />
      )}

      <ZackMinimalCaption text={caption} bottomPx={300} fontSize={62} />
    </AbsoluteFill>
  );
};
