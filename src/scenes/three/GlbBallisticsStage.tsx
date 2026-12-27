import React, { useEffect, useMemo, useState } from "react";
import { continueRender, delayRender, interpolate, random, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { createGltfLoader } from "../../core/gltfLoaderFactory";
import { createOpticalGlassMaterial } from "../../core/img2threejsMaterials";
import { upgradeSceneToPrismaPbr } from "../../core/prismaRealismLayer";
import { resolveActiveRealismProfile } from "../../core/proceduralPbrKit";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { DestructibleMesh, FractureOptions } from "@dgreenheck/three-pinata";
import RAPIER from "@dimforge/rapier3d-compat";

const _glbCache = new Map<string, { scene: THREE.Group; animations: THREE.AnimationClip[] }>();
const _texCache = new Map<string, THREE.Texture>();
let _rapierPromise: Promise<typeof RAPIER> | null = null;
let _rapierReady = false;

function ensureRapier(): Promise<typeof RAPIER> {
  if (!_rapierPromise) {
    _rapierPromise = RAPIER.init().then(() => {
      _rapierReady = true;
      return RAPIER;
    });
  }
  return _rapierPromise;
}

function useStaticTexture(relPath: string, repeat = 1): THREE.Texture | null {
  const [tex, setTex] = useState<THREE.Texture | null>(() => _texCache.get(relPath) ?? null);

  useEffect(() => {
    const cached = _texCache.get(relPath);
    if (cached) {
      setTex(cached);
      return;
    }
    const handle = delayRender(`Texture load: ${relPath}`);
    const loader = new THREE.TextureLoader();
    loader.load(
      staticFile(relPath),
      (t) => {
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(repeat, repeat);
        _texCache.set(relPath, t);
        setTex(t);
        continueRender(handle);
      },
      undefined,
      () => continueRender(handle),
    );
  }, [relPath, repeat]);

  return tex;
}

const LoadedGlbModel: React.FC<{
  glbPath: string;
  targetHeight?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  animSec?: number;
  animIndex?: number;
  applySkinSss?: boolean;
}> = ({
  glbPath,
  targetHeight = 1.75,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  animSec = 0,
  animIndex = 0,
  applySkinSss = false,
}) => {
  const [loaded, setLoaded] = useState<{ scene: THREE.Group; animations: THREE.AnimationClip[] } | null>(
    () => _glbCache.get(glbPath) ?? null,
  );

  useEffect(() => {
    const cached = _glbCache.get(glbPath);
    if (cached) {
      setLoaded(cached);
      return;
    }
    const handle = delayRender(`GLB load: ${glbPath}`);
    const loader = createGltfLoader();
    loader.load(
      staticFile(glbPath),
      (gltf) => {
        const entry = { scene: gltf.scene, animations: gltf.animations || [] };
        _glbCache.set(glbPath, entry);
        setLoaded(entry);
        continueRender(handle);
      },
      undefined,
      () => continueRender(handle),
    );
  }, [glbPath]);

  const { clone, scale, mixer, clipAction } = useMemo(() => {
    if (!loaded) return { clone: null, scale: 1, mixer: null, clipAction: null };
    const cloned = SkeletonUtils.clone(loaded.scene) as THREE.Group;
    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const s = targetHeight / Math.max(size.y, size.x, size.z, 0.01);
    cloned.position.set(-center.x * s, -box.min.y * s, -center.z * s);
    cloned.scale.setScalar(s);

    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (applySkinSss && mesh.material && !Array.isArray(mesh.material)) {
          const mat = mesh.material as THREE.MeshStandardMaterial;
          if ((mat.metalness ?? 0) < 0.25) {
            mesh.material = new THREE.MeshPhysicalMaterial({
              color: mat.color ? mat.color.clone() : new THREE.Color("#E2A890"),
              map: mat.map || null,
              normalMap: mat.normalMap || null,
              roughness: 0.48,
              metalness: 0.0,
              sheen: 0.35,
              sheenRoughness: 0.55,
              sheenColor: new THREE.Color("#ff7b6b"),
              clearcoat: 0.08,
            });
          }
        }
      }
    });
    // L061 Prisma BRDF + Specular AA + Law-4 albedo/metalness upgrade on every loaded GLB!
    upgradeSceneToPrismaPbr(cloned, {
      clampLaw4Albedo: true,
      enforceBinaryMetalness: true,
      enableSpecularAa: true,
      enableTurquinGgx: true,
    });

    let mx: THREE.AnimationMixer | null = null;
    let act: THREE.AnimationAction | null = null;
    if (loaded.animations.length > 0) {
      mx = new THREE.AnimationMixer(cloned);
      const clip = loaded.animations[Math.min(animIndex, loaded.animations.length - 1)];
      act = mx.clipAction(clip);
      act.play();
    }
    return { clone: cloned, scale: s, mixer: mx, clipAction: act };
  }, [loaded, targetHeight, animIndex, applySkinSss]);

  useEffect(() => {
    if (mixer && clipAction) {
      mixer.setTime(Math.max(0, animSec));
    }
  }, [mixer, clipAction, animSec]);

  useEffect(() => {
    return () => {
      if (mixer && clone) mixer.stopAllAction();
      if (clone) {
        clone.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          if (applySkinSss && mesh.material && !Array.isArray(mesh.material)) {
            mesh.material.dispose();
          }
        });
      }
    };
  }, [mixer, clone, applySkinSss]);

  if (!clone) return null;
  return (
    <group position={position} rotation={rotation} data-scale={scale}>
      <primitive object={clone} />
    </group>
  );
};

