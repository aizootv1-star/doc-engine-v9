import React, { useMemo } from "react";
import { AbsoluteFill, Img, interpolate, random, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { HinglishText } from "../../core/HinglishTypography";
import { PhysicalWorld3D } from "../../core/PhysicalWorld3D";
import { getCurveProgress } from "../../core/motionCurves.v9";
import type { SceneModuleProps } from "../sceneTypes";

const DisplacedParallaxMeshInner: React.FC<{
  seed: string;
  accentHex: string;
  beatFrames: number;
  fps: number;
}> = ({ seed, accentHex, beatFrames, fps }) => {
  const frame = useCurrentFrame();
  const t = Math.min(1, frame / Math.max(1, beatFrames));
  const enter = getCurveProgress(frame, fps, "SOFT_LAND", 16, 0);

  const reliefGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(5.6, 3.4, 28, 18);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const r1 = random(`${seed}-v-${i}`) * 0.14;
      const hill =
        Math.sin(x * 1.15 + 0.5) * Math.cos(y * 1.4) * 0.42 +
        Math.exp(-(x * x + y * y) * 0.35) * 0.55;
      pos.setZ(i, (hill + r1) * 0.85);
    }
    geo.computeVertexNormals();
    return geo;
  }, [seed]);

  const camYaw = interpolate(t, [0, 1], [-0.24, 0.22], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const camPitch = interpolate(t, [0, 1], [-0.42, -0.28], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const zPush = interpolate(t, [0, 1], [-0.4, 0.65], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <group position={[0, -0.1, zPush * enter]} rotation={[camPitch, camYaw, 0]}>
      <mesh geometry={reliefGeo} receiveShadow castShadow>
        <meshStandardMaterial color="#1E293B" roughness={0.52} metalness={0.28} />
      </mesh>
      <mesh geometry={reliefGeo} position={[0, 0, 0.015]}>
        <meshBasicMaterial color={accentHex} wireframe transparent opacity={0.34} />
      </mesh>
      {/* Floating depth parallax focal slab */}
      <mesh position={[0, 0.15, 0.65]}>
        <boxGeometry args={[1.6, 0.96, 0.08]} />
        <meshStandardMaterial color={accentHex} roughness={0.25} metalness={0.65} />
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

  const cutout = beat.visualData?.bgImagePath || beat.visualData?.cutoutPath;
  const fullBleedPlate = Boolean(beat.visualData?.fullBleedPlate && cutout);
  const plateMotion = beat.visualData?.plateMotion || "zoom_in";
  const stamp = beat.visualData?.stampText || "2.5D DEPTH PARALLAX";
  const headline = beat.typography?.headline || beat.visualData?.statValue || "DEPTH LAYER";
  const statLabel = beat.visualData?.statLabel || "Z-PLANE RECONSTRUCTION";

  if (fullBleedPlate && cutout) {
    const p = Math.min(1, Math.max(0, frame / Math.max(1, beatFrames)));
    const scale =
      plateMotion === "zoom_out"
        ? interpolate(p, [0, 1], [1.14, 1.02])
        : plateMotion === "macro_top" || plateMotion === "macro_mid"
          ? interpolate(p, [0, 1], [1.22, 1.32])
          : interpolate(p, [0, 1], [1.02, 1.13]);
    const tx =
      plateMotion === "pan_up"
        ? interpolate(p, [0, 1], [-8, 8])
        : plateMotion === "pan_down"
          ? interpolate(p, [0, 1], [10, -10])
          : interpolate(p, [0, 1], [-12, 12]);
    const ty =
      plateMotion === "pan_up"
        ? interpolate(p, [0, 1], [44, -22])
        : plateMotion === "pan_down"
          ? interpolate(p, [0, 1], [-22, 34])
          : plateMotion === "macro_top"
            ? interpolate(p, [0, 1], [115, 75])
            : plateMotion === "macro_mid"
              ? interpolate(p, [0, 1], [-20, 28])
              : interpolate(p, [0, 1], [10, -14]);
    const rotDeg = interpolate(p, [0, 1], [-0.45, 0.45]);
    return (
      <AbsoluteFill style={{ backgroundColor: palette.carbonBg, overflow: "hidden" }}>
        <Img
          src={staticFile(cutout)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transformOrigin: "center 42%",
            transform: `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${scale.toFixed(4)}) rotate(${rotDeg.toFixed(2)}deg)`,
          }}
        />
        {/* Crisp localized bottom scrim so word-synced captions pop cleanly without crushing artwork */}
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            background:
              "linear-gradient(180deg, rgba(17,18,21,0.0) 0%, rgba(17,18,21,0.0) 64%, rgba(17,18,21,0.42) 84%, rgba(17,18,21,0.72) 100%)",
          }}
        />
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ backgroundColor: palette.carbonBg, overflow: "hidden" }}>
      <PhysicalWorld3D
        preset={beat.visualData?.worldPreset || "stratosphere-noon"}
        cameraPos={[0, 1.35, 5.4]}
        fov={36}
        lensCombo={beat.visualData?.lensCombo}
        showFloor={false}
      >
        <DisplacedParallaxMeshInner
          seed={beat.id}
          accentHex={palette.accent}
          beatFrames={beatFrames}
          fps={fps}
        />
      </PhysicalWorld3D>

      {cutout && (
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
