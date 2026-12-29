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

interface CachedTexState {
  tex: THREE.Texture | null;
  ready: boolean;
}

function useCachedTexture(relPath: string | undefined, isColor: boolean, repeat = 1): CachedTexState {
  const [state, setState] = useState<CachedTexState>(() => {
    if (!relPath) return { tex: null, ready: true };
    const hit = _scTexCache.get(`${relPath}|${repeat}`);
    return hit ? { tex: hit, ready: true } : { tex: null, ready: false };
  });

  useEffect(() => {
    if (!relPath) {
      setState({ tex: null, ready: true });
      return;
    }
    const key = `${relPath}|${repeat}`;
    const cached = _scTexCache.get(key);
    if (cached) {
      setState({ tex: cached, ready: true });
      return;
    }
    setState({ tex: null, ready: false });
    let cancelled = false;
    let released = false;
    const handle = delayRender(`SpaceCinema tex: ${relPath}`, { timeoutInMilliseconds: 120000 });
    const release = () => {
      if (!released) {
        released = true;
        continueRender(handle);
      }
    };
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
      if (!cancelled) {
        setState({ tex: t, ready: true });
        requestAnimationFrame(() => requestAnimationFrame(release)); // bug-hunter-ignore: Remotion delayRender GPU flush
      } else {
        release();
      }
    });
    return () => {
      cancelled = true;
      release();
    };
  }, [relPath, isColor, repeat]);

  return state;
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
      if (!cancelled && entry) {
        setLoaded(entry);
        requestAnimationFrame(() => requestAnimationFrame(() => continueRender(handle))); // bug-hunter-ignore: Remotion delayRender GPU flush
      } else {
        continueRender(handle);
      }
    });
    return () => {
      cancelled = true;
      continueRender(handle);
    };
  }, [glbPath]);

  return loaded;
}

/** Deterministic PRNG for multi-temperature starfields & rocky Martian scatter. */
function hash1(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/** Build a smooth circular optical star sprite texture so points NEVER render as white squares. */
function makeStarSpriteTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0.0, "rgba(255,255,255,1.0)");
  g.addColorStop(0.18, "rgba(255,255,255,0.92)");
  g.addColorStop(0.42, "rgba(220,235,255,0.28)");
  g.addColorStop(1.0, "rgba(0,0,0,0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  return t;
}

/** Exact deterministic camera rig — overrides any R3F default or lensCombo zoom! */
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
    camera.far = 700;
  }
  camera.lookAt(target[0], target[1], target[2]);
  camera.updateMatrixWorld(true);
  return null;
};

