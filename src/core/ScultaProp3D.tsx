import { ThreeCanvas } from "@remotion/three";
import React, { useCallback, useEffect, useState } from "react";
import { continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { createGltfLoader } from "./gltfLoaderFactory";
import { upgradeSceneToPrismaPbr } from "./prismaRealismLayer";
import { getOrBuildProceduralPmrem } from "./proceduralPbrKit";

/**
 * Deterministic `@remotion/three` PBR Prop Viewer for `.glb` assets (e.g. Hunyuan3D / codepawl / MapAnything).
 * Wired with built-in Three.js `MeshoptDecoder` (supports `codepawl` `objects/*.glb`!) and procedural
 * `PMREMGenerator` environment lighting while keeping transparent canvas background for overlay hosts.
 */
const GlbMeshStage: React.FC<{ glbPath: string }> = ({ glbPath }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [sceneGroup, setSceneGroup] = useState<THREE.Group | null>(null);

  useEffect(() => {
    const handle = delayRender(`Loading 3D GLB prop ${glbPath}`);
    const loader = createGltfLoader();
    loader.load(
      staticFile(glbPath),
      (gltf) => {
        const root = gltf.scene;
        const box = new THREE.Box3().setFromObject(root);
        if (!box.isEmpty()) {
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          const maxDim = Math.max(size.x, size.y, size.z, 0.001);
          const normScale = 2.4 / maxDim;
          root.scale.setScalar(normScale);
          root.position.set(-center.x * normScale, -center.y * normScale, -center.z * normScale);
        }
        upgradeSceneToPrismaPbr(root, {
          clampLaw4Albedo: true,
          enforceBinaryMetalness: true,
          enableSpecularAa: true,
          enableTurquinGgx: true,
        });
        setSceneGroup(root);
        continueRender(handle);
      },
      undefined,
      (err) => {
        console.warn("[ScultaProp3D] Failed to load GLB:", glbPath, err);
        continueRender(handle);
      },
    );
  }, [glbPath]);

  const sec = frame / Math.max(1, fps);
  const rotY = sec * 0.55;
  const bobY = Math.sin(sec * 2.2) * 0.14;

  if (!sceneGroup) return null;
  return (
    <group rotation={[0.28, rotY, 0]} position={[0, bobY, 0]}>
      <primitive object={sceneGroup} />
    </group>
  );
};

export const ScultaProp3D: React.FC<{
  glbPath: string;
  widthPx?: number;
  heightPx?: number;
  toneMapping?: "agx" | "agx_punchy" | "aces_filmic" | "neutral";
}> = ({
  glbPath,
  widthPx = 560,
  heightPx = 420,
  toneMapping = "agx_punchy",
}) => {
  const handleCreated = useCallback((state: { gl: THREE.WebGLRenderer; scene: THREE.Scene }) => {
    const procEnv = getOrBuildProceduralPmrem(state.gl, "studio_dark");
    if (procEnv) state.scene.environment = procEnv;
    state.gl.toneMapping =
      toneMapping === "aces_filmic"
        ? THREE.ACESFilmicToneMapping
        : toneMapping === "neutral"
          ? THREE.NeutralToneMapping
          : THREE.AgXToneMapping;
    state.gl.toneMappingExposure = toneMapping === "agx_punchy" ? 1.08 : 1.04;
  }, [toneMapping]);

  return (
    <div style={{ width: widthPx, height: heightPx, pointerEvents: "none" }}>
      <ThreeCanvas
        width={widthPx}
        height={heightPx}
        camera={{ position: [0, 1.2, 5.4], fov: 36 }}
        gl={{ antialias: true, alpha: true, toneMapping: THREE.AgXToneMapping, toneMappingExposure: 1.08 }}
        onCreated={handleCreated}
      >
        <hemisphereLight args={["#dcebff", "#1e293b", 0.55]} />
        <directionalLight position={[4, 6, 5]} intensity={2.4} color="#fff6e8" />
        <directionalLight position={[-4, 2, -3]} intensity={1.15} color="#93c5fd" />
        <GlbMeshStage glbPath={glbPath} />
      </ThreeCanvas>
    </div>
  );
};
