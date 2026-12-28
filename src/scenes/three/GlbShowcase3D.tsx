import React, { useEffect, useMemo, useState } from "react";
import { continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { createGltfLoader } from "../../core/gltfLoaderFactory";

const _showcaseGlbCache = new Map<string, { scene: THREE.Group; animations: THREE.AnimationClip[] }>();
const _showcaseGlbInflight = new Map<string, Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] } | null>>();
const _pbrTexCache = new Map<string, THREE.Texture>();

function useOptionalPbrTexture(relPath: string | undefined, isColor: boolean, repeat = 10): THREE.Texture | null {
  const [tex, setTex] = useState<THREE.Texture | null>(() => (relPath ? _pbrTexCache.get(relPath) ?? null : null));

  useEffect(() => {
    if (!relPath) {
      setTex(null);
      return;
    }
    const cached = _pbrTexCache.get(relPath);
    if (cached) {
      setTex(cached);
      return;
    }
    let cancelled = false;
    const handle = delayRender(`PBR 2K load: ${relPath}`, { timeoutInMilliseconds: 120000 });
    const loader = new THREE.TextureLoader();
    loader.load(
      staticFile(relPath),
      (loaded) => {
        loaded.wrapS = THREE.RepeatWrapping;
        loaded.wrapT = THREE.RepeatWrapping;
        loaded.repeat.set(repeat, repeat);
        loaded.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        loaded.anisotropy = 4;
        loaded.needsUpdate = true;
        _pbrTexCache.set(relPath, loaded);
        if (!cancelled) setTex(loaded);
        continueRender(handle);
      },
      undefined,
      (err) => {
        console.error(`[GlbShowcase3D] Failed to load PBR texture ${relPath}`, err);
        continueRender(handle);
      },
    );
    return () => {
      cancelled = true;
      continueRender(handle);
    };
  }, [relPath, isColor, repeat]);

  return tex;
}

/**
 * Restore physically plausible binary metalness/roughness on un-baked CAD/NASA GLBs
 * (e.g. JWST exports ship gold beryllium mirrors & Kapton shields with metallicFactor=0)
 * and convert raw `transmission > 0` glass into SwANGLE-safe clearcoat glass (L035).
 */
function enhanceLoadedGlbMaterials(root: THREE.Object3D): { rotor1: THREE.Object3D | null; rotor2: THREE.Object3D | null } {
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
    const outMats = mats.map((raw) => {
      if (!raw) return raw;
      const m = raw as THREE.MeshPhysicalMaterial;
      const mn = (m.name || "").toLowerCase();

      // L035: Never leave raw MeshPhysicalMaterial.transmission active under SwANGLE WebGL2
      if (typeof m.transmission === "number" && m.transmission > 0.05) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: m.color ? m.color.clone() : new THREE.Color("#CBEAFE"),
          transparent: true,
          opacity: 0.36,
          roughness: 0.08,
          metalness: 0.0,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
          envMapIntensity: 1.6,
          side: THREE.DoubleSide,
        });
      }

      // Restore JWST 24K beryllium-gold hex mirrors & titanium secondary optics
      if (mn.includes("mirror_blinn") && !mn.includes("omni")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: new THREE.Color("#EBB82F"),
          metalness: 1.0,
          roughness: 0.08,
          clearcoat: 0.55,
          clearcoatRoughness: 0.06,
          envMapIntensity: 2.35,
          side: THREE.DoubleSide,
        });
      }
      if (mn.includes("omnimirror")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: new THREE.Color("#DCE3EC"),
          metalness: 1.0,
          roughness: 0.1,
          envMapIntensity: 2.1,
          side: THREE.DoubleSide,
        });
      }
      // Restore NASA Kapton/MLI sunshield metallic thermal foils
      if (mn.includes("shld_silv") || mn.includes("silver_mli") || mn.includes("smli")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: new THREE.Color("#B4B8C8"),
          metalness: 1.0,
          roughness: 0.24,
          envMapIntensity: 1.55,
          side: THREE.DoubleSide,
        });
      }
      if (mn.includes("pinkmli")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: new THREE.Color("#B9849A"),
          metalness: 1.0,
          roughness: 0.26,
          envMapIntensity: 1.45,
          side: THREE.DoubleSide,
        });
      }
      if (mn.includes("edge_gold") || mn.includes("bronze")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: m.color && m.color.getHex() > 0x202020 ? m.color.clone() : new THREE.Color("#CFA24A"),
          metalness: 1.0,
          roughness: 0.22,
          envMapIntensity: 1.65,
        });
      }
      if (mn.includes("prop_alum") || mn.includes("mboom_alu") || mn.includes("aluminum")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: new THREE.Color("#C7D1DC"),
          metalness: 1.0,
          roughness: 0.22,
          envMapIntensity: 1.5,
        });
      }
      if (mn.includes("gunmetal")) {
        return new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: m.color ? m.color.clone() : new THREE.Color("#4B5563"),
          metalness: 1.0,
          roughness: 0.34,
          envMapIntensity: 1.25,
        });
      }
      return raw;
    });
    mesh.material = Array.isArray(mesh.material) ? outMats : outMats[0];
  });

  return { rotor1, rotor2 };
}