/** Restore physical metals, warm Martian balance & molten 24K beryllium-gold JWST mirrors. */
function polishNasaMaterials(
  root: THREE.Object3D,
  isMars: boolean,
): { rotor1: THREE.Object3D | null; rotor2: THREE.Object3D | null; mirrorYawRad: number | null } {
  let rotor1: THREE.Object3D | null = null;
  let rotor2: THREE.Object3D | null = null;
  const mirrorBox = new THREE.Box3();
  const omniBox = new THREE.Box3();
  let hasMirror = false;
  let hasOmni = false;
  const tmpBox = new THREE.Box3();

  root.updateMatrixWorld(true);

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

      // Track primary 18-hex mirror vs floating secondary mirror so forward vector = (omni - primary) 100% unambiguously!
      if (mn.includes("mirror_blinn") && !mn.includes("omni")) {
        tmpBox.setFromObject(mesh);
        mirrorBox.union(tmpBox);
        hasMirror = true;
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: new THREE.Color("#FFD54A"),
          emissive: new THREE.Color("#B87600"),
          emissiveIntensity: 0.52,
          metalness: 0.92,
          roughness: 0.24,
          clearcoat: 0.75,
          clearcoatRoughness: 0.1,
          envMapIntensity: 2.3,
          side: THREE.DoubleSide,
        });
      }
      if (mn.includes("omnimirror")) {
        tmpBox.setFromObject(mesh);
        omniBox.union(tmpBox);
        hasOmni = true;
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: new THREE.Color("#E2C675"),
          metalness: 1.0,
          roughness: 0.14,
          envMapIntensity: 2.0,
          side: THREE.DoubleSide,
        });
      }
      if (mn.includes("shld_silv") || mn.includes("silver_mli") || mn.includes("smli")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: new THREE.Color("#C7C5D8"),
          metalness: 1.0,
          roughness: 0.24,
          envMapIntensity: 1.25,
          side: THREE.DoubleSide,
        });
      }
      if (mn.includes("pinkmli")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: new THREE.Color("#C989A6"),
          metalness: 1.0,
          roughness: 0.26,
          envMapIntensity: 1.3,
          side: THREE.DoubleSide,
        });
      }
      if (mn.includes("edge_gold") || mn.includes("bronze")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: m.color && m.color.getHex() > 0x202020 ? m.color.clone() : new THREE.Color("#D8A64A"),
          metalness: 1.0,
          roughness: 0.22,
          envMapIntensity: isMars ? 0.55 : 1.55,
        });
      }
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
          envMapIntensity: isMars ? 0.55 : 1.4,
          side: THREE.DoubleSide,
        });
      }
      if (mn.includes("prop_alum") || mn.includes("mboom_alu") || mn.includes("aluminum")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: isMars ? new THREE.Color("#CFC4B8") : new THREE.Color("#CED8E3"),
          metalness: isMars ? 0.85 : 1.0,
          roughness: isMars ? 0.34 : 0.22,
          envMapIntensity: isMars ? 0.55 : 1.4,
        });
      }
      if (mn.includes("gunmetal")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: m.color ? m.color.clone() : new THREE.Color("#525B69"),
          metalness: isMars ? 0.8 : 1.0,
          roughness: 0.36,
          envMapIntensity: isMars ? 0.48 : 1.2,
        });
      }
      if (isMars && "envMapIntensity" in m) {
        m.envMapIntensity = 0.35;
      }
      return raw;
    });
    mesh.material = Array.isArray(mesh.material) ? out : out[0];
  });

  // Compute exact yaw so JWST's 18-hex primary mirror faces straight toward +Z camera!
  let mirrorYawRad: number | null = null;
  if (hasMirror && hasOmni) {
    const mc = new THREE.Vector3();
    const oc = new THREE.Vector3();
    mirrorBox.getCenter(mc);
    omniBox.getCenter(oc);
    const fwd = oc.sub(mc);
    if (fwd.x * fwd.x + fwd.z * fwd.z > 1e-4) {
      mirrorYawRad = -Math.atan2(fwd.x, fwd.z);
    }
  }
  return { rotor1, rotor2, mirrorYawRad };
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
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  vec3 d = normalize(vDir);
  float up = clamp(d.y, 0.0, 1.0);

  vec3 zenith = vec3(0.42, 0.24, 0.14);      // warm dusty burnt-ochre upper Martian sky
  vec3 midSky = vec3(0.76, 0.49, 0.30);      // golden butterscotch
  vec3 horizon = vec3(0.95, 0.72, 0.50);     // blazing sunlit apricot horizon
  vec3 groundCol = vec3(0.40, 0.18, 0.10);   // iron-oxide ground fill

  vec3 col = mix(midSky, zenith, pow(up, 0.62));
  col = mix(horizon, col, smoothstep(0.0, 0.30, up));
  if (d.y < 0.0) {
    col = mix(horizon, groundCol, smoothstep(0.0, 0.16, -d.y));
  }

  float strata = vnoise(vec2(d.x * 3.8 + uTime * 0.02, d.y * 18.0));
  col += vec3(0.10, 0.06, 0.03) * strata * (1.0 - smoothstep(0.0, 0.35, abs(d.y)));

  float mu = max(dot(d, normalize(uSunDir)), 0.0);
  col += vec3(1.0, 0.78, 0.52) * pow(mu, 5.0) * 0.45;
  col += vec3(1.0, 0.90, 0.70) * pow(mu, 52.0) * 0.72;
  col += vec3(1.0, 0.97, 0.90) * smoothstep(0.9983, 0.9995, mu) * 1.45;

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
          uSunDir: { value: new THREE.Vector3(0.38, 0.24, -0.89).normalize() },
          uTime: { value: 0 },
        },
      }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  mat.uniforms.uTime.value = tSec;
  return (
    <mesh material={mat} frustumCulled={false}>
      <sphereGeometry args={[260, 48, 32]} />
    </mesh>
  );
};

/** Layered drifting warm dust plume veil across Martian crater canyon ridges. */
const DUST_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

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
  vec2 p = vUv * vec2(3.8, 1.9) + vec2(uTime * 0.08, 0.0);
  float f = n2(p) * 0.55 + n2(p * 2.1 + vec2(1.7, 3.2)) * 0.30 + n2(p * 4.3 - vec2(uTime * 0.05, 0.8)) * 0.15;
  float edge = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x) * smoothstep(0.0, 0.32, vUv.y) * smoothstep(1.0, 0.36, vUv.y);
  float a = smoothstep(0.32, 0.76, f) * edge * uOpacity;
  gl_FragColor = vec4(vec3(0.86, 0.56, 0.35), a);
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

