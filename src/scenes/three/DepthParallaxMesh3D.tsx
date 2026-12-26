import React, { useEffect, useMemo, useState } from "react";
import { AbsoluteFill, Img, continueRender, delayRender, interpolate, random, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { HinglishText } from "../../core/HinglishTypography";
import { PhysicalWorld3D } from "../../core/PhysicalWorld3D";
import { createDepthRaymarchMaterial, updateDepthRaymarchUniforms } from "../../core/depthRaymarchShader";
import { getCurveProgress } from "../../core/motionCurves.v9";
import type { SceneModuleProps } from "../sceneTypes";

function useOptionalTexture(relPath: string | undefined, isColor: boolean): THREE.Texture | null {
  const [tex, setTex] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    if (!relPath) {
      setTex(null);
      return;
    }
    let cancelled = false;
    let loadedTex: THREE.Texture | null = null;
    const handle = delayRender(`DepthParallax texture: ${relPath}`);
    const loader = new THREE.TextureLoader();
    loader.load(
      staticFile(relPath),
      (t) => {
        if (cancelled) {
          t.dispose();
          continueRender(handle);
          return;
        }
        t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.wrapS = THREE.ClampToEdgeWrapping;
        t.wrapT = THREE.ClampToEdgeWrapping;
        t.needsUpdate = true;
        loadedTex = t;
        setTex(t);
        continueRender(handle);
      },
      undefined,
      () => {
        if (!cancelled) setTex(null);
        continueRender(handle);
      },
    );
    return () => {
      cancelled = true;
      if (loadedTex) loadedTex.dispose();
    };
  }, [relPath, isColor]);

  return tex;
}

