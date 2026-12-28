import React, { useEffect, useMemo } from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { HinglishText } from "../../core/HinglishTypography";
import { PhysicalWorld3D, WORLD_3D_PRESETS } from "../../core/PhysicalWorld3D";
import { getProceduralPbrMaps } from "../../core/proceduralPbrKit";
import type { SceneModuleProps } from "../sceneTypes";

const ORBIT_INCLINATIONS: Array<[number, number, number, string]> = [
  [0.96, 0.0, 0.0, "#38BDF8"],
  [0.96, 1.047, 0.25, "#38BDF8"],
  [0.96, 2.094, -0.25, "#38BDF8"],
  [-0.96, 0.52, 0.15, "#F59E0B"],
  [-0.96, 1.57, -0.15, "#38BDF8"],
  [0.42, 0.8, 0.4, "#7DD3FC"],
];

const GlobeStageInner: React.FC<{ beatFrames: number }> = ({ beatFrames }) => {
  const frame = useCurrentFrame();
  const t = Math.min(1, frame / Math.max(1, beatFrames));
  const globeTex = useMemo(() => {
    const cvs = document.createElement("canvas");
    cvs.width = 1024;
    cvs.height = 512;
    const ctx = cvs.getContext("2d");
    if (!ctx) return null;
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, "#0A1F38");
    grad.addColorStop(0.5, "#0B2E52");
    grad.addColorStop(1, "#081A30");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 512);
    // Clean cyan lat/lon geodesic grid
    ctx.strokeStyle = "rgba(56, 189, 248, 0.28)";
    ctx.lineWidth = 1.5;
    for (let x = 0; x <= 1024; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
    }
    for (let y = 0; y <= 512; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1024, y); ctx.stroke();
    }
    // Stylized matte landmass silhouettes (clean documentary cartography)
    ctx.fillStyle = "rgba(18, 72, 104, 0.85)";
    const blobs = [
      [210, 150, 110, 75], [270, 290, 58, 95], [520, 155, 115, 70],
      [545, 295, 70, 92], [735, 175, 145, 82], [835, 360, 58, 42],
    ];
    for (const [bx, by, rx, ry] of blobs) {
      ctx.beginPath(); ctx.ellipse(bx, by, rx, ry, -0.15, 0, Math.PI * 2); ctx.fill();
    }
    // India highlight pulse node
    ctx.fillStyle = "#F59E0B";
    ctx.beginPath(); ctx.arc(718, 224, 9, 0, Math.PI * 2); ctx.fill();
    const tex = new THREE.CanvasTexture(cvs);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, []);

  const orbitY = interpolate(t, [0, 1], [-0.42, 0.36], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const beaconScale = 1 + Math.sin(frame * 0.22) * 0.22;
  const globePbr = useMemo(() => getProceduralPbrMaps("stone_pores", 88, 256, 3), []);
  // Rayleigh-like atmospheric Fresnel glow shell (replaces flat wireframe!)
  const atmosMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uGlowColor: { value: new THREE.Color("#48BDF8") } },
        vertexShader:
          "varying vec3 vN; varying vec3 vV; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }",
        fragmentShader:
          "uniform vec3 uGlowColor; varying vec3 vN; varying vec3 vV; void main(){ float rim = pow(clamp(0.72 - dot(vN, vV), 0.0, 1.0), 3.2); gl_FragColor = vec4(uGlowColor * rim * 1.35, rim * 0.72); }",
      }),
    [],
  );
  useEffect(() => () => atmosMat.dispose(), [atmosMat]);

  return (
    <group position={[0.45, -0.08, 0]} rotation={[0.16, orbitY, 0]}>
      {/* Deep navy geodesic Earth sphere */}
      <mesh>
        <sphereGeometry args={[1.52, 64, 48]} />
        <meshPhysicalMaterial
          key={`globe-${globeTex ? 1 : 0}`}
          map={globeTex || undefined}
          roughnessMap={globePbr.roughnessMap}
          bumpMap={globePbr.bumpMap}
          bumpScale={0.02}
          color="#0D3558"
          roughness={0.48}
          metalness={0.0}
          clearcoat={0.32}
          clearcoatRoughness={0.2}
          ior={1.333}
        />
      </mesh>
      {/* Rayleigh atmospheric Fresnel halo */}
      <mesh material={atmosMat}>
        <sphereGeometry args={[1.66, 48, 36]} />
      </mesh>
      {/* 6 Orbital Planes + Moving Satellites */}
      {ORBIT_INCLINATIONS.map(([rx, ry, rz, col], idx) => {
        const satAngle = t * 2.4 + idx * 1.15;
        const r = 2.45;
        return (
          <group key={idx} rotation={[rx, ry, rz]}>
            <mesh>
              <torusGeometry args={[r, 0.012, 8, 96]} />
              <meshBasicMaterial color={col} transparent opacity={0.55} />
            </mesh>
            <mesh position={[Math.cos(satAngle) * r, Math.sin(satAngle) * r, 0]}>
              <boxGeometry args={[0.11, 0.06, 0.06]} />
              <meshStandardMaterial color="#F8FAFC" emissive={col} emissiveIntensity={1.2} />
            </mesh>
            <mesh position={[-Math.cos(satAngle) * r, -Math.sin(satAngle) * r, 0]}>
              <boxGeometry args={[0.11, 0.06, 0.06]} />
              <meshStandardMaterial color="#F8FAFC" emissive="#F59E0B" emissiveIntensity={1.1} />
            </mesh>
          </group>
        );
      })}
      {/* Signal target pulse ring */}
      <mesh position={[0.15, 0.36, 1.54]} scale={[beaconScale, beaconScale, 1]}>
        <torusGeometry args={[0.20, 0.016, 8, 32]} />
        <meshBasicMaterial color="#FACC15" />
      </mesh>
    </group>
  );
};