/** Grounded curved distant Martian Jezero Crater canyon mesa range (zero floating edges, zero cave ceiling!). */
const MarsCanyonHorizon: React.FC<{ diffMap: THREE.Texture | null; norMap: THREE.Texture | null }> = ({ diffMap, norMap }) => {
  const { nearGeo, farGeo } = useMemo(() => {
    const buildRidge = (radius: number, baseH: number, amp: number, seed: number, segs: number) => {
      const g = new THREE.PlaneGeometry(radius * 2.35, 36, segs, 14);
      const pos = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const t = x / (radius * 1.175); // -1 .. +1
        const ang = t * 1.12;
        const cx = Math.sin(ang) * radius;
        const cz = -Math.cos(ang) * radius;
        const row01 = (y + 18) / 36; // 0 = buried bottom, 1 = ridge crest
        const ridgeProfile =
          Math.sin(t * 4.3 + seed) * 0.42 +
          Math.sin(t * 9.7 - seed * 1.4) * 0.28 +
          Math.cos(t * 17.3 + seed * 0.7) * 0.16 +
          Math.sin(t * 29.1 + seed * 2.1) * 0.08;
        // Flat-topped desert mesa plateau clamping
        const mesa = Math.max(-0.55, Math.min(0.68, ridgeProfile));
        const crestY = baseH + (mesa + 0.55) * amp;
        const finalY = -6.0 + row01 * (crestY + 6.0);
        // Slight outward slope from base -> crest for natural canyon wall shading
        const slopePush = (1 - row01) * 14.0;
        pos.setXYZ(i, cx - Math.sin(ang) * slopePush, finalY, cz + Math.cos(ang) * slopePush);
      }
      g.computeVertexNormals();
      return g;
    };
    return {
      nearGeo: buildRidge(68, 7.5, 11.5, 0.8, 96),
      farGeo: buildRidge(108, 12.5, 17.0, 2.7, 96),
    };
  }, []);
  useEffect(() => () => {
    nearGeo.dispose();
    farGeo.dispose();
  }, [nearGeo, farGeo]);

  const k = `${!!diffMap}-${!!norMap}`;
  return (
    <group>
      <mesh geometry={nearGeo} receiveShadow>
        <meshStandardMaterial
          key={`near-${k}`}
          color="#BA633A"
          map={diffMap || undefined}
          normalMap={norMap || undefined}
          roughness={0.96}
          metalness={0.0}
          envMapIntensity={0.14}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh geometry={farGeo}>
        <meshStandardMaterial
          key={`far-${!!diffMap}`}
          color="#A65532"
          map={diffMap || undefined}
          roughness={0.98}
          metalness={0.0}
          envMapIntensity={0.1}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
};

/** Scatter deterministic rounded Martian basalt & iron-oxide boulders flush into soil outside rover clearance. */
const MarsRocksScatter: React.FC<{ diffMap: THREE.Texture | null; norMap: THREE.Texture | null }> = ({ diffMap, norMap }) => {
  const rocks = useMemo(() => {
    const items: Array<{ pos: [number, number, number]; rot: [number, number, number]; scale: [number, number, number]; dark: boolean; geoIdx: number }> = [];
    for (let i = 0; i < 40; i++) {
      const ang = hash1(i * 13.7 + 2.1) * Math.PI * 2;
      const dist = 3.5 + hash1(i * 7.3 + 4.4) * 26.0;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist - 4.0;
      // Keep rover belly & camera lane completely clear!
      if (Math.hypot(x, z) < 3.4) continue;
      if (z > 1.8 && Math.abs(x) < 3.8) continue;
      const sz = 0.09 + Math.pow(hash1(i * 19.1 + 1.3), 1.9) * 0.65;
      items.push({
        pos: [x, sz * 0.16, z],
        rot: [hash1(i * 3.3) * 0.4, hash1(i * 5.7) * Math.PI * 2, hash1(i * 9.1) * 0.4],
        scale: [sz * (0.95 + hash1(i * 2.1) * 0.75), sz * (0.42 + hash1(i * 4.3) * 0.38), sz * (0.88 + hash1(i * 6.9) * 0.65)],
        dark: hash1(i * 11.3) > 0.72,
        geoIdx: i % 3,
      });
    }
    return items;
  }, []);

  const geos = useMemo(() => {
    return [0, 1, 2].map((seed) => {
      const g = new THREE.IcosahedronGeometry(1, 2);
      const pos = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const n = Math.sin(vx * 3.1 + seed * 1.7) * Math.cos(vy * 2.7 - seed) * Math.sin(vz * 3.5 + seed * 2.3);
        const k = 0.86 + n * 0.19;
        pos.setXYZ(i, vx * k, vy * (vy < 0 ? 0.55 * k : k), vz * k);
      }
      g.computeVertexNormals();
      return g;
    });
  }, []);
  useEffect(() => () => geos.forEach((g) => g.dispose()), [geos]);

  const matKey = `rock-${!!diffMap}-${!!norMap}`;
  return (
    <group>
      {rocks.map((r, idx) => (
        <mesh key={idx} geometry={geos[r.geoIdx]} position={r.pos} rotation={r.rot} scale={r.scale} castShadow receiveShadow>
          <meshStandardMaterial
            key={matKey}
            color={r.dark ? "#5E392B" : "#B8663D"}
            map={diffMap || undefined}
            normalMap={norMap || undefined}
            roughness={0.95}
            metalness={0.0}
            envMapIntensity={0.14}
          />
        </mesh>
      ))}
    </group>
  );
};

