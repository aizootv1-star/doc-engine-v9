import React, { useEffect, useMemo, useState } from "react";
import { continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { createGltfLoader } from "../../core/gltfLoaderFactory";

export type SpaceCinemaShotId =
  | "mars_rover"
  | "mars_wheels"
  | "mars_ingenuity"
  | "earth_limb"
  | "jwst_deepfield";

const _scGlbCache = new Map<string, { scene: THREE.Group; animations: THREE.AnimationClip[] }>();
const _scGlbInflight = new Map<string, Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] } | null>>();
const _scTexCache = new Map<string, THREE.Texture>();
const _scTexInflight = new Map<string, Promise<THREE.Texture | null>>();

function useCachedTexture(relPath: string | undefined, isColor: boolean, repeat = 1): THREE.Texture | null {
  const [tex, setTex] = useState<THREE.Texture | null>(() => (relPath ? _scTexCache.get(`${relPath}|${repeat}`) ?? null : null));

  useEffect(() => {
    if (!relPath) {
      setTex(null);
      return;
    }
    const key = `${relPath}|${repeat}`;
    const cached = _scTexCache.get(key);
    if (cached) {
      setTex(cached);
      return;
    }
    let cancelled = false;
    const handle = delayRender(`SpaceCinema tex: ${relPath}`, { timeoutInMilliseconds: 120000 });
    let pending = _scTexInflight.get(key);
    if (!pending) {
      pending = new Promise((resolve) => {
        const loader = new THREE.TextureLoader();
        loader.load(
          staticFile(relPath),
          (t) => {
            if (repeat > 1) {
              t.wrapS = THREE.RepeatWrapping;
              t.wrapT = THREE.RepeatWrapping;
              t.repeat.set(repeat, repeat);
            }
            t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            t.anisotropy = 4;
            t.needsUpdate = true;
            _scTexCache.set(key, t);
            resolve(t);
          },
          undefined,
          (err) => {
            console.error(`[SpaceCinema3D] Texture load error: ${relPath}`, err);
            resolve(null);
          },
        );
      });
      _scTexInflight.set(key, pending);
    }
    pending.then((t) => {
      if (!cancelled && t) setTex(t);
      continueRender(handle);
    });
    return () => {
      cancelled = true;
      continueRender(handle);
    };
  }, [relPath, isColor, repeat]);

  return tex;
}

function useCachedGlb(glbPath: string | undefined): { scene: THREE.Group; animations: THREE.AnimationClip[] } | null {
  const [loaded, setLoaded] = useState<{ scene: THREE.Group; animations: THREE.AnimationClip[] } | null>(() =>
    glbPath ? _scGlbCache.get(glbPath) ?? null : null,
  );

  useEffect(() => {
    if (!glbPath) {
      setLoaded(null);
      return;
    }
    const cached = _scGlbCache.get(glbPath);
    if (cached) {
      setLoaded(cached);
      return;
    }
    let cancelled = false;
    const handle = delayRender(`SpaceCinema GLB: ${glbPath}`, { timeoutInMilliseconds: 120000 });
    let pending = _scGlbInflight.get(glbPath);
    if (!pending) {
      pending = new Promise((resolve) => {
        const loader = createGltfLoader();
        loader.load(
          staticFile(glbPath),
          (gltf) => {
            const entry = { scene: gltf.scene, animations: gltf.animations || [] };
            _scGlbCache.set(glbPath, entry);
            resolve(entry);
          },
          undefined,
          (err) => {
            console.error(`[SpaceCinema3D] GLB load error: ${glbPath}`, err);
            resolve(null);
          },
        );
      });
      _scGlbInflight.set(glbPath, pending);
    }
    pending.then((entry) => {
      if (!cancelled && entry) setLoaded(entry);
      continueRender(handle);
    });
    return () => {
      cancelled = true;
      continueRender(handle);
    };
  }, [glbPath]);

  return loaded;
}