const CopperProjectile: React.FC<{
  position: [number, number, number];
  rotation?: [number, number, number];
  squash?: number;
  scale?: number;
}> = ({ position, rotation = [0, 0, Math.PI / 2], squash = 0, scale = 1 }) => {
  const geo = useMemo(() => {
    const pts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.036, 0.0),
      new THREE.Vector2(0.042, 0.025),
      new THREE.Vector2(0.042, 0.105),
      new THREE.Vector2(0.034, 0.165),
      new THREE.Vector2(0.016, 0.225),
      new THREE.Vector2(0.0, 0.255),
    ];
    return new THREE.LatheGeometry(pts, 48);
  }, []);

  useEffect(() => () => geo.dispose(), [geo]);

  const sx = 1 + squash * 0.95;
  const sy = 1 - squash * 0.58;

  return (
    <group position={position} rotation={rotation} scale={[scale * sx, scale * sy, scale * sx]}>
      <mesh geometry={geo} castShadow>
        <meshPhysicalMaterial
          color="#D97736"
          metalness={1.0}
          roughness={0.18}
          clearcoat={0.7}
          emissive="#7C2D12"
          emissiveIntensity={0.25 + squash * 0.5}
        />
      </mesh>
    </group>
  );
};

const DeformingPolySheet: React.FC<{
  position: [number, number, number];
  bulgeDepth: number;
  radius?: number;
}> = ({ position, bulgeDepth, radius = 0.72 }) => {
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1.75, 2.05, 36, 36);
    const baseZ = new Float32Array(g.attributes.position.count);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      baseZ[i] = pos.getZ(i);
    }
    g.userData.baseZ = baseZ;
    return g;
  }, []);

  useMemo(() => {
    const pos = geo.attributes.position;
    const baseZ = geo.userData.baseZ as Float32Array;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const d = Math.hypot(x, y);
      const k = d < radius ? Math.pow(Math.cos((d / radius) * Math.PI * 0.5), 2) : 0;
      pos.setZ(i, baseZ[i] - bulgeDepth * k);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }, [geo, bulgeDepth, radius]);

  useEffect(() => () => geo.dispose(), [geo]);

  return (
    <mesh geometry={geo} position={position} castShadow receiveShadow>
      <meshPhysicalMaterial
        color="#FDE68A"
        roughness={0.12}
        metalness={0.0}
        ior={1.58}
        specularIntensity={1.0}
        clearcoat={1.0}
        clearcoatRoughness={0.06}
        envMapIntensity={1.9}
        transparent
        opacity={0.42}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
};

interface BakedVoronoiData {
  fragments: DestructibleMesh[];
  frameCount: number;
  traj: Float32Array; // [frame][fragIdx] -> 7 floats (px,py,pz,qx,qy,qz,qw)
}

/**
 * Real 3D Voronoi Glass Shatter (`@dgreenheck/three-pinata`) + Pre-Baked `@dimforge/rapier3d-compat`
 * rigid-body physics so out-of-order 20-shard Cloud rendering is 100% frame-deterministic.
 */
