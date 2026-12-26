import React, { useMemo } from "react";
import { AbsoluteFill, interpolate, random, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { HinglishText } from "../../core/HinglishTypography";
import { PhysicalWorld3D } from "../../core/PhysicalWorld3D";
import { getProceduralPbrMaps } from "../../core/proceduralPbrKit";
import { getCurveProgress } from "../../core/motionCurves.v9";
import type { SceneModuleProps } from "../sceneTypes";

const TerrainReliefInner: React.FC<{
  seed: string;
  peaks: number[];
  accentHex: string;
  dangerHex: string;
  beatFrames: number;
  fps: number;
}> = ({ seed, peaks, accentHex, dangerHex, beatFrames, fps }) => {
  const frame = useCurrentFrame();
  const t = Math.min(1, frame / Math.max(1, beatFrames));
  const lift = getCurveProgress(frame, fps, "GLIDE", 18, 0);

  const terrainGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(7.2, 5.2, 44, 32);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const basePeaks = peaks.length ? peaks : [1.0, 0.72, 1.35];
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const ridge1 = Math.exp(-((x + 1.4) ** 2 + (z - 0.5) ** 2) * 0.65) * basePeaks[0 % basePeaks.length];
      const ridge2 = Math.exp(-((x - 1.5) ** 2 + (z + 0.7) ** 2) * 0.75) * basePeaks[1 % basePeaks.length];
      const ridge3 = Math.exp(-(x ** 2 + z ** 2) * 0.45) * basePeaks[2 % basePeaks.length];
      const noise = (random(`${seed}-t-${i}`) - 0.5) * 0.12;
      pos.setY(i, Math.max(0, ridge1 + ridge2 + ridge3 + noise));
    }
    geo.computeVertexNormals();
    return geo;
  }, [seed, peaks]);

  const yaw = interpolate(t, [0, 1], [-0.45, 0.35], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const dollyZ = interpolate(t, [0, 1], [-0.6, 0.9], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const beaconHeight = 0.9 * lift;

  const terrainMaps = useMemo(() => getProceduralPbrMaps("stone_pores", 53, 256, 3), []);

  return (
    <group position={[0, -0.55, dollyZ]} rotation={[0.16, yaw, 0]} scale={[1, Math.max(0.15, lift), 1]}>
      <mesh geometry={terrainGeo}>
        <meshPhysicalMaterial
          color="#182232"
          map={terrainMaps.albedoMap}
          roughnessMap={terrainMaps.roughnessMap}
          normalMap={terrainMaps.normalMap}
          bumpMap={terrainMaps.bumpMap}
          bumpScale={0.02}
          roughness={0.78}
          metalness={0.0}
        />
      </mesh>
      <mesh geometry={terrainGeo} position={[0, 0.018, 0]}>
        <meshBasicMaterial color={accentHex} wireframe transparent opacity={0.42} />
      </mesh>

      {/* Strategic Coordinate Beacons */}
      {[
        { pos: [-1.4, 0.62, 0.5] as [number, number, number], col: dangerHex },
        { pos: [1.5, 0.48, -0.7] as [number, number, number], col: "#FACC15" },
      ].map((b, idx) => (
        <group key={idx} position={[b.pos[0], b.pos[1] + beaconHeight * 0.5, b.pos[2]]}>
          <mesh>
            <cylinderGeometry args={[0.045, 0.045, beaconHeight, 12]} />
            <meshBasicMaterial color={b.col} />
          </mesh>
          <mesh position={[0, beaconHeight * 0.55, 0]}>
            <sphereGeometry args={[0.13, 14, 14]} />
            <meshBasicMaterial color={b.col} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

export const TerrainMap3D: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const peaks = beat.visualData?.terrainPeaks || [1.15, 0.85, 1.38];
  const cities = beat.visualData?.routeCities || ["ORIGIN", "CORRIDOR", "DESTINATION"];
  const stamp = beat.visualData?.stampText || "3D RELIEF // TOPOGRAPHY";
  const headline = beat.typography?.headline || beat.visualData?.statValue || cities.join(" -> ");

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#0B1320" }}>
      <PhysicalWorld3D
        preset={beat.visualData?.worldPreset || "stratosphere-noon"}
        cameraPos={[0, 2.5, 6.2]}
        fov={35}
        lensCombo={beat.visualData?.lensCombo}
        realismProfile={beat.visualData?.realismProfile}
        toneMapping={beat.visualData?.toneMapping}
        enablePostFx={beat.visualData?.enablePostFx}
        showFloor={false}
      >
        <TerrainReliefInner
          seed={beat.id}
          peaks={peaks}
          accentHex={palette.accent}
          dangerHex={palette.danger}
          beatFrames={beatFrames}
          fps={fps}
        />
      </PhysicalWorld3D>

      <div
        style={{
          position: "absolute",
          top: isVertical ? 88 : 42,
          left: isVertical ? 48 : 56,
          maxWidth: isVertical ? width - 96 : Math.round(width * 0.52),
          backgroundColor: "rgba(11, 19, 32, 0.88)",
          border: `2px solid ${palette.accent}`,
          boxShadow: `6px 6px 0 ${palette.danger}`,
          padding: isVertical ? "14px 20px" : "12px 18px",
          zIndex: 14,
        }}
      >
        <HinglishText text={stamp} sizePx={isVertical ? 17 : 13} variant="mono" weight={800} color="#7DD3FC" />
        <div style={{ marginTop: 4 }}>
          <HinglishText text={headline} sizePx={isVertical ? 42 : 34} variant="display" weight={900} color="#F8FAFC" />
        </div>
      </div>
    </AbsoluteFill>
  );
};