/** Deterministic PRNG for multi-temperature starfields & rocky height jitter. */
function hash1(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/** Exact deterministic camera rig — overrides any R3F default or lensCombo telephoto zoom! */
const CinemaCameraRig: React.FC<{
  camera: THREE.Camera | null;
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
}> = ({ camera, pos, target, fov }) => {
  if (!camera) return null;
  camera.position.set(pos[0], pos[1], pos[2]);
  if (camera instanceof THREE.PerspectiveCamera) {
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.near = 0.08;
    camera.far = 600;
  }
  camera.lookAt(target[0], target[1], target[2]);
  camera.updateMatrixWorld(true);
  return null;
};

/** Restore physical metals & strip SwANGLE-unsafe transmission on NASA CAD/GLB models. */
function polishNasaMaterials(root: THREE.Object3D): { rotor1: THREE.Object3D | null; rotor2: THREE.Object3D | null } {
  let rotor1: THREE.Object3D | null = null;
  let rotor2: THREE.Object3D | null = null;
  root.traverse((obj) => {
    const nm = (obj.name || "").toLowerCase();
    if (nm === "rotors_01") rotor1 = obj;
    if (nm === "rotors_02") rotor2 = obj;
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const out = mats.map((raw) => {
      if (!raw) return raw;
      const m = raw as THREE.MeshPhysicalMaterial;
      const mn = (m.name || "").toLowerCase();
      if (typeof m.transmission === "number" && m.transmission > 0.05) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: m.color ? m.color.clone() : new THREE.Color("#D8F3FF"),
          transparent: true,
          opacity: 0.34,
          roughness: 0.06,
          metalness: 0.0,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          envMapIntensity: 1.6,
          side: THREE.DoubleSide,
        });
      }
      if (mn.includes("mirror_blinn") && !mn.includes("omni")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: new THREE.Color("#F5BF2E"),
          metalness: 1.0,
          roughness: 0.06,
          clearcoat: 0.65,
          clearcoatRoughness: 0.05,
          envMapIntensity: 2.75,
          side: THREE.DoubleSide,
        });
      }
      if (mn.includes("omnimirror")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: new THREE.Color("#E2E8F0"),
          metalness: 1.0,
          roughness: 0.09,
          envMapIntensity: 2.3,
          side: THREE.DoubleSide,
        });
      }
      if (mn.includes("shld_silv") || mn.includes("silver_mli") || mn.includes("smli")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: new THREE.Color("#C0C4D4"),
          metalness: 1.0,
          roughness: 0.22,
          envMapIntensity: 1.65,
          side: THREE.DoubleSide,
        });
      }
      if (mn.includes("pinkmli")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: new THREE.Color("#C58CA5"),
          metalness: 1.0,
          roughness: 0.24,
          envMapIntensity: 1.55,
          side: THREE.DoubleSide,
        });
      }
      if (mn.includes("edge_gold") || mn.includes("bronze")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: m.color && m.color.getHex() > 0x202020 ? m.color.clone() : new THREE.Color("#D8A64A"),
          metalness: 1.0,
          roughness: 0.2,
          envMapIntensity: 1.75,
        });
      }
      if (mn.includes("prop_alum") || mn.includes("mboom_alu") || mn.includes("aluminum")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: new THREE.Color("#CED8E3"),
          metalness: 1.0,
          roughness: 0.22,
          envMapIntensity: 1.6,
        });
      }
      if (mn.includes("gunmetal")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: m.color ? m.color.clone() : new THREE.Color("#525B69"),
          metalness: 1.0,
          roughness: 0.34,
          envMapIntensity: 1.35,
        });
      }
      return raw;
    });
    mesh.material = Array.isArray(mesh.material) ? out : out[0];
  });
  return { rotor1, rotor2 };
}

/** Authentic hazy dusty butterscotch Martian sky dome shader (GLSL ES 1.00, SwANGLE-safe). */
const MARS_SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const MARS_SKY_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform vec3 uSunDir;
uniform float uTime;