/** Photoreal custom GLSL Earth sphere (exact sapphire oceans, continents, clouds, ocean sun-glint, night cities, Rayleigh rim). */
const EARTH_SURF_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vViewDir;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewDir = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const EARTH_SURF_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vViewDir;
uniform sampler2D uDayMap;
uniform sampler2D uSpecMap;
uniform sampler2D uLightsMap;
uniform sampler2D uCloudMap;
uniform vec3 uSunDir;
uniform float uCloudShift;
uniform float uHasDay;
uniform float uHasSpec;
uniform float uHasLights;
uniform float uHasClouds;

void main() {
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(vViewDir);
  vec3 L = normalize(uSunDir);
  float ndl = dot(N, L);
  float day = smoothstep(-0.14, 0.24, ndl);
  float lit = max(ndl, 0.0);

  vec3 dayCol = uHasDay > 0.5 ? texture2D(uDayMap, vUv).rgb : vec3(0.05, 0.20, 0.45);
  // Subtle deep sapphire enhancement on blue oceans so Blue Marble pops cleanly under AgX
  float oceanMask = uHasSpec > 0.5 ? texture2D(uSpecMap, vUv).r : 0.6;
  vec3 oceanDeep = vec3(0.03, 0.14, 0.34);
  dayCol = mix(dayCol * 1.15, mix(oceanDeep, dayCol * vec3(0.82, 1.08, 1.48), 0.72), oceanMask * 0.65);

  // Swirling clouds rotated slightly relative to surface (earth_clouds_1k.png stores exact alpha mask in .a)
  float cloud = 0.0;
  if (uHasClouds > 0.5) {
    vec2 cUv = vec2(fract(vUv.x + uCloudShift), vUv.y);
    cloud = clamp(texture2D(uCloudMap, cUv).a * 1.15, 0.0, 1.0);
  }
  vec3 litSurface = dayCol * (0.04 + 1.45 * lit);
  // Sun-glint Blinn-Phong specular strictly on open oceans (NOT continents or thick clouds)
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 42.0) * oceanMask * (1.0 - cloud * 0.85) * day;
  litSurface += vec3(0.88, 0.94, 1.0) * spec * 0.82;

  // Clouds brightly sunlit on day side, faint blue twilight near terminator
  vec3 cloudCol = vec3(0.95, 0.97, 1.0) * (0.03 + 1.38 * lit);
  vec3 surfWithClouds = mix(litSurface, cloudCol, cloud * 0.82 * smoothstep(-0.22, 0.15, ndl));

  // Crisp night-side warm golden city lights (threshold kills purple background completely!)
  vec3 nightCities = vec3(0.0);
  if (uHasLights > 0.5) {
    vec3 lc = texture2D(uLightsMap, vUv).rgb;
    float lum = max(lc.r, max(lc.g, lc.b));
    float mask = smoothstep(0.18, 0.62, lum);
    nightCities = vec3(1.0, 0.78, 0.42) * mask * (1.0 - smoothstep(-0.18, 0.08, ndl)) * (1.0 - cloud * 0.45) * 0.95;
  }

  // Tight inner Fresnel Rayleigh blue scattering across curved limb
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.6);
  vec3 rimCol = mix(vec3(0.10, 0.40, 0.96), vec3(0.50, 0.84, 1.0), fres);
  vec3 finalCol = surfWithClouds + nightCities + rimCol * fres * (0.14 + 0.92 * smoothstep(-0.25, 0.45, ndl));

  gl_FragColor = vec4(finalCol, 1.0);
}
`;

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
  float rim = pow(clamp(0.64 - dot(normalize(vNormalW), normalize(vViewDir)), 0.0, 1.0), 4.8);
  float day = smoothstep(-0.28, 0.45, dot(normalize(vNormalW), normalize(uSunDir)));
  vec3 col = mix(vec3(0.08, 0.36, 0.96), vec3(0.52, 0.88, 1.0), rim);
  gl_FragColor = vec4(col * rim * (0.18 + 1.55 * day), rim * (0.20 + 0.88 * day));
}
`;