const DisplacedParallaxMeshInner: React.FC<{
  seed: string;
  colorPath?: string;
  depthMapPath?: string;
  accentHex: string;
  beatFrames: number;
  fps: number;
  isVertical: boolean;
  useRaymarchShader?: boolean;
}> = ({ seed, colorPath, depthMapPath, accentHex, beatFrames, fps, isVertical, useRaymarchShader = false }) => {
  const frame = useCurrentFrame();
  const t = Math.min(1, frame / Math.max(1, beatFrames));
  const enter = getCurveProgress(frame, fps, "SOFT_LAND", 16, 0);

  const colorTex = useOptionalTexture(colorPath, true);
  const depthTex = useOptionalTexture(depthMapPath, false);

  const hasRealDepth = Boolean(depthTex);
  const planeW = isVertical ? 3.2 : 5.6;
  const planeH = isVertical ? 5.6 : 3.2;

  const reliefGeo = useMemo(() => {
    if (hasRealDepth) {
      return new THREE.PlaneGeometry(planeW, planeH, 128, isVertical ? 224 : 128);
    }
    const geo = new THREE.PlaneGeometry(planeW, planeH, 28, 18);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const r1 = random(`${seed}-v-${i}`) * 0.1;
      const hill =
        Math.sin(x * 1.15 + 0.5) * Math.cos(y * 1.4) * 0.25 +
        Math.exp(-(x * x + y * y) * 0.35) * 0.35;
      pos.setZ(i, (hill + r1) * 0.75);
    }
    geo.computeVertexNormals();
    return geo;
  }, [hasRealDepth, planeW, planeH, isVertical, seed]);

  useEffect(() => () => reliefGeo.dispose(), [reliefGeo]);

  const camYaw = interpolate(t, [0, 1], hasRealDepth ? [-0.14, 0.14] : [-0.22, 0.2], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const camPitch = interpolate(t, [0, 1], hasRealDepth ? [-0.06, 0.05] : [-0.36, -0.24], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const zPush = interpolate(t, [0, 1], hasRealDepth ? [0.15, 0.78] : [-0.35, 0.58], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const raymarchMat = useMemo(() => {
    if (!useRaymarchShader || !colorTex || !depthTex) return null;
    return createDepthRaymarchMaterial(colorTex, depthTex, {
      strength: 0.044,
      zoom: 1.07,
      cameraMode: "steady",
      focusPlane: 0.5,
      steepnessFade: 0.7,
      vignette: 0.0,
    });
  }, [useRaymarchShader, colorTex, depthTex]);

  useEffect(() => () => raymarchMat?.dispose(), [raymarchMat]);

  if (raymarchMat && colorTex && depthTex) {
    updateDepthRaymarchUniforms(raymarchMat, camYaw * 4.5, camPitch * 4.5, 1.07 + t * 0.06, 0.5);
    return (
      <group>
        <mesh material={raymarchMat}>
          <planeGeometry args={[planeW, planeH, 1, 1]} />
        </mesh>
      </group>
    );
  }

  if (colorTex && depthTex) {
    return (
      <group position={[0, 0, zPush * enter]} rotation={[camPitch, camYaw, 0]}>
        <mesh geometry={reliefGeo} receiveShadow>
          <meshStandardMaterial
            map={colorTex}
            displacementMap={depthTex}
            displacementScale={0.92}
            displacementBias={-0.36}
            roughness={0.82}
            metalness={0.05}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>
    );
  }

  if (colorTex) {
    return (
      <group position={[0, 0, zPush * enter]} rotation={[camPitch * 0.5, camYaw * 0.7, 0]}>
        <mesh geometry={reliefGeo}>
          <meshStandardMaterial map={colorTex} roughness={0.78} metalness={0.08} />
        </mesh>
      </group>
    );
  }

  return (
    <group position={[0, -0.1, zPush * enter]} rotation={[camPitch, camYaw, 0]}>
      <mesh geometry={reliefGeo} receiveShadow castShadow>
        <meshStandardMaterial color="#1E293B" roughness={0.52} metalness={0.28} />
      </mesh>
      <mesh geometry={reliefGeo} position={[0, 0, 0.015]}>
        <meshBasicMaterial color={accentHex} wireframe transparent opacity={0.34} />
      </mesh>
    </group>
  );
};

export const DepthParallaxMesh3D: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));

  const enter = getCurveProgress(frame, fps, "SNAP_SETTLE", 14, 0);
  const driftScale = 1 + interpolate(frame, [0, beatFrames], [0, 0.08], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const panX = interpolate(frame, [0, beatFrames], [-16, 16], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const cutout = beat.visualData?.inpaintedPath || beat.visualData?.bgImagePath || beat.visualData?.cutoutPath;
  const depthMapPath = beat.visualData?.depthMapPath;
  const hasRealDepth = Boolean(depthMapPath && cutout);
  const fullBleedPlate = Boolean(cutout);
  const plateMotion = beat.visualData?.plateMotion || "zoom_in";
  const stamp = beat.visualData?.stampText || (hasRealDepth ? "DA2S 2.5D PARALLAX" : "DEPTH LAYER");
  const headline = beat.typography?.headline || beat.visualData?.statValue || "DEPTH LAYER";
  const statLabel = beat.visualData?.statLabel || (hasRealDepth ? "NEURAL DEPTH MESH" : "Z-PLANE RECONSTRUCTION");

  // Guaranteed crisp zero-blank-wireframe multi-plane photo parallax (`L003` + `L020` hardened):
  // Never rely on async THREE.TextureLoader inside SwANGLE <ThreeCanvas> when displaying hero plates —
  // EXCEPT when a beat explicitly opts into `useRaymarchShader: true` AND carries a real `depthMapPath`.
  if (fullBleedPlate && cutout && !(beat.visualData?.useRaymarchShader && depthMapPath)) {
    const p = Math.min(1, Math.max(0, frame / Math.max(1, beatFrames)));
    const scale =
      plateMotion === "zoom_out"
        ? interpolate(p, [0, 1], [1.14, 1.03])
        : plateMotion === "macro_top" || plateMotion === "macro_mid"
          ? interpolate(p, [0, 1], [1.18, 1.28])
          : interpolate(p, [0, 1], [1.03, 1.13]);
    const tx =
      plateMotion === "pan_up"
        ? interpolate(p, [0, 1], [-8, 8])
        : plateMotion === "pan_down"
          ? interpolate(p, [0, 1], [10, -10])
          : interpolate(p, [0, 1], [-18, 18]);
    const ty =
      plateMotion === "pan_up"
        ? interpolate(p, [0, 1], [28, -18])
        : plateMotion === "pan_down"
          ? interpolate(p, [0, 1], [-18, 28])
          : interpolate(p, [0, 1], [10, -12]);
    const rotY = interpolate(p, [0, 1], [-2.2, 2.2]);
    const rotX = interpolate(p, [0, 1], [0.8, -0.8]);
    return (
      <AbsoluteFill style={{ backgroundColor: palette.carbonBg || "#080A0E", overflow: "hidden", perspective: 1400 }}>
        <Img
          src={staticFile(cutout)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transformOrigin: "center 48%",
            transform: `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${scale.toFixed(4)}) rotateY(${rotY.toFixed(2)}deg) rotateX(${rotX.toFixed(2)}deg)`,
          }}
        />
        {/* Subtle feathered top/bottom readability scrim only — hero stays 100% razor sharp! */}
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            background:
              "linear-gradient(180deg, rgba(8,10,14,0.48) 0%, rgba(8,10,14,0.0) 26%, rgba(8,10,14,0.0) 68%, rgba(8,10,14,0.72) 100%)",
          }}
        />
        {/* Clean editorial glass telemetry callout */}
        <div
          style={{
            position: "absolute",
            top: isVertical ? 96 : 48,
            left: isVertical ? 56 : 64,
            maxWidth: isVertical ? width - 112 : Math.round(width * 0.44),
            borderLeft: `4px solid ${palette.accent || "#38BDF8"}`,
            backgroundColor: "rgba(8, 10, 14, 0.72)",
            padding: isVertical ? "14px 20px" : "12px 20px",
            opacity: Math.min(1, enter),
            transform: `translate3d(0, ${Math.round((1 - Math.min(1, enter)) * 18)}px, 0)`,
            zIndex: 14,
          }}
        >
          <HinglishText text={statLabel} sizePx={isVertical ? 18 : 15} variant="mono" weight={800} color={palette.accent || "#38BDF8"} />
          <div style={{ marginTop: 4 }}>
            <HinglishText text={headline} sizePx={isVertical ? 46 : 38} variant="display" weight={900} color="#F8FAFC" />
          </div>
          {beat.visualData?.caption && (
            <div style={{ marginTop: 6 }}>
              <HinglishText text={beat.visualData.caption} sizePx={isVertical ? 18 : 15} variant="mono" color="#CBD5E1" />
            </div>
          )}
        </div>
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ backgroundColor: palette.carbonBg, overflow: "hidden" }}>
      <PhysicalWorld3D
        preset={beat.visualData?.worldPreset || "noir-maquette"}
        cameraPos={hasRealDepth ? [0, 0, isVertical ? 5.6 : 4.2] : [0, 1.35, 5.4]}
        fov={36}
        lensCombo={beat.visualData?.lensCombo}
        hdriPath={beat.visualData?.hdriPath}
        showFloor={false}
        realismProfile={beat.visualData?.realismProfile}
        toneMapping={beat.visualData?.toneMapping}
        enablePostFx={beat.visualData?.enablePostFx}
      >
        <DisplacedParallaxMeshInner
          seed={beat.id}
          colorPath={cutout}
          depthMapPath={depthMapPath}
          accentHex={palette.accent}
          beatFrames={beatFrames}
          fps={fps}
          isVertical={isVertical}
          useRaymarchShader={Boolean(beat.visualData?.useRaymarchShader)}
        />
      </PhysicalWorld3D>

      {cutout && !hasRealDepth && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
            zIndex: 8,
            transform: `translate3d(${panX.toFixed(1)}px, 0, 0) scale(${driftScale.toFixed(4)})`,
          }}
        >
          <Img
            src={staticFile(cutout)}
            style={{
              maxWidth: isVertical ? "78%" : "44%",
              maxHeight: isVertical ? "50%" : "68%",
              objectFit: "contain",
              border: `3px solid ${palette.ink}`,
              boxShadow: `10px 10px 0 ${palette.ink}`,
            }}
          />
        </div>
      )}

      <div
        style={{
          position: "absolute",
          top: isVertical ? 88 : 42,
          left: isVertical ? 48 : 56,
          maxWidth: isVertical ? width - 96 : Math.round(width * 0.48),
          backgroundColor: palette.sheet,
          border: `2px solid ${palette.ink}`,
          boxShadow: `6px 6px 0 ${palette.ink}`,
          padding: isVertical ? "14px 18px" : "12px 18px",
          opacity: Math.min(1, enter),
          transform: `translate3d(0, ${Math.round((1 - Math.min(1, enter)) * 22)}px, 0)`,
          zIndex: 14,
        }}
      >
        <HinglishText text={`${stamp} // ${statLabel}`} sizePx={isVertical ? 16 : 13} variant="mono" weight={800} color={palette.danger} />
        <div style={{ marginTop: 4 }}>
          <HinglishText text={headline} sizePx={isVertical ? 42 : 32} variant="display" weight={900} color={palette.ink} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