float h21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = h21(i);
  float b = h21(i + vec2(1.0, 0.0));
  float c = h21(i + vec2(0.0, 1.0));
  float d = h21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  float up = clamp(d.y, 0.0, 1.0);

  vec3 zenith = vec3(0.32, 0.20, 0.14);      // dusty ochre-brown Martian upper sky
  vec3 midSky = vec3(0.68, 0.45, 0.30);      // warm butterscotch
  vec3 horizon = vec3(0.89, 0.67, 0.48);     // hazy sunlit apricot horizon
  vec3 groundCol = vec3(0.42, 0.21, 0.13);   // iron-oxide ground fill

  vec3 col = mix(midSky, zenith, pow(up, 0.58));
  col = mix(horizon, col, smoothstep(0.0, 0.28, up));
  if (d.y < 0.0) {
    col = mix(horizon, groundCol, smoothstep(0.0, 0.18, -d.y));
  }

  // Subtle horizontal atmospheric dust streaks
  float strata = vnoise(vec2(d.x * 3.8 + uTime * 0.02, d.y * 18.0));
  col += vec3(0.11, 0.07, 0.04) * strata * (1.0 - smoothstep(0.0, 0.35, abs(d.y)));

  // Mie dust forward scatter + blazing hazy Martian solar disc
  float mu = max(dot(d, normalize(uSunDir)), 0.0);
  col += vec3(1.0, 0.79, 0.55) * pow(mu, 6.0) * 0.42;
  col += vec3(1.0, 0.90, 0.72) * pow(mu, 64.0) * 0.68;
  col += vec3(1.0, 0.96, 0.88) * smoothstep(0.9985, 0.9996, mu) * 1.35;

  gl_FragColor = vec4(col, 1.0);
}
`;

const MarsAtmosphereSky: React.FC<{ tSec: number }> = ({ tSec }) => {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: MARS_SKY_VERT,
        fragmentShader: MARS_SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uSunDir: { value: new THREE.Vector3(0.42, 0.22, -0.88).normalize() },
          uTime: { value: 0 },
        },
      }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  mat.uniforms.uTime.value = tSec;
  return (
    <mesh material={mat} frustumCulled={false}>
      <sphereGeometry args={[180, 48, 32]} />
    </mesh>
  );
};

/** Layered drifting warm dust plume veil across Martian crater canyon ridges. */
const DUST_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uOpacity;
float h21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.17);
  return fract(p.x * p.y);
}
float n2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec2 p = vUv * vec2(3.6, 1.8) + vec2(uTime * 0.08, 0.0);
  float f = n2(p) * 0.55 + n2(p * 2.1 + vec2(1.7, 3.2)) * 0.30 + n2(p * 4.3 - vec2(uTime * 0.05, 0.8)) * 0.15;
  float edge = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x) * smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.38, vUv.y);
  float a = smoothstep(0.32, 0.78, f) * edge * uOpacity;
  gl_FragColor = vec4(vec3(0.84, 0.58, 0.38), a);
}
`;

const DUST_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const MarsDustPlume: React.FC<{ z: number; y: number; w: number; h: number; tSec: number; opacity: number }> = ({
  z,
  y,
  w,
  h,
  tSec,
  opacity,
}) => {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: DUST_VERT,
        fragmentShader: DUST_FRAG,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: opacity },
        },
      }),
    [opacity],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  mat.uniforms.uTime.value = tSec;
  return (
    <mesh position={[0, y, z]} material={mat}>
      <planeGeometry args={[w, h]} />
    </mesh>
  );
};