/** Multi-temperature circular optical pinpoint starfield (ZERO square pixels!). */
const MultiTempStarfield: React.FC<{ count?: number; radius?: number; brightMode?: boolean }> = ({
  count = 2600,
  radius = 95,
  brightMode = false,
}) => {
  const starTex = useMemo(() => makeStarSpriteTexture(), []);
  useEffect(() => () => starTex?.dispose(), [starTex]);

  const geo = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = hash1(i * 3.1 + 1);
      const v = hash1(i * 7.3 + 2);
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const r = radius + hash1(i * 11.7) * 55;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const temp = hash1(i * 19.3 + 5);
      const lum = (brightMode ? 0.45 : 0.28) + Math.pow(hash1(i * 23.1), 3.4) * 0.95;
      if (temp < 0.26) {
        col[i * 3] = 0.72 * lum;
        col[i * 3 + 1] = 0.85 * lum;
        col[i * 3 + 2] = 1.0 * lum;
      } else if (temp < 0.78) {
        col[i * 3] = 0.98 * lum;
        col[i * 3 + 1] = 0.97 * lum;
        col[i * 3 + 2] = 0.95 * lum;
      } else {
        col[i * 3] = 1.0 * lum;
        col[i * 3 + 1] = 0.80 * lum;
        col[i * 3 + 2] = 0.58 * lum;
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
      <pointsMaterial
        size={brightMode ? 1.15 : 0.88}
        map={starTex || undefined}
        vertexColors
        transparent
        opacity={0.95}
        alphaTest={0.01}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
};

/** Subtle fading delicate L2 trajectory arc shader (zero hard grey stick!). */
const ARC_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const ARC_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uProgress;
void main() {
  float fadeEnds = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.72, vUv.x);
  float head = smoothstep(uProgress + 0.04, uProgress - 0.02, vUv.x);
  float dash = smoothstep(0.35, 0.55, fract(vUv.x * 22.0));
  float a = fadeEnds * head * (0.28 + 0.72 * dash) * 0.62;
  gl_FragColor = vec4(0.68, 0.88, 1.0, a);
}
`;

/** Deep-space volumetric golden-amber & violet cosmic nebula dome + softened Webb's First Deep Field. */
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
  vec3 col = vec3(0.005, 0.006, 0.012);

  float band = exp(-pow((d.y + d.x * 0.42) * 3.0, 2.0));
  float f1 = fbm3(d * 3.0 + vec3(uTime * 0.006, 0.0, 0.0));
  float f2 = fbm3(d * 6.2 + vec3(f1 * 1.4, -uTime * 0.004, f1 * 0.9));
  float dust = smoothstep(0.32, 0.80, f1) * smoothstep(0.28, 0.82, f2);

  vec3 goldNeb = vec3(0.72, 0.42, 0.14);
  vec3 amberCore = vec3(0.95, 0.66, 0.30);
  vec3 violetNeb = vec3(0.20, 0.12, 0.36);
  vec3 indigoNeb = vec3(0.05, 0.11, 0.26);

  vec3 nebCol = mix(mix(indigoNeb, violetNeb, f1), mix(goldNeb, amberCore, f2), uWarmMix);
  col += nebCol * dust * (0.25 + 0.75 * band) * uIntensity;
  float ridge = pow(max(1.0 - abs(sin(f2 * 6.2831)), 0.0), 5.0) * smoothstep(0.42, 0.85, f1);
  col += mix(violetNeb * 1.3, amberCore, uWarmMix) * ridge * 0.22 * uIntensity;

  gl_FragColor = vec4(col, 1.0);
}
`;