const PinataRapierGlassShatter: React.FC<{
  activeFrame: number;
  totalShatterFrames: number;
  fps: number;
  origin: [number, number, number];
  seedBase: number;
}> = ({ activeFrame, totalShatterFrames, fps, origin, seedBase }) => {
  const [rapierLoaded, setRapierLoaded] = useState<boolean>(_rapierReady);

  useEffect(() => {
    if (_rapierReady) return;
    const handle = delayRender("Rapier3D WASM init");
    ensureRapier()
      .then(() => {
        setRapierLoaded(true);
        continueRender(handle);
      })
      .catch(() => continueRender(handle));
  }, []);

  const baked: BakedVoronoiData | null = useMemo(() => {
    if (!rapierLoaded) return null;

    const outerMat = new THREE.MeshPhysicalMaterial({
      color: "#D6F3FF",
      roughness: 0.04,
      metalness: 0.0,
      ior: 1.52,
      specularIntensity: 1.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.0525,
      envMapIntensity: 2.1,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    const innerMat = new THREE.MeshPhysicalMaterial({
      color: "#9CE3FF",
      roughness: 0.08,
      metalness: 0.0,
      ior: 1.52,
      specularIntensity: 1.0,
      clearcoat: 0.8,
      clearcoatRoughness: 0.0525,
      envMapIntensity: 1.7,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });

    const slabGeo = new THREE.BoxGeometry(1.76, 2.06, 0.06);
    const slab = new DestructibleMesh(slabGeo, outerMat, innerMat);
    const frags = slab.fracture(
      new FractureOptions({
        fractureMethod: "voronoi",
        fragmentCount: 24,
        voronoiOptions: {
          mode: "2.5D",
          impactPoint: new THREE.Vector3(0, 0, 0),
          impactRadius: 0.45,
          projectionAxis: "z",
        },
        seed: seedBase || 42,
      }),
    );

    const nFrags = frags.length;
    const steps = Math.max(2, totalShatterFrames + 2);
    const traj = new Float32Array(steps * nFrags * 7);

    const world = new RAPIER.World({ x: 0.0, y: -9.81, z: 0.0 });
    world.timestep = 1.0 / Math.max(1, fps);

    // Static floor collider beneath the glass stand
    const floorBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -1.95, 0));
    world.createCollider(RAPIER.ColliderDesc.cuboid(12, 0.1, 12).setRestitution(0.35), floorBody);

    const bodies: RAPIER.RigidBody[] = [];
    for (let i = 0; i < nFrags; i++) {
      const f = frags[i];
      f.castShadow = true;
      f.receiveShadow = true;
      f.geometry.computeBoundingBox();
      const bb = f.geometry.boundingBox!;
      const c = new THREE.Vector3();
      const sz = new THREE.Vector3();
      bb.getCenter(c);
      bb.getSize(sz);
      // Center geometry around origin so rigid-body rotation pivots cleanly around fragment centroid
      f.geometry.translate(-c.x, -c.y, -c.z);

      const dist = Math.hypot(c.x, c.y);
      const nx = dist > 1e-4 ? c.x / dist : (random(`nx-${i}`) - 0.5);
      const ny = dist > 1e-4 ? c.y / dist : (random(`ny-${i}`) - 0.5);
      const blast = Math.max(0.35, 1.4 - dist * 0.75);

      const rbDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(c.x, c.y, c.z)
        .setLinvel(nx * blast * 2.8, ny * blast * 2.4 + 0.9, -(2.4 + blast * 3.8))
        .setAngvel({
          x: (random(`ax-${i}`) - 0.5) * 9.0,
          y: (random(`ay-${i}`) - 0.5) * 9.0,
          z: (random(`az-${i}`) - 0.5) * 7.0,
        });
      const rb = world.createRigidBody(rbDesc);
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(Math.max(0.02, sz.x * 0.45), Math.max(0.02, sz.y * 0.45), Math.max(0.015, sz.z * 0.45))
          .setRestitution(0.32)
          .setFriction(0.6),
        rb,
      );
      bodies.push(rb);
    }

    for (let s = 0; s < steps; s++) {
      for (let i = 0; i < nFrags; i++) {
        const tPos = bodies[i].translation();
        const tRot = bodies[i].rotation();
        const off = (s * nFrags + i) * 7;
        traj[off + 0] = tPos.x;
        traj[off + 1] = tPos.y;
        traj[off + 2] = tPos.z;
        traj[off + 3] = tRot.x;
        traj[off + 4] = tRot.y;
        traj[off + 5] = tRot.z;
        traj[off + 6] = tRot.w;
      }
      world.step();
    }
    world.free();

    return { fragments: frags, frameCount: steps, traj };
  }, [rapierLoaded, totalShatterFrames, fps, seedBase]);

  useEffect(() => {
    return () => {
      if (!baked) return;
      const mats = new Set<THREE.Material>();
      for (const frag of baked.fragments) {
        frag.geometry.dispose();
        const ms = Array.isArray(frag.material) ? frag.material : [frag.material];
        for (const m of ms) if (m) mats.add(m);
      }
      for (const m of mats) m.dispose();
    };
  }, [baked]);

  if (!baked || activeFrame < 0) return null;
  const fIdx = Math.min(baked.frameCount - 1, Math.max(0, Math.floor(activeFrame)));
  const nFrags = baked.fragments.length;

  return (
    <group position={origin}>
      {baked.fragments.map((frag, i) => {
        const off = (fIdx * nFrags + i) * 7;
        return (
          <primitive
            key={i}
            object={frag}
            position={[baked.traj[off], baked.traj[off + 1], baked.traj[off + 2]]}
            quaternion={[baked.traj[off + 3], baked.traj[off + 4], baked.traj[off + 5], baked.traj[off + 6]]}
          />
        );
      })}
    </group>
  );
};

