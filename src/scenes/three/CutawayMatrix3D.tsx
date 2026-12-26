import React, { useMemo } from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { HinglishText } from "../../core/HinglishTypography";
import { PhysicalWorld3D, RoundedBevelBox, WaveRibbon3D } from "../../core/PhysicalWorld3D";
import { getProceduralPbrMaps } from "../../core/proceduralPbrKit";
import { analyticalSpring } from "../../core/motionCurves.v9";
import type { SceneModuleProps } from "../sceneTypes";

const CutawayMatrixInner: React.FC<{ beatFrames: number; fps: number }> = ({ beatFrames, fps }) => {
  const frame = useCurrentFrame();
  const sec = frame / Math.max(1, fps);
  const t = Math.min(1, frame / Math.max(1, beatFrames));
  const siliconMaps = useMemo(() => getProceduralPbrMaps("anodized_carbon", 23, 256, 2), []);
  const metalMaps = useMemo(() => getProceduralPbrMaps("brushed_metal", 41, 256, 2), []);

  const explode = analyticalSpring(Math.max(0, sec - 0.15), { stiffness: 120, damping: 16 });
  const rotY = interpolate(t, [0, 1], [-0.45, 0.38], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  // Glowing attention/electron signal conduit curves between layer slabs
  const conduitCurve = useMemo(() => {
    return new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.35, 0.2, 0.2),
      new THREE.Vector3(-0.45, 1.35, 0.45),
      new THREE.Vector3(0.45, 1.35, 0.45),
      new THREE.Vector3(1.35, 0.2, 0.2),
    ]);
  }, []);
  const tubeGeo = useMemo(() => new THREE.TubeGeometry(conduitCurve, 32, 0.03, 8, false), [conduitCurve]);
  const packetPt = conduitCurve.getPointAt((frame % 45) / 45);

  const tokens = [
    { x: -1.35, color: "#38BDF8" },
    { x: -0.45, color: "#10B981" },
    { x: 0.45, color: "#F59E0B" },
    { x: 1.35, color: "#EF4444" },
  ];

  return (
    <group position={[0, -0.35, 0]} rotation={[0.28, rotY, 0]}>
      {/* Base Silicon / Substrate Wafer (PBR micro-noise + clearcoat gloss) */}
      <RoundedBevelBox args={[4.2, 0.22, 2.0]} radius={0.03} position={[0, -0.55 - explode * 0.35, 0]}>
        <meshPhysicalMaterial
          color="#1E293B"
          map={siliconMaps.albedoMap}
          roughnessMap={siliconMaps.roughnessMap}
          normalMap={siliconMaps.normalMap}
          bumpMap={siliconMaps.bumpMap}
          bumpScale={0.015}
          roughness={0.38}
          metalness={0.0}
          clearcoat={0.78}
          clearcoatRoughness={0.12}
        />
      </RoundedBevelBox>
      {/* Mid Routing Layer (true brushed metal PBR) */}
      <RoundedBevelBox args={[3.9, 0.16, 1.8]} radius={0.025} position={[0, -0.15, 0]}>
        <meshPhysicalMaterial
          color="#475569"
          roughnessMap={metalMaps.roughnessMap}
          normalMap={metalMaps.normalMap}
          bumpMap={metalMaps.bumpMap}
          bumpScale={0.012}
          roughness={0.32}
          metalness={1.0}
        />
      </RoundedBevelBox>
      {/* 4 Active Logic / Token Cubes */}
      {tokens.map((tok, i) => (
        <RoundedBevelBox key={i} args={[0.62, 0.46, 0.62]} radius={0.04} position={[tok.x, 0.22 + explode * 0.25, 0]}>
          <meshPhysicalMaterial
            color={tok.color}
            roughnessMap={siliconMaps.roughnessMap}
            normalMap={siliconMaps.normalMap}
            roughness={0.28}
            metalness={0.0}
            clearcoat={0.82}
            clearcoatRoughness={0.1}
          />
        </RoundedBevelBox>
      ))}
      {/* Glowing Attention / Electron Arc (depthWrite safe under DoF) */}
      <mesh geometry={tubeGeo}>
        <meshBasicMaterial color="#FACC15" depthWrite />
      </mesh>
      <WaveRibbon3D
        from={[-1.35, 0.52, 0]}
        to={[1.35, 0.52, 0]}
        amplitude={0.18 + explode * 0.08}
        frequency={2.5}
        phase={sec * 5.0}
        radius={0.02}
        color="#38BDF8"
      />
      {/* Traveling Data Packet */}
      <mesh position={[packetPt.x, packetPt.y, packetPt.z]}>
        <sphereGeometry args={[0.09, 12, 12]} />
        <meshBasicMaterial color="#FFFFFF" depthWrite />
      </mesh>
    </group>
  );
};

export const CutawayMatrix3D: React.FC<SceneModuleProps> = ({ beat }) => {
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const preset = beat.visualData?.worldPreset || "noir-maquette";
  const headline = beat.typography?.headline || beat.visualData?.statLabel || "ARCHITECTURE FLOW";
  const statVal = beat.visualData?.statValue || "CORE CHANNEL";

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <PhysicalWorld3D
        preset={preset}
        cameraPos={[0, 1.8, 6.0]}
        fov={36}
        lensCombo={beat.visualData?.lensCombo}
        showFloor={false}
        splatPath={beat.visualData?.splatPath}
        realismProfile={beat.visualData?.realismProfile}
        toneMapping={beat.visualData?.toneMapping}
        enablePostFx={beat.visualData?.enablePostFx}
        enableN8ao={beat.visualData?.enableN8ao}
        enableDof={beat.visualData?.enableDof}
      >
        <CutawayMatrixInner beatFrames={beatFrames} fps={fps} />
      </PhysicalWorld3D>

      <div
        style={{
          position: "absolute",
          top: isVertical ? 96 : 44,
          left: isVertical ? 54 : 56,
          backgroundColor: "rgba(9, 14, 22, 0.86)",
          border: "2px solid #38BDF8",
          padding: "14px 20px",
          zIndex: 15,
        }}
      >
        <HinglishText text={headline} sizePx={isVertical ? 20 : 16} variant="mono" weight={800} color="#38BDF8" />
        <div style={{ marginTop: 4 }}>
          <HinglishText text={statVal} sizePx={isVertical ? 46 : 38} variant="display" weight={900} color="#F8FAFC" />
        </div>
      </div>
    </AbsoluteFill>
  );
};