const DeepSpaceNebulaDome: React.FC<{ tSec: number; warmMix: number; intensity: number; deepFieldPath?: string }> = ({
  tSec,
  warmMix,
  intensity,
  deepFieldPath,
}) => {
  const { tex: dfTex } = useCachedTexture(deepFieldPath, true, 1);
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
        <sphereGeometry args={[260, 48, 32]} />
      </mesh>
      {/* Authentic NASA/ESA/CSA/STScI Webb's First Deep Field — shifted off-center so giant diffraction star stays off JWST! */}
      {dfTex && warmMix > 0.3 ? (
        <mesh position={[38, 28, -68]}>
          <planeGeometry args={[175, 180]} />
          <meshBasicMaterial key="df-ok" map={dfTex} color="#E6C9A8" transparent opacity={0.56} depthWrite={false} />
        </mesh>
      ) : null}
      <MultiTempStarfield count={2600} radius={95} brightMode={warmMix > 0.3} />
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

  const heroLoaded = useCachedGlb(heroGlbPath);

  // 2K Martian PBR foreground terrain (repeat=38 keeps pebbles crisp across 260m plain)
  const mDiffS = useCachedTexture(isMars ? `${mediaBase}/pbr/mars_ground_diff_2k.jpg` : undefined, true, 38);
  const mRoughS = useCachedTexture(isMars ? `${mediaBase}/pbr/mars_ground_rough_2k.jpg` : undefined, false, 38);
  const mNorS = useCachedTexture(isMars ? `${mediaBase}/pbr/mars_ground_nor_gl_2k.jpg` : undefined, false, 38);
  const mDiff = mDiffS.tex;
  const mRough = mRoughS.tex;
  const mNor = mNorS.tex;
  const marsMapsReady = !isMars || (mDiffS.ready && mRoughS.ready && mNorS.ready);

  // 2K Earth photoreal maps
  const eDayS = useCachedTexture(shot === "earth_limb" ? `${mediaBase}/space/earth_day_2k.jpg` : undefined, true, 1);
  const eSpecS = useCachedTexture(shot === "earth_limb" ? `${mediaBase}/space/earth_spec_2k.jpg` : undefined, false, 1);
  const eCloudsS = useCachedTexture(shot === "earth_limb" ? `${mediaBase}/space/earth_clouds_1k.png` : undefined, true, 1);
  const eLightsS = useCachedTexture(shot === "earth_limb" ? `${mediaBase}/space/earth_lights_2k.png` : undefined, true, 1);
  const eDay = eDayS.tex;
  const eSpec = eSpecS.tex;
  const eClouds = eCloudsS.tex;
  const eLights = eLightsS.tex;
  const earthMapsReady = shot !== "earth_limb" || (eDayS.ready && eSpecS.ready && eCloudsS.ready && eLightsS.ready);

  const heroBuilt = useMemo(() => {
    if (!heroLoaded) return null;
    const cloned = SkeletonUtils.clone(heroLoaded.scene) as THREE.Group;
    const { rotor1, rotor2, mirrorYawRad } = polishNasaMaterials(cloned, isMars);
    const box = new THREE.Box3().setFromObject(cloned);
    const sz = new THREE.Vector3();
    const ctr = new THREE.Vector3();
    box.getSize(sz);
    box.getCenter(ctr);
    const maxDim = Math.max(sz.x, sz.y, sz.z, 0.01);
    const targetSize = shot === "mars_ingenuity" ? 2.15 : shot === "jwst_deepfield" ? 3.05 : 2.75;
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
    const r1BaseQ = rotor1 ? (rotor1 as THREE.Object3D).quaternion.clone() : null;
    const r2BaseQ = rotor2 ? (rotor2 as THREE.Object3D).quaternion.clone() : null;
    return { clone: cloned, mixer, rotor1, rotor2, r1BaseQ, r2BaseQ, mirrorYawRad };
  }, [heroLoaded, shot, isMars]);

  // Distant Mars canyon mesas are rendered by MarsCanyonHorizon (zero inverted skirt / floating roof!)

  // Wide 260x260m displaced undulating rocky Mars soil plane (reaches past horizon — zero sky gap!)
  const marsGroundGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(260, 260, 96, 96);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const dist = Math.hypot(x, y);
      const pad = Math.min(1, Math.max(0, (dist - 5.0) / 12.0));
      const bump = (Math.sin(x * 0.14) * Math.cos(y * 0.13) * 1.15 + Math.sin(x * 0.42 + y * 0.34) * 0.32) * pad;
      pos.setZ(i, bump);
    }
    g.computeVertexNormals();
    return g;
  }, []);
  useEffect(() => () => marsGroundGeo.dispose(), [marsGroundGeo]);

  // Custom Earth GLSL surface shader (guarantees sapphire oceans & zero beige washout!)
  const earthMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: EARTH_SURF_VERT,
        fragmentShader: EARTH_SURF_FRAG,
        uniforms: {
          uDayMap: { value: eDay },
          uSpecMap: { value: eSpec },
          uLightsMap: { value: eLights },
          uCloudMap: { value: eClouds },
          uSunDir: { value: new THREE.Vector3(0.62, 0.52, 0.58).normalize() },
          uCloudShift: { value: 0 },
          uHasDay: { value: eDay ? 1 : 0 },
          uHasSpec: { value: eSpec ? 1 : 0 },
          uHasLights: { value: eLights ? 1 : 0 },
          uHasClouds: { value: eClouds ? 1 : 0 },
        },
      }),
    [eDay, eSpec, eLights, eClouds],
  );
  useEffect(() => () => earthMat.dispose(), [earthMat]);
  earthMat.uniforms.uCloudShift.value = tSec * 0.008;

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
          uSunDir: { value: new THREE.Vector3(0.62, 0.52, 0.58).normalize() },
        },
      }),
    [],
  );
  useEffect(() => () => atmosMat.dispose(), [atmosMat]);

  // Delicate tapering dashed L2 trajectory arc emerging smoothly off Earth's bright curved limb
  const l2CurveGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.32, 1.38, 0.35),
      new THREE.Vector3(0.42, 2.35, -0.25),
      new THREE.Vector3(1.38, 3.62, -1.2),
      new THREE.Vector3(2.45, 5.15, -2.5),
    ]);
    return new THREE.TubeGeometry(curve, 56, 0.009, 6, false);
  }, []);
  useEffect(() => () => l2CurveGeo.dispose(), [l2CurveGeo]);

  const l2ArcMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: ARC_VERT,
        fragmentShader: ARC_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uProgress: { value: 0 } },
      }),
    [],
  );
  useEffect(() => () => l2ArcMat.dispose(), [l2ArcMat]);
  l2ArcMat.uniforms.uProgress.value = Math.min(1, eased * 1.15);

  if (heroBuilt?.mixer) heroBuilt.mixer.setTime(tSec);
  // Ingenuity bus node is rotated +90deg around Z so its horizontal coaxial rotor spin axis is LOCAL +X in bus space!
  if (heroBuilt?.rotor1 && heroBuilt.r1BaseQ) {
    const qSpin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tSec * 28.0);
    heroBuilt.rotor1.quaternion.copy(heroBuilt.r1BaseQ).premultiply(qSpin);
  }
  if (heroBuilt?.rotor2 && heroBuilt.r2BaseQ) {
    const qSpin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -tSec * 28.0);
    heroBuilt.rotor2.quaternion.copy(heroBuilt.r2BaseQ).premultiply(qSpin);
  }

  // Shot-exact camera framing (ZERO clipping, uncropped heroes!)
  let camPos: [number, number, number] = [2.9, 1.36, 6.7];
  let camTarget: [number, number, number] = [0.0, 0.96, 0.0];
  let camFov = isVertical ? 46 : 38;
  let heroRot: [number, number, number] = [0, THREE.MathUtils.degToRad(-34 + eased * 28), 0];
  let heroY = 0;

  if (shot === "mars_wheels") {
    camPos = [3.6 - eased * 0.5, 0.66 - eased * 0.06, 5.45 - eased * 0.25];
    camTarget = [-0.08, 0.6, 0.0];
    camFov = isVertical ? 46 : 38;
    heroRot = [0, THREE.MathUtils.degToRad(-28 + eased * 18), 0];
  } else if (shot === "mars_ingenuity") {
    camPos = [1.85 - eased * 1.8, 1.56 - eased * 0.14, isVertical ? 6.4 : 4.9];
    camTarget = [0.0, 1.15, 0.0];
    camFov = isVertical ? 46 : 38;
    heroY = 0.72 + Math.sin(tSec * 2.1) * 0.06;
    heroRot = [Math.sin(tSec * 1.3) * 0.04, THREE.MathUtils.degToRad(-24 + eased * 48), Math.cos(tSec * 1.1) * 0.04];
  } else if (shot === "earth_limb") {
    camPos = [0.0 + eased * 0.22, 0.18 + eased * 0.16, isVertical ? 9.8 : 7.8];
    camTarget = [0.0, 0.0, 0.0];
    camFov = isVertical ? 42 : 36;
  } else if (shot === "jwst_deepfield") {
    camPos = [eased * 0.7 - 0.35, 0.65 + Math.sin(tSec * 0.45) * 0.1, isVertical ? 8.2 : 5.8];
    camTarget = [0.0, 0.12, 0.0];
    // +Math.PI flips from the aft solar backplane straight onto ALL 18 gleaming 24K gold hexagonal mirrors!
    const baseYaw = (heroBuilt?.mirrorYawRad ?? THREE.MathUtils.degToRad(-112)) + Math.PI;
    heroRot = [THREE.MathUtils.degToRad(14), baseYaw + THREE.MathUtils.degToRad(10 + eased * 24), THREE.MathUtils.degToRad(-4)];
    camFov = isVertical ? 46 : 38;
    heroY = Math.sin(tSec * 0.85) * 0.08;
  }

  return (
    <group>
      <CinemaCameraRig camera={camera} pos={camPos} target={camTarget} fov={camFov} />

      {/* ===== MARS WORLD: Shots 1, 2, 3 ===== */}
      {isMars ? (
        <>
          <MarsAtmosphereSky tSec={tSec} />
          <fog attach="fog" args={["#CC7E50", 16, 118]} />
          <ambientLight color="#B36B44" intensity={0.34} />
          <hemisphereLight args={["#F0BA8E", "#6E331A", 0.92]} />
          <directionalLight
            position={[9, 6.2, 5.5]}
            intensity={3.55}
            color="#FFD5A3"
            castShadow
            shadow-mapSize-width={2048}
            shadow-mapSize-height={2048}
            shadow-camera-left={-7}
            shadow-camera-right={7}
            shadow-camera-top={7}
            shadow-camera-bottom={-7}
            shadow-camera-near={0.5}
            shadow-camera-far={30}
            shadow-bias={-0.0005}
            shadow-normalBias={0.025}
          />
          <directionalLight position={[-7, 3, -8]} intensity={1.05} color="#FFC28E" />

          {/* Foreground 2K red laterite Martian ground (mount only after ALL PBR maps settle so parallel tabs compile identically!) */}
          {marsMapsReady ? (
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} geometry={marsGroundGeo} receiveShadow>
              <meshPhysicalMaterial
                key={`mg-${!!mDiff}-${!!mRough}-${!!mNor}`}
                color={mDiff ? "#DB8A5E" : "#B56A45"}
                map={mDiff || undefined}
                roughnessMap={mRough || undefined}
                normalMap={mNor || undefined}
                normalScale={mNor ? new THREE.Vector2(2.2, 2.2) : undefined}
                roughness={0.95}
                metalness={0.0}
                envMapIntensity={0.14}
              />
            </mesh>
          ) : null}

          {/* Subtle rover wheel tread ruts leading behind Perseverance */}
          {shot === "mars_rover" || shot === "mars_wheels" ? (
            <group position={[0, 0.006, 0]} rotation={[0, heroRot[1], 0]}>
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-0.78, 0, -2.5]}>
                <planeGeometry args={[0.38, 4.4]} />
                <meshBasicMaterial color="#5E2D18" transparent opacity={0.34} depthWrite={false} />
              </mesh>
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.78, 0, -2.5]}>
                <planeGeometry args={[0.38, 4.4]} />
                <meshBasicMaterial color="#5E2D18" transparent opacity={0.34} depthWrite={false} />
              </mesh>
            </group>
          ) : null}

          {/* Scattered deterministic basalt/iron-oxide Martian rocks */}
          {marsMapsReady ? <MarsRocksScatter diffMap={mDiff} norMap={mNor} /> : null}

          {/* Grounded dual-layer Martian Jezero Crater canyon mesa range */}
          {marsMapsReady ? <MarsCanyonHorizon diffMap={mDiff} norMap={mNor} /> : null}

          {/* Drifting warm Martian dust plumes across crater canyon base */}
          <MarsDustPlume z={-18} y={2.4} w={42} h={7} tSec={tSec} opacity={0.28} />
          <MarsDustPlume z={-36} y={4.2} w={74} h={12} tSec={tSec * 0.7 + 4.2} opacity={0.26} />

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
          <DeepSpaceNebulaDome tSec={tSec} warmMix={0.04} intensity={0.26} />
          {/* Oriented straight at mid-latitude North America / Gulf / Atlantic sapphire ocean! */}
          <group position={[isVertical ? -1.95 : -2.6, isVertical ? -2.9 : -2.55, 0.0]} rotation={[0.42, THREE.MathUtils.degToRad(-2 + eased * 14), -0.14]}>
            {earthMapsReady ? (
              <mesh key={`earth-${!!eDay}-${!!eSpec}-${!!eClouds}-${!!eLights}`} material={earthMat}>
                <sphereGeometry args={[4.4, 96, 96]} />
              </mesh>
            ) : null}
            {/* Tight razor-crisp curved Rayleigh blue atmosphere limb halo */}
            <mesh material={atmosMat}>
              <sphereGeometry args={[4.58, 72, 72]} />
            </mesh>
          </group>
          <mesh geometry={l2CurveGeo} material={l2ArcMat} />
        </>
      ) : null}

      {/* ===== JAMES WEBB IN GOLDEN/VIOLET DEEP-FIELD NEBULA: Shot 5 ===== */}
      {shot === "jwst_deepfield" ? (
        <>
          <DeepSpaceNebulaDome
            tSec={tSec}
            warmMix={0.78}
            intensity={1.08}
            deepFieldPath={`${mediaBase}/space/jwst_deepfield.jpg`}
          />
          <ambientLight color="#382430" intensity={0.26} />
          <directionalLight position={[6, 8, 9]} intensity={3.4} color="#FFE5A8" />
          <directionalLight position={[0, 1.5, 10]} intensity={2.6} color="#FFE094" />
          <directionalLight position={[-7, 2, 7]} intensity={1.8} color="#FFC96B" />
          <directionalLight position={[0, -4, 6]} intensity={0.95} color="#A7C5FF" />
          <directionalLight position={[0, 5, -8]} intensity={1.45} color="#FFBE6B" />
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
