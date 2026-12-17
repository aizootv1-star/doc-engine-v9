import { ThreeCanvas } from "@remotion/three";
import React, { useEffect, useState } from "react";
import { continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * Deterministic `@remotion/three` PBR Prop Viewer for `.glb` assets (e.g. Hunyuan3D / MapAnything)
 * (e.g. `assets/3d/cargo_lock_prop.glb`). Auto-centers & normalizes bounding box scale via `THREE.Box3`
 * and rotates strictly via frame math (`delayRender()` guarded).
 */
const GlbMeshStage: React.FC<{ glbPath: string }> = ({ glbPath }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [sceneGroup, setSceneGroup] = useState<THREE.Group | null>(null);

  useEffect(() => {
    const handle = delayRender(`Loading 3D GLB prop ${glbPath}`);
    const loader = new GLTFLoader();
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

export const ScultaProp3D: React.FC<{ glbPath: string; widthPx?: number; heightPx?: number }> = ({
  glbPath,
  widthPx = 560,
  heightPx = 420,
}) => {
  return (
    <div style={{ width: widthPx, height: heightPx, pointerEvents: "none" }}>
      <ThreeCanvas width={widthPx} height={heightPx} camera={{ position: [0, 1.2, 5.4], fov: 36 }}>
        <ambientLight intensity={1.1} />
        <directionalLight position={[4, 6, 5]} intensity={1.8} />
        <directionalLight position={[-4, 2, -3]} intensity={0.85} color="#FFB36B" />
        <GlbMeshStage glbPath={glbPath} />
      </ThreeCanvas>
    </div>
  );
};
