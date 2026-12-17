import React, { useMemo } from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { HinglishText } from "../../core/HinglishTypography";
import { PhysicalWorld3D, WORLD_3D_PRESETS, getProceduralCanvasTexture } from "../../core/PhysicalWorld3D";
import type { SceneModuleProps } from "../sceneTypes";

const GlobeStageInner: React.FC<{ beatFrames: number }> = ({ beatFrames }) => {
  const frame = useCurrentFrame();
  const t = Math.min(1, frame / Math.max(1, beatFrames));
  const globeTex = useMemo(() => getProceduralCanvasTexture("ocean_grid", 7), []);

  const routeTubeGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.75, 0.2, 2.02),
      new THREE.Vector3(-0.22, 0.08, 2.16),
      new THREE.Vector3(0.32, -0.08, 2.15),
      new THREE.Vector3(0.88, -0.22, 1.98),
    ]);
    return new THREE.TubeGeometry(curve, 36, 0.032, 8, false);
  }, []);

  const tankerPos = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.75, 0.2, 2.02),
      new THREE.Vector3(-0.22, 0.08, 2.16),
      new THREE.Vector3(0.32, -0.08, 2.15),
      new THREE.Vector3(0.88, -0.22, 1.98),
    ]);
    return (u: number) => curve.getPointAt(Math.max(0, Math.min(1, u)));
  }, []);

  const orbitY = interpolate(t, [0, 1], [-0.32, 0.24], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const pushZ = interpolate(t, [0, 1], [-0.45, 0.72], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const beaconScale = 1 + Math.sin(frame * 0.22) * 0.24;
  const pt = tankerPos(Math.min(0.96, 0.08 + t * 0.86));

  return (
    <group position={[0, -0.25, pushZ]} rotation={[0.18, orbitY, 0]}>
      {/* Bathymetry relief sphere */}
      <mesh>
        <sphereGeometry args={[2.12, 40, 32]} />
        <meshStandardMaterial
          map={globeTex || undefined}
          roughness={0.62}
          metalness={0.14}
        />
      </mesh>
      {/* Atmosphere Fresnel rim ring */}
      <mesh rotation={[0, 0, 0]}>
        <sphereGeometry args={[2.17, 32, 24]} />
        <meshBasicMaterial color="#38BDF8" transparent opacity={0.14} wireframe />
      </mesh>
      {/* Maritime chokepoint arc */}
      <mesh geometry={routeTubeGeo}>
        <meshStandardMaterial color="#FF4A32" emissive="#C8321A" emissiveIntensity={0.65} roughness={0.35} />
      </mesh>
      {/* Chokepoint radar pulse ring */}
      <mesh position={[0.05, 0.0, 2.18]} scale={[beaconScale, beaconScale, 1]}>
        <torusGeometry args={[0.24, 0.014, 8, 32]} />
        <meshBasicMaterial color="#FACC15" />
      </mesh>
      {/* Moving tanker / cargo node */}
      <mesh position={[pt.x, pt.y, pt.z]}>
        <sphereGeometry args={[0.085, 14, 14]} />
        <meshStandardMaterial color="#FACC15" emissive="#F59E0B" emissiveIntensity={0.8} />
      </mesh>
    </group>
  );
};

export const GlobeChokepoint3D: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const preset = beat.visualData?.worldPreset || "sunset-ocean";
  const cfg = WORLD_3D_PRESETS[preset];
  const cities = beat.visualData?.routeCities || ["GLOBAL HUB", "KEY NODE", "SUPPLY TARGET"];
  const statVal = beat.visualData?.statValue || "CORE NODE";
  const statLab = beat.visualData?.statLabel || "NETWORK CHOKEPOINT";
  const headline = beat.typography?.headline || cities.join(" → ");

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <PhysicalWorld3D preset={preset} cameraPos={[0, 0.65, 5.1]} fov={38} lensCombo={beat.visualData?.lensCombo} showFloor={false}>
        <GlobeStageInner beatFrames={beatFrames} />
      </PhysicalWorld3D>

      {/* Top Editorial Callout Card (zero heavy clutter) */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? 96 : 44,
          left: isVertical ? 54 : 56,
          right: isVertical ? 54 : undefined,
          maxWidth: isVertical ? undefined : 620,
          backgroundColor: "rgba(9, 25, 33, 0.88)",
          border: `2px solid ${cfg.accent}`,
          boxShadow: "6px 6px 0 rgba(0,0,0,0.65)",
          padding: isVertical ? "18px 22px" : "14px 20px",
          zIndex: 15,
        }}
      >
        <HinglishText text={statLab} sizePx={isVertical ? 22 : 16} variant="mono" weight={800} color="#71E9ED" />
        <div style={{ marginTop: 4 }}>
          <HinglishText text={statVal} sizePx={isVertical ? 54 : 44} variant="display" weight={900} color="#FBF8F0" />
        </div>
        <div style={{ marginTop: 4 }}>
          <HinglishText text={headline} sizePx={isVertical ? 26 : 19} variant="mono" color={palette.accent || "#FACC15"} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