export const GlobeChokepoint3D: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const preset = beat.visualData?.worldPreset || "noir-maquette";
  const cfg = WORLD_3D_PRESETS[preset] || WORLD_3D_PRESETS["noir-maquette"];
  const cities = beat.visualData?.routeCities || ["GLOBAL HUB", "KEY NODE", "SUPPLY TARGET"];
  const statVal = beat.visualData?.statValue || "CORE NODE";
  const statLab = beat.visualData?.statLabel || "ORBITAL NETWORK";
  const headline = beat.typography?.headline || cities.join(" → ");

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#040812" }}>
      <PhysicalWorld3D preset={preset} cameraPos={[0, 0.55, isVertical ? 9.6 : 7.8]} fov={38} lensCombo={beat.visualData?.lensCombo} realismProfile={beat.visualData?.realismProfile} toneMapping={beat.visualData?.toneMapping} enablePostFx={beat.visualData?.enablePostFx} showFloor={false}>
        <GlobeStageInner beatFrames={beatFrames} />
      </PhysicalWorld3D>

      {/* Clean Editorial Callout Card */}
      <div
        style={{
          position: "absolute",
          top: isVertical ? 96 : 48,
          left: isVertical ? 54 : 64,
          right: isVertical ? 54 : undefined,
          maxWidth: isVertical ? undefined : 540,
          backgroundColor: "rgba(8, 12, 22, 0.84)",
          borderLeft: `4px solid ${palette.accent || cfg.accent}`,
          padding: isVertical ? "18px 22px" : "16px 22px",
          zIndex: 15,
        }}
      >
        <HinglishText text={statLab} sizePx={isVertical ? 22 : 16} variant="mono" weight={800} color={palette.accent || "#38BDF8"} />
        <div style={{ marginTop: 4 }}>
          <HinglishText text={statVal} sizePx={isVertical ? 54 : 46} variant="display" weight={900} color="#F8FAFC" />
        </div>
        <div style={{ marginTop: 4 }}>
          <HinglishText text={headline} sizePx={isVertical ? 26 : 20} variant="body" weight={700} color="#FACC15" />
        </div>
        {beat.visualData?.caption && (
          <div style={{ marginTop: 8 }}>
            <HinglishText text={beat.visualData.caption} sizePx={14} variant="mono" color="#94A3B8" />
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