/** Photoreal Fresnel Rayleigh blue atmosphere limb shell for 3D Earth. */
const ATMOS_VERT = /* glsl */ `
varying vec3 vNormalW;
varying vec3 vViewDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewDir = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const ATMOS_FRAG = /* glsl */ `
precision highp float;
varying vec3 vNormalW;
varying vec3 vViewDir;
uniform vec3 uSunDir;
void main() {
  float rim = pow(clamp(0.72 - dot(normalize(vNormalW), normalize(vViewDir)), 0.0, 1.0), 3.4);
  float day = smoothstep(-0.35, 0.55, dot(normalize(vNormalW), normalize(uSunDir)));
  vec3 col = mix(vec3(0.08, 0.34, 0.92), vec3(0.42, 0.85, 1.0), rim);
  gl_FragColor = vec4(col * rim * (0.35 + 1.45 * day), rim * (0.28 + 0.85 * day));
}
`;

/** Multi-temperature pinpoint starfield (`2,800` stars: blue O-type, white, warm amber K-type). */
const MultiTempStarfield: React.FC<{ count?: number; radius?: number; brightMode?: boolean }> = ({
  count = 2800,
  radius = 95,
  brightMode = false,
}) => {
  const geo = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = hash1(i * 3.1 + 1);
      const v = hash1(i * 7.3 + 2);
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const r = radius + hash1(i * 11.7) * 45;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const temp = hash1(i * 19.3 + 5);
      const lum = (brightMode ? 0.52 : 0.32) + Math.pow(hash1(i * 23.1), 2.8) * 0.95;
      if (temp < 0.25) {
        col[i * 3] = 0.72 * lum;
        col[i * 3 + 1] = 0.84 * lum;
        col[i * 3 + 2] = 1.0 * lum;
      } else if (temp < 0.78) {
        col[i * 3] = 0.98 * lum;
        col[i * 3 + 1] = 0.97 * lum;
        col[i * 3 + 2] = 0.96 * lum;
      } else {
        col[i * 3] = 1.0 * lum;
        col[i * 3 + 1] = 0.82 * lum;
        col[i * 3 + 2] = 0.62 * lum;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  }, [count, radius, brightMode]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <points geometry={geo} frustumCulled={false}>
      <pointsMaterial size={0.45} vertexColors transparent opacity={0.95} depthWrite={false} sizeAttenuation />
    </points>
  );
};

/** Deep-space volumetric golden-amber & violet cosmic nebula + distant glowing galaxies dome. */
const NEBULA_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform float uTime;
uniform float uIntensity;
uniform float uWarmMix;

float h31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float n3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(h31(i + vec3(0,0,0)), h31(i + vec3(1,0,0)), f.x),
        mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x),
        mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}
float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * n3(p);
    p *= 2.07;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 d = normalize(vDir);
  vec3 col = vec3(0.008, 0.009, 0.016); // deep cosmic obsidian

  float band = exp(-pow((d.y + d.x * 0.42) * 3.1, 2.0));
  float f1 = fbm3(d * 3.2 + vec3(uTime * 0.006, 0.0, 0.0));
  float f2 = fbm3(d * 6.5 + vec3(f1 * 1.4, -uTime * 0.004, f1 * 0.9));
  float dust = smoothstep(0.32, 0.80, f1) * smoothstep(0.28, 0.82, f2);

  vec3 goldNeb = vec3(0.76, 0.46, 0.16);
  vec3 amberCore = vec3(1.0, 0.72, 0.36);
  vec3 violetNeb = vec3(0.24, 0.14, 0.42);
  vec3 indigoNeb = vec3(0.08, 0.16, 0.36);

  vec3 nebCol = mix(mix(indigoNeb, violetNeb, f1), mix(goldNeb, amberCore, f2), uWarmMix);
  col += nebCol * dust * (0.28 + 0.72 * band) * uIntensity;
  // Subtle filament glow ridges
  float ridge = pow(max(1.0 - abs(sin(f2 * 6.2831)), 0.0), 5.0) * smoothstep(0.42, 0.85, f1);
  col += mix(violetNeb * 1.4, amberCore, uWarmMix) * ridge * 0.24 * uIntensity;

  // Sparse glowing distant spiral galaxies / warm star clusters across the dome
  vec2 gUv = vec2(atan(d.z, d.x) / 6.28318 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.14159 + 0.5) * vec2(26.0, 13.0);
  vec2 gId = floor(gUv);
  vec2 gF = fract(gUv) - 0.5;
  float rSeed = h31(vec3(gId, 7.1));
  if (rSeed > 0.72 && uWarmMix > 0.25) {
    vec2 off = (vec2(h31(vec3(gId, 1.3)), h31(vec3(gId, 9.7))) - 0.5) * 0.52;
    vec2 q = gF - off;
    float ang = h31(vec3(gId, 4.4)) * 3.1415;
    vec2 rq = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * q;
    float elong = 1.0 + h31(vec3(gId, 2.2)) * 2.2;
    float gd = length(vec2(rq.x, rq.y * elong));
    float gGlow = exp(-gd * 38.0) * (0.45 + 0.75 * h31(vec3(gId, 5.5)));
    vec3 gCol = mix(vec3(1.0, 0.72, 0.42), vec3(0.68, 0.80, 1.0), h31(vec3(gId, 8.9)));
    col += gCol * gGlow * 0.78 * uIntensity;
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

const DeepSpaceNebulaDome: React.FC<{ tSec: number; warmMix: number; intensity: number; deepFieldPath?: string }> = ({
  tSec,
  warmMix,
  intensity,
  deepFieldPath,
}) => {
  const dfTex = useCachedTexture(deepFieldPath, true, 1);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: MARS_SKY_VERT,
        fragmentShader: NEBULA_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: intensity },
          uWarmMix: { value: warmMix },
        },
      }),
    [intensity, warmMix],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  mat.uniforms.uTime.value = tSec;
  return (
    <group>
      <mesh material={mat} frustumCulled={false}>
        <sphereGeometry args={[180, 48, 32]} />
      </mesh>
      {/* Authentic public-domain NASA/ESA/CSA/STScI Webb's First Deep Field backdrop plane behind stars */}
      {dfTex && warmMix > 0.3 ? (
        <mesh position={[0, 0, -48]}>
          <planeGeometry args={[76, 98]} />
          <meshBasicMaterial map={dfTex} transparent opacity={0.78} depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
      ) : null}
      <MultiTempStarfield count={2800} radius={95} brightMode={warmMix > 0.3} />
    </group>
  );
};

export interface SpaceCinema3DProps {
  shot: SpaceCinemaShotId;
  mediaBase: string;
  beatFrames: number;
  fps: number;
  camera: THREE.Camera | null;
}

/**
 * Pure-3D, Zero-Clutter Space & Mars Cinema Engine (`heroShapePreset: "space_cinema"`).
 * - Mars shots use real NASA HiRISE Jezero Crater 3D `.glb` + `2K` red laterite PBR + custom GLSL Martian sky & dust plumes.
 * - Earth shot uses real `2K` Earth day/normal/spec/lights + clouds + GLSL Fresnel blue Rayleigh atmosphere halo.
 * - JWST shot uses custom GLSL volumetric golden/violet deep-field nebula + 2,800 multi-temp stars + 474K-tri gold mirrors.
 * - Direct camera `lookAt` + wide FOV (ZERO telephoto crop, ZERO wireframe globe, ZERO filler cards).
 */
export const SpaceCinema3D: React.FC<SpaceCinema3DProps> = ({ shot, mediaBase, beatFrames, fps, camera }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const tSec = frame / Math.max(1, fps);
  const prog = Math.min(1, frame / Math.max(1, beatFrames));
  const eased = prog < 0.5 ? 2 * prog * prog : 1 - Math.pow(-2 * prog + 2, 2) / 2;

  const isMars = shot === "mars_rover" || shot === "mars_wheels" || shot === "mars_ingenuity";
  const heroGlbPath =
    shot === "mars_ingenuity"
      ? `${mediaBase}/models/nasa-3d-glb/ingenuity-mars-helicopter.glb`
      : shot === "jwst_deepfield"
        ? `${mediaBase}/models/nasa-3d-glb/james-webb-space-telescope-a.glb`
        : shot === "earth_limb"
          ? undefined
          : `${mediaBase}/models/nasa-3d-glb/mars-2020-perseverance-rover.glb`;

  const jezeroPath = isMars ? `${mediaBase}/models/mars-hirise-terrain/jezero-delta_r0c0.glb` : undefined;
  const heroLoaded = useCachedGlb(heroGlbPath);
  const jezeroLoaded = useCachedGlb(jezeroPath);

  // 2K Martian PBR foreground terrain
  const mDiff = useCachedTexture(isMars ? `${mediaBase}/pbr/mars_ground_diff_2k.jpg` : undefined, true, 12);
  const mRough = useCachedTexture(isMars ? `${mediaBase}/pbr/mars_ground_rough_2k.jpg` : undefined, false, 12);
  const mNor = useCachedTexture(isMars ? `${mediaBase}/pbr/mars_ground_nor_gl_2k.jpg` : undefined, false, 12);

  // 2K Earth photoreal maps
  const eDay = useCachedTexture(shot === "earth_limb" ? `${mediaBase}/space/earth_day_2k.jpg` : undefined, true, 1);
  const eNor = useCachedTexture(shot === "earth_limb" ? `${mediaBase}/space/earth_normal_2k.jpg` : undefined, false, 1);
  const eSpec = useCachedTexture(shot === "earth_limb" ? `${mediaBase}/space/earth_spec_2k.jpg` : undefined, false, 1);
  const eClouds = useCachedTexture(shot === "earth_limb" ? `${mediaBase}/space/earth_clouds_1k.png` : undefined, true, 1);
  const eLights = useCachedTexture(shot === "earth_limb" ? `${mediaBase}/space/earth_lights_2k.png` : undefined, true, 1);

  const heroBuilt = useMemo(() => {
    if (!heroLoaded) return null;
    const cloned = SkeletonUtils.clone(heroLoaded.scene) as THREE.Group;
    const { rotor1, rotor2 } = polishNasaMaterials(cloned);
    const box = new THREE.Box3().setFromObject(cloned);
    const sz = new THREE.Vector3();
    const ctr = new THREE.Vector3();
    box.getSize(sz);
    box.getCenter(ctr);
    const maxDim = Math.max(sz.x, sz.y, sz.z, 0.01);
    const targetSize = shot === "mars_ingenuity" ? 2.1 : shot === "jwst_deepfield" ? 2.6 : 2.55;
    const s = targetSize / maxDim;
    cloned.scale.setScalar(s);
    cloned.position.set(-ctr.x * s, shot === "jwst_deepfield" ? -ctr.y * s : -box.min.y * s, -ctr.z * s);

    let mixer: THREE.AnimationMixer | null = null;
    if (heroLoaded.animations.length > 0 && isMars) {
      mixer = new THREE.AnimationMixer(cloned);
      for (const clip of heroLoaded.animations.slice(0, 6)) {
        mixer.clipAction(clip).play();
      }
    }
    return { clone: cloned, mixer, rotor1, rotor2 };
  }, [heroLoaded, shot, isMars]);

  const jezeroClone = useMemo(() => {
    if (!jezeroLoaded) return null;
    const c = jezeroLoaded.scene.clone(true);
    const box = new THREE.Box3().setFromObject(c);
    const sz = new THREE.Vector3();
    const ctr = new THREE.Vector3();
    box.getSize(sz);
    box.getCenter(ctr);
    const s = 68 / Math.max(sz.x, sz.z, 0.01);
    c.scale.set(s, s * 2.1, s);
    c.position.set(-ctr.x * s, -box.min.y * s * 2.1 - 1.35, -ctr.z * s - 22);
    c.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.Mesh;
        m.receiveShadow = true;
        m.castShadow = false;
      }
    });
    return c;
  }, [jezeroLoaded]);

  // Foreground displaced undulating rocky Mars soil plane (flat center y=0 so wheels ground flush!)
  const marsGroundGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(54, 54, 72, 72);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const dist = Math.hypot(x, y);
      const pad = Math.min(1, Math.max(0, (dist - 3.6) / 6.0));
      const bump = (Math.sin(x * 0.24) * Math.cos(y * 0.21) * 0.95 + Math.sin(x * 0.63 + y * 0.44) * 0.28) * pad;
      pos.setZ(i, bump);
    }
    g.computeVertexNormals();
    return g;
  }, []);
  useEffect(() => () => marsGroundGeo.dispose(), [marsGroundGeo]);

  // Delicate L2 trajectory curve emerging from Earth's curved upper limb
  const l2CurveGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.35, 1.35, 0.2),
      new THREE.Vector3(0.45, 2.35, -0.5),
      new THREE.Vector3(1.55, 3.65, -1.8),
      new THREE.Vector3(2.85, 5.2, -3.5),
    ]);
    return new THREE.TubeGeometry(curve, 48, 0.014, 8, false);
  }, []);
  useEffect(() => () => l2CurveGeo.dispose(), [l2CurveGeo]);

  const atmosMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: ATMOS_VERT,
        fragmentShader: ATMOS_FRAG,
        side: THREE.BackSide,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        uniforms: {
          uSunDir: { value: new THREE.Vector3(0.68, 0.56, 0.46).normalize() },
        },
      }),
    [],
  );
  useEffect(() => () => atmosMat.dispose(), [atmosMat]);

  if (heroBuilt?.mixer) heroBuilt.mixer.setTime(tSec);
  if (heroBuilt?.rotor1) heroBuilt.rotor1.rotation.y = tSec * 30.0;
  if (heroBuilt?.rotor2) heroBuilt.rotor2.rotation.y = -tSec * 30.0;

  // Shot-exact camera framing (ZERO clipping, 9:16 & 16:9 aware!)
  let camPos: [number, number, number] = [2.2, 1.35, 6.2];
  let camTarget: [number, number, number] = [0.0, 0.85, 0.0];
  let camFov = isVertical ? 44 : 36;
  let heroRot: [number, number, number] = [0, THREE.MathUtils.degToRad(-38 + eased * 32), 0];
  let heroY = 0;

  if (shot === "mars_wheels") {
    camPos = [2.15 - eased * 0.65, 0.52 - eased * 0.08, 3.3 - eased * 0.25];
    camTarget = [0.0, 0.46, 0.0];
    camFov = isVertical ? 42 : 34;
    heroRot = [0, THREE.MathUtils.degToRad(-28 + eased * 18), 0];
  } else if (shot === "mars_ingenuity") {
    camPos = [1.4 - eased * 1.9, 1.68 - eased * 0.14, isVertical ? 6.6 : 4.8];
    camTarget = [0.0, 1.25, 0.0];
    camFov = isVertical ? 44 : 36;
    heroY = 0.88 + Math.sin(tSec * 2.1) * 0.06;
    heroRot = [Math.sin(tSec * 1.3) * 0.04, THREE.MathUtils.degToRad(-26 + eased * 54), Math.cos(tSec * 1.1) * 0.04];
  } else if (shot === "earth_limb") {
    camPos = [0.0 + eased * 0.28, 0.15 + eased * 0.2, isVertical ? 9.4 : 7.6];
    camTarget = [0.0, 0.0, 0.0];
    camFov = isVertical ? 42 : 36;
  } else if (shot === "jwst_deepfield") {
    camPos = [eased * 0.9 - 0.45, 0.65 + Math.sin(tSec * 0.45) * 0.12, isVertical ? 8.2 : 5.6];
    camTarget = [0.0, 0.08, 0.0];
    camFov = isVertical ? 46 : 38;
    // Slight forward tilt so ALL 18 gleaming 24K gold hexagonal mirrors + diamond sunshield face camera!
    heroRot = [THREE.MathUtils.degToRad(26), THREE.MathUtils.degToRad(-22 + eased * 44), THREE.MathUtils.degToRad(-8)];
    heroY = Math.sin(tSec * 0.85) * 0.08;
  }

  return (
    <group>
      <CinemaCameraRig camera={camera} pos={camPos} target={camTarget} fov={camFov} />

      {/* ===== MARS WORLD: Shots 1, 2, 3 ===== */}
      {isMars ? (
        <>
          <MarsAtmosphereSky tSec={tSec} />
          <fog attach="fog" args={["#C88B60", 9, 58]} />
          <ambientLight color="#B87A56" intensity={0.28} />
          <hemisphereLight args={["#E8BC96", "#6D3A24", 0.95]} />
          <directionalLight
            position={[9, 7, 5]}
            intensity={3.05}
            color="#FFE4BE"
            castShadow
            shadow-mapSize-width={2048}
            shadow-mapSize-height={2048}
            shadow-camera-left={-6}
            shadow-camera-right={6}
            shadow-camera-top={6}
            shadow-camera-bottom={-6}
            shadow-camera-near={0.5}
            shadow-camera-far={28}
            shadow-bias={-0.0005}
            shadow-normalBias={0.025}
          />
          <directionalLight position={[-7, 3, -8]} intensity={0.95} color="#FFD2A6" />

          {/* Foreground 2K red laterite Martian ground */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} geometry={marsGroundGeo} receiveShadow>
            <meshPhysicalMaterial
              color={mDiff ? "#E5AE8A" : "#B56A45"}
              map={mDiff || undefined}
              roughnessMap={mRough || undefined}
              normalMap={mNor || undefined}
              normalScale={mNor ? new THREE.Vector2(1.5, 1.5) : undefined}
              roughness={0.94}
              metalness={0.0}
              envMapIntensity={0.4}
            />
          </mesh>

          {/* Real NASA HiRISE Jezero Crater 3D satellite elevation ridges */}
          {jezeroClone ? <primitive object={jezeroClone} /> : null}

          {/* Drifting warm Martian dust plumes across crater ridge */}
          <MarsDustPlume z={-11} y={2.4} w={34} h={7} tSec={tSec} opacity={0.32} />
          <MarsDustPlume z={-20} y={3.8} w={48} h={10} tSec={tSec * 0.7 + 4.2} opacity={0.28} />

          {heroBuilt ? (
            <group position={[0, heroY, 0]} rotation={heroRot}>
              <primitive object={heroBuilt.clone} />
            </group>
          ) : null}
        </>
      ) : null}

      {/* ===== PHOTOREAL 3D EARTH LIMB: Shot 4 ===== */}
      {shot === "earth_limb" ? (
        <>
          <DeepSpaceNebulaDome tSec={tSec} warmMix={0.08} intensity={0.42} />
          <ambientLight color="#1B2A4A" intensity={0.14} />
          <directionalLight position={[11, 9, 8]} intensity={3.2} color="#FFF8EC" />
          <group position={[isVertical ? -1.85 : -2.6, isVertical ? -2.95 : -2.55, 0.0]} rotation={[0.24, THREE.MathUtils.degToRad(-118 + eased * 14), -0.18]}>
            {/* Earth surface (2K continents + normal + specular ocean glint + night city lights) */}
            <mesh>
              <sphereGeometry args={[4.4, 96, 96]} />
              <meshPhysicalMaterial
                color={eDay ? "#FFFFFF" : "#1E5B9A"}
                map={eDay || undefined}
                normalMap={eNor || undefined}
                normalScale={new THREE.Vector2(0.85, 0.85)}
                roughnessMap={eSpec || undefined}
                roughness={0.62}
                metalness={0.0}
                emissiveMap={eLights || undefined}
                emissive={new THREE.Color("#FFD080")}
                emissiveIntensity={0.45}
                envMapIntensity={0.35}
              />
            </mesh>
            {/* Spinning translucent cloud layer */}
            {eClouds ? (
              <mesh rotation={[0, tSec * 0.015, 0]}>
                <sphereGeometry args={[4.455, 72, 72]} />
                <meshStandardMaterial map={eClouds} transparent opacity={0.86} depthWrite={false} roughness={0.95} metalness={0.0} />
              </mesh>
            ) : null}
            {/* Glowing curved Rayleigh blue atmospheric rim halo */}
            <mesh material={atmosMat}>
              <sphereGeometry args={[4.76, 72, 72]} />
            </mesh>
          </group>
          {/* Razor-thin delicate glowing L2 arc curving off Earth into deep space */}
          <mesh geometry={l2CurveGeo}>
            <meshBasicMaterial color="#CBEAFE" transparent opacity={0.58} />
          </mesh>
        </>
      ) : null}

      {/* ===== JAMES WEBB IN GOLDEN/VIOLET DEEP-FIELD NEBULA: Shot 5 ===== */}
      {shot === "jwst_deepfield" ? (
        <>
          <DeepSpaceNebulaDome
            tSec={tSec}
            warmMix={0.78}
            intensity={1.15}
            deepFieldPath={`${mediaBase}/space/jwst_deepfield.jpg`}
          />
          <ambientLight color="#382A48" intensity={0.28} />
          <directionalLight position={[6, 8, 9]} intensity={3.1} color="#FFF1D4" />
          <directionalLight position={[-7, -3, 5]} intensity={1.15} color="#A7C5FF" />
          <directionalLight position={[0, 4, -8]} intensity={1.45} color="#FFBE6B" />
          {heroBuilt ? (
            <group position={[0, heroY, 0]} rotation={heroRot}>
              <primitive object={heroBuilt.clone} />
            </group>
          ) : null}
        </>
      ) : null}
    </group>
  );
};
