import { SplatMesh } from "@sparkjsdev/spark";
import React, { useEffect, useRef } from "react";
import { continueRender, delayRender, staticFile } from "remotion";
import type * as THREE from "three";

export interface SplatBackdrop3DProps {
  /** Three.js scene provided by `PhysicalWorld3D` `onCreated` callback (zero R3F import needed). */
  scene: THREE.Scene | null;
  /** Path relative to `public/` (e.g. `assets/worlds/scene.spz` or `.ply`). */
  splatPath: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
}

/**
 * Layer-1 Real-World 3D Gaussian Splatting loader powered by `@sparkjsdev/spark` (MIT, WebGL2).
 * Streams `.SPZ`, `.PLY`, `.SPLAT`, or `.RAD` captures cleanly inside Remotion `<ThreeCanvas>`
 * without requiring native WebGPU or direct `@react-three/fiber` imports.
 */
export const SplatBackdrop3D: React.FC<SplatBackdrop3DProps> = ({
  scene,
  splatPath,
  position = [0, 0, -2],
  rotation = [0, 0, 0],
  scale = 1,
}) => {
  const handleRef = useRef<number | null>(null);

  useEffect(() => {
    if (!scene) return;
    const resolvedUrl = splatPath.startsWith("http") ? splatPath : staticFile(splatPath);
    const handle = delayRender(`Spark 3DGS load: ${splatPath}`);
    handleRef.current = handle;

    let disposed = false;
    let mesh: SplatMesh | null = null;
    try {
      mesh = new SplatMesh({
        url: resolvedUrl,
        onLoad: () => {
          if (handleRef.current !== null) {
            continueRender(handleRef.current);
            handleRef.current = null;
          }
        },
      });
      mesh.position.set(position[0], position[1], position[2]);
      mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
      mesh.scale.setScalar(scale);
      if (!disposed) {
        scene.add(mesh);
      }
    } catch {
      if (handleRef.current !== null) {
        continueRender(handleRef.current);
        handleRef.current = null;
      }
    }

    return () => {
      disposed = true;
      if (mesh) {
        scene.remove(mesh);
        mesh.dispose?.();
      }
      if (handleRef.current !== null) {
        continueRender(handleRef.current);
        handleRef.current = null;
      }
    };
  }, [scene, splatPath, position[0], position[1], position[2], rotation[0], rotation[1], rotation[2], scale]);

  return null;
};