export interface GlbShowcase3DProps {
  glbPath: string;
  targetSize?: number;
  hoverHeight?: number;
  startYawDeg?: number;
  orbitDeg?: number;
  groundPbrDir?: string;
  groundTint?: string;
  beatFrames: number;
  fps: number;
}

/**
 * Reusable real-GLB hero showcase stage (`heroShapePreset: "glb_showcase"`).
 * Supports NASA/CodePawl/CC0 `.glb` assets (`engine/` and `objects/` meshopt tiers),
 * real `2K` Poly Haven PBR terrain/floor maps, built-in `AnimationMixer` clips,
 * and deterministic coaxial rotor spin (`rotors_01` / `rotors_02`).
 * ZERO hardcoded episode paths (all paths injected from `episode.v9.json`).
 */
export const GlbShowcase3D: React.FC<GlbShowcase3DProps> = ({
  glbPath,
  targetSize = 2.8,
  hoverHeight = 0,
  startYawDeg = -32,
  orbitDeg = 46,
  groundPbrDir,
  groundTint = "#D99A7A",
  beatFrames,
  fps,
}) => {
  const frame = useCurrentFrame();
  const tSec = frame / Math.max(1, fps);
  const progress = Math.min(1, frame / Math.max(1, beatFrames));

  const [loaded, setLoaded] = useState<{ scene: THREE.Group; animations: THREE.AnimationClip[] } | null>(
    () => _showcaseGlbCache.get(glbPath) ?? null,
  );

  useEffect(() => {
    const cached = _showcaseGlbCache.get(glbPath);
    if (cached) {
      setLoaded(cached);
      return;
    }
    let cancelled = false;
    const handle = delayRender(`GLB showcase load: ${glbPath}`, { timeoutInMilliseconds: 120000 });
    let pending = _showcaseGlbInflight.get(glbPath);
    if (!pending) {
      pending = new Promise((resolve) => {
        const loader = createGltfLoader();
        loader.load(
          staticFile(glbPath),
          (gltf) => {
            const entry = { scene: gltf.scene, animations: gltf.animations || [] };
            _showcaseGlbCache.set(glbPath, entry);
            resolve(entry);
          },
          undefined,
          (err) => {
            console.error(`[GlbShowcase3D] Failed to load GLB ${glbPath}`, err);
            resolve(null);
          },
        );
      });
      _showcaseGlbInflight.set(glbPath, pending);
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

  const diffMap = useOptionalPbrTexture(groundPbrDir ? `${groundPbrDir}/mars_ground_diff_2k.jpg` : undefined, true, 12);
  const roughMap = useOptionalPbrTexture(groundPbrDir ? `${groundPbrDir}/mars_ground_rough_2k.jpg` : undefined, false, 12);
  const norMap = useOptionalPbrTexture(groundPbrDir ? `${groundPbrDir}/mars_ground_nor_gl_2k.jpg` : undefined, false, 12);

  const built = useMemo(() => {
    if (!loaded) return null;
    const cloned = SkeletonUtils.clone(loaded.scene) as THREE.Group;
    const { rotor1, rotor2 } = enhanceLoadedGlbMaterials(cloned);

    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const maxDim = Math.max(size.x, size.y, size.z, 0.01);
    const s = targetSize / maxDim;
    cloned.scale.setScalar(s);
    cloned.position.set(-center.x * s, -box.min.y * s, -center.z * s);

    let mixer: THREE.AnimationMixer | null = null;
    if (loaded.animations.length > 0) {
      mixer = new THREE.AnimationMixer(cloned);
      // Play primary mechanical arm/mast animation deterministically
      for (const clip of loaded.animations.slice(0, 6)) {
        const act = mixer.clipAction(clip);
        act.play();
      }
    }
    return { clone: cloned, mixer, rotor1, rotor2 };
  }, [loaded, targetSize]);

  if (built?.mixer) {
    built.mixer.setTime(tSec);
  }
  if (built?.rotor1) {
    built.rotor1.rotation.y = tSec * 28.0;
  }
  if (built?.rotor2) {
    built.rotor2.rotation.y = -tSec * 28.0;
  }

  // Smooth eased cinematic turntable orbit + natural hover bob when airborne/in-space
  const eased = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
  const yawRad = THREE.MathUtils.degToRad(startYawDeg + eased * orbitDeg);
  const bobY = hoverHeight > 0 ? hoverHeight + Math.sin(tSec * 2.1) * 0.06 : 0;
  const bankX = hoverHeight > 0 ? Math.sin(tSec * 1.4) * 0.045 : 0;
  const bankZ = hoverHeight > 0 ? Math.cos(tSec * 1.1) * 0.038 : 0;

  return (
    <group>
      {/* Optional real 2K Poly Haven PBR Martian soil/stone terrain ground */}
      {groundPbrDir ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
          <circleGeometry args={[34, 72]} />
          <meshPhysicalMaterial
            color={diffMap ? "#FFFFFF" : groundTint}
            map={diffMap || undefined}
            roughnessMap={roughMap || undefined}
            normalMap={norMap || undefined}
            normalScale={norMap ? new THREE.Vector2(1.4, 1.4) : undefined}
            roughness={0.94}
            metalness={0.0}
            envMapIntensity={0.42}
          />
        </mesh>
      ) : null}

      {/* Deep space subtle instanced starfield when zero ground & floating */}
      {!groundPbrDir && hoverHeight > 0 ? (
        <group>
          {Array.from({ length: 70 }, (_, i) => {
            const a = ((i * 137.5) % 360) * (Math.PI / 180);
            const r = 11 + (i % 7) * 1.9;
            const y = ((i * 29) % 100) / 10 - 3.8;
            const sz = 0.025 + (i % 4) * 0.012;
            return (
              <mesh key={i} position={[Math.cos(a) * r, y, -6 - (i % 9) * 1.8]}>
                <sphereGeometry args={[sz, 6, 6]} />
                <meshBasicMaterial color={i % 3 === 0 ? "#DBEAFE" : i % 3 === 1 ? "#FEF3C7" : "#FFFFFF"} />
              </mesh>
            );
          })}
        </group>
      ) : null}

      {/* Grounded / hovering real NASA / CodePawl GLB hero */}
      {built ? (
        <group position={[0, bobY, 0]} rotation={[bankX, yawRad, bankZ]}>
          <primitive object={built.clone} />
        </group>
      ) : null}
    </group>
  );
};