export const GlbBallisticsStage: React.FC<{
  ballisticsShot: string;
  glbPropPath?: string;
  humanGlbPath?: string;
  accentHex: string;
  dangerHex: string;
  beatFrames: number;
  fps: number;
}> = ({ ballisticsShot, glbPropPath, humanGlbPath, dangerHex, beatFrames, fps }) => {
  const frame = useCurrentFrame();
  const sec = frame / Math.max(1, fps);
  const t = Math.min(1, frame / Math.max(1, beatFrames));

  const woodDiff = useStaticTexture("assets/textures/wood_cabinet_worn_long/wood_cabinet_worn_long_diff_1k.jpg", 2);
  const woodRough = useStaticTexture("assets/textures/wood_cabinet_worn_long/wood_cabinet_worn_long_rough_1k.jpg", 2);
  const woodNor = useStaticTexture("assets/textures/wood_cabinet_worn_long/wood_cabinet_worn_long_nor_gl_1k.jpg", 2);
  const metalDiff = useStaticTexture("assets/textures/metal_plate/metal_plate_diff_1k.jpg", 2);

  const yaw = interpolate(t, [0, 1], [-0.32, 0.28], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const impactT = Math.max(0, t - 0.35) / 0.65;
  const rippleOp = t >= 0.35 && t <= 0.72 ? Math.sin(((t - 0.35) / 0.37) * Math.PI) * 0.28 : 0;
  const rippleScale = 0.2 + impactT * 1.15;

  const isExploded = ballisticsShot === "exploded_layers";
  const isPoly = ballisticsShot === "poly_stretch";
  const isShatter =
    ballisticsShot === "pistol_shatter" || ballisticsShot === "thick_fail" || ballisticsShot === "ak47_pierce";
  const isSlowMo = ballisticsShot === "slowmo_flatten" || ballisticsShot === "military_stop";

  const shatterStartFrame = Math.floor(beatFrames * 0.35);
  const activeShatterFrame = frame - shatterStartFrame;

  const bulgeDepth = isPoly ? Math.sin(Math.min(1, t * 1.35) * Math.PI * 0.65) * 0.42 : 0;
  const bulletSquash = isSlowMo ? Math.min(1, Math.max(0, (t - 0.35) * 2.5)) : isPoly ? 0.95 : 0;
  const bulletZ = isPoly
    ? 0.05 - bulgeDepth * 0.92
    : isSlowMo
      ? interpolate(t, [0, 0.38, 1], [2.4, 0.12, 0.04], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
      : interpolate(t, [0, 1], [2.6, -1.9], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const layerSep = isExploded
    ? interpolate(t, [0.1, 0.55, 0.85, 1], [0.06, 0.52, 0.52, 0.12], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 0.08;

  const outerGlassMat = useMemo(
    () =>
      createOpticalGlassMaterial(
        { color: "#CFEFFF", attenuationColor: "#7DD3FC", attenuationDistance: 1.9, ior: 1.52, thickness: 0.35, opacity: 0.24, rimIntensity: 0.9 },
        resolveActiveRealismProfile().backend,
      ),
    [],
  );
  const innerGlassMat = useMemo(
    () =>
      createOpticalGlassMaterial(
        { color: "#BAE6FD", attenuationColor: "#38BDF8", attenuationDistance: 2.1, ior: 1.52, thickness: 0.35, opacity: 0.22, rimIntensity: 0.85 },
        resolveActiveRealismProfile().backend,
      ),
    [],
  );
  useEffect(() => () => { outerGlassMat.dispose(); innerGlassMat.dispose(); }, [outerGlassMat, innerGlassMat]);

  return (
    <group rotation={[0.08, yaw, 0]} position={[0, 0.9, 0]}>
      {/* Real Rigged Human GLB with SSS skin material behind test stand */}
      <LoadedGlbModel
        glbPath={humanGlbPath || "assets/3d/xbot_rigged.glb"}
        targetHeight={2.6}
        position={[0.18, -0.9, -1.35]}
        rotation={[0, -0.15, 0]}
        animSec={sec}
        animIndex={0}
        applySkinSss
      />

      {/* Optional Real Weapon / Prop GLB (Hunyuan3D or CC0) */}
      {glbPropPath ? (
        <LoadedGlbModel
          glbPath={glbPropPath}
          targetHeight={0.95}
          position={[-0.78, 0.55, 2.05]}
          rotation={[0, Math.PI * 0.45, 0]}
          animSec={sec}
        />
      ) : null}

      {/* Poly Haven PBR Wood Stand */}
      <group position={[0, -0.25, 0]}>
        <mesh position={[0, -0.1, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.18, 1.35, 0.18]} />
          <meshStandardMaterial
            map={woodDiff || undefined}
            roughnessMap={woodRough || undefined}
            normalMap={woodNor || undefined}
            roughness={0.78}
            metalness={0.0}
          />
        </mesh>
        <mesh position={[0, -0.62, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.4, 0.12, 0.9]} />
          <meshStandardMaterial
            map={woodDiff || undefined}
            roughnessMap={woodRough || undefined}
            normalMap={woodNor || undefined}
            roughness={0.82}
            metalness={0.0}
          />
        </mesh>
      </group>

      {/* Ballistic Glass + Polycarbonate Sandwich */}
      <group position={[0, 0.95, 0]}>
        <mesh position={[0, 0, -layerSep * 1.4]} castShadow receiveShadow>
          <boxGeometry args={[1.95, 2.25, 0.08]} />
          <meshStandardMaterial
            map={metalDiff || undefined}
            color="#334155"
            metalness={1.0}
            roughness={0.28}
            transparent
            opacity={0.35}
          />
        </mesh>

        {/* Outer Ballistic Glass (SwANGLE Beer-Lambert + Cauchy shader; intact before shatter) */}
        {(!isShatter || activeShatterFrame < 0) && (
          <mesh position={[0, 0, layerSep]} castShadow receiveShadow material={outerGlassMat}>
            <boxGeometry args={[1.76, 2.06, 0.06]} />
          </mesh>
        )}

        {/* Flexible Polycarbonate Core with Gaussian Z-stretch */}
        <DeformingPolySheet position={[0, 0, 0]} bulgeDepth={bulgeDepth} />

        {/* Inner Glass Layer (SwANGLE Beer-Lambert + Cauchy shader) */}
        <mesh position={[0, 0, -layerSep]} castShadow receiveShadow material={innerGlassMat}>
          <boxGeometry args={[1.76, 2.06, 0.06]} />
        </mesh>

        {/* Subtle Surface-Confined Red Impact Ripple (opacity <= 0.28) */}
        {rippleOp > 0.01 && (
          <mesh position={[0, 0, layerSep + 0.04]} scale={[rippleScale, rippleScale, 1]}>
            <ringGeometry args={[0.24, 0.34, 48]} />
            <meshBasicMaterial
              color={dangerHex}
              transparent
              opacity={rippleOp}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        )}

        {/* Real 3D Voronoi Shatter (`three-pinata`) + Pre-Baked Rapier3D Rigid-Body Shards */}
        {isShatter && (
          <PinataRapierGlassShatter
            activeFrame={activeShatterFrame}
            totalShatterFrames={Math.max(10, beatFrames - shatterStartFrame)}
            fps={fps}
            origin={[0, 0, layerSep]}
            seedBase={Math.round(beatFrames) + 42}
          />
        )}
      </group>

      {/* Copper Jacketed Projectile */}
      {!isExploded && (
        <CopperProjectile
          position={[0, 0.95, bulletZ]}
          rotation={[-Math.PI / 2, 0, 0]}
          squash={bulletSquash}
          scale={1.1}
        />
      )}
    </group>
  );
};
