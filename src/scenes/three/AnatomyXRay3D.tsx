import React, { useEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { HairlineCallout, IllustrationBadge } from "../../core/EditorialReelKit";
import { createWetTissueMaterial, paintOrganicTissueColors } from "../../core/ctOrganicTissueKit";
import { ForceArrow3D } from "../../core/DiegeticVfxKit";
import { createGltfLoader } from "../../core/gltfLoaderFactory";
import { HinglishText } from "../../core/HinglishTypography";
import { PhysicalWorld3D } from "../../core/PhysicalWorld3D";
import { getProceduralPbrMaps } from "../../core/proceduralPbrKit";
import { getCurveProgress } from "../../core/motionCurves.v9";
import {
  freezeRampProgress,
  impactRippleState,
  lightingColorsForPreset,
  pickScaleBandFromText,
  wormholePortalScale,
  type ZackLightingPreset,
} from "../../core/zackCinemaMath";
import type { SceneModuleProps } from "../sceneTypes";

const GlbAnatomyOverlay: React.FC<{ glbPath: string; xraySlice: boolean; sliceP: number }> = ({
  glbPath,
  xraySlice,
  sliceP,
}) => {
  const [group, setGroup] = useState<THREE.Group | null>(null);
  const xrayMatsRef = useRef<THREE.MeshPhysicalMaterial[]>([]);
  const clipPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(-1, 0, 0), 2.0), []);

  // Load GLB ONLY once per glbPath/xraySlice (never reload on per-frame sliceP!)
  useEffect(() => {
    let cancelled = false;
    const handle = delayRender(`Anatomy GLB load: ${glbPath}`);
    const loader = createGltfLoader();
    loader.load(
      staticFile(glbPath),
      (gltf) => {
        if (cancelled) {
          continueRender(handle);
          return;
        }
        const root = gltf.scene;
        const box = new THREE.Box3().setFromObject(root);
        if (!box.isEmpty()) {
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          const s = 2.6 / Math.max(size.x, size.y, size.z, 0.001);
          root.scale.setScalar(s);
          root.position.set(-center.x * s, -center.y * s, -center.z * s);
        }
        const mats: THREE.MeshPhysicalMaterial[] = [];
        if (xraySlice) {
          root.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const mesh = child as THREE.Mesh;
              const mat = new THREE.MeshPhysicalMaterial({
                color: "#38BDF8",
                roughness: 0.25,
                metalness: 0.1,
                transparent: true,
                opacity: 0.85,
                side: THREE.DoubleSide,
                clippingPlanes: [clipPlane],
                clipShadows: true,
              });
              mesh.material = mat;
              mats.push(mat);
            }
          });
        } else {
          // Real wet organic tissue shader for non-sliced CC BY 4.0 CT-scan GLBs (ctOrganicTissueKit)
          const tissueMat = createWetTissueMaterial("heart_myocardium");
          const arteryMat = createWetTissueMaterial("artery");
          const veinMat = createWetTissueMaterial("vein");
          root.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const mesh = child as THREE.Mesh;
              const nm = mesh.name.toLowerCase();
              const preset =
                nm.includes("vein") || nm.includes("vena") || nm.includes("cava")
                  ? "vein"
                  : nm.includes("aorta") || nm.includes("artery") || nm.includes("trunk")
                    ? "artery"
                    : "heart_myocardium";
              paintOrganicTissueColors(mesh.geometry, preset);
              mesh.material = preset === "vein" ? veinMat : preset === "artery" ? arteryMat : tissueMat;
            }
          });
          mats.push(tissueMat, arteryMat, veinMat);
        }
        xrayMatsRef.current = mats;
        setGroup(root);
        continueRender(handle);
      },
      undefined,
      () => continueRender(handle),
    );
    return () => {
      cancelled = true;
      for (const m of xrayMatsRef.current) m.dispose();
      xrayMatsRef.current = [];
    };
  }, [glbPath, xraySlice, clipPlane]);

  // Update cutaway plane & opacity cheaply every frame with zero GLB reload
  useEffect(() => {
    clipPlane.constant = interpolate(sliceP, [0, 1], [1.6, -0.15], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    for (const mat of xrayMatsRef.current) {
      mat.opacity = 0.42 + (1 - sliceP) * 0.45;
      mat.wireframe = sliceP > 0.72;
    }
  }, [sliceP, clipPlane]);

  if (!group) return null;
  return <primitive object={group} />;
};

const ProceduralAnatomyInner: React.FC<{
  organ: string;
  glbPath?: string;
  xraySlice: boolean;
  impactRipple: boolean;
  portalRing: boolean;
  freezeDemo: boolean;
  accentHex: string;
  dangerHex: string;
  beatFrames: number;
  fps: number;
}> = ({ organ, glbPath, xraySlice, impactRipple, portalRing, freezeDemo, accentHex, dangerHex, beatFrames, fps }) => {
  const frame = useCurrentFrame();
  const sec = frame / Math.max(1, fps);
  const rawT = Math.min(1, frame / Math.max(1, beatFrames));
  const ramp = freezeDemo ? freezeRampProgress(rawT) : { effectiveT: rawT, isFrozen: false, simSpeed: 1 };
  const t = rawT;
  const bioSec = freezeDemo ? ramp.effectiveT * (beatFrames / Math.max(1, fps)) : sec;
  const enter = getCurveProgress(frame, fps, "POP_OVER", 18, 0);

  const yaw = interpolate(t, [0, 1], [-0.55, 0.85], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const zoomPush = interpolate(t, [0, 1], [-0.35, 0.65], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const sliceP = xraySlice ? interpolate(t, [0.15, 0.72], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;

  // Organ physiological beat (heartbeat for heart, breathing cycle for lungs; pauses cleanly during freezeDemo!)
  const tissueMaps = useMemo(() => getProceduralPbrMaps("stone_pores", 88, 256, 2), []);
  const heartPulse = 1 + 0.08 * Math.pow(Math.max(0, Math.sin(bioSec * 5.2)), 2);
  const lungBreath = 1 + 0.07 * Math.sin(bioSec * 2.4);
  const ripple = impactRippleState(bioSec, 0.95, 0.42, 2.35);
  const portal = wormholePortalScale(t, sec);

  return (
    <group position={[0, 0, zoomPush]} rotation={[0.14, yaw, 0]} scale={Math.max(0.25, Math.min(1.12, enter))}>
      {/* Semi-transparent anatomical X-Ray body shell cutaway */}
      <mesh position={[0, -0.08, 0]}>
        <cylinderGeometry args={[1.45, 1.25, 2.75, 28, 1, true, 0, xraySlice ? Math.PI * (2 - sliceP * 0.95) : Math.PI * 2]} />
        <meshPhysicalMaterial
          color="#93C5FD"
          roughness={0.28}
          transparent
          opacity={xraySlice ? 0.22 : 0.34}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, -0.08, 0]}>
        <cylinderGeometry args={[1.48, 1.28, 2.75, 20, 4, true]} />
        <meshBasicMaterial color={accentHex} wireframe transparent opacity={0.18} />
      </mesh>

      {glbPath ? (
        <GlbAnatomyOverlay glbPath={glbPath} xraySlice={xraySlice} sliceP={sliceP} />
      ) : organ === "lungs" ? (
        <group scale={[lungBreath, lungBreath * 0.98, lungBreath]}>
          {/* Trachea */}
          <mesh position={[0, 0.95, 0]}>
            <cylinderGeometry args={[0.13, 0.13, 0.9, 16]} />
            <meshPhysicalMaterial color="#CBD5E1" roughnessMap={tissueMaps.roughnessMap} bumpMap={tissueMaps.bumpMap} bumpScale={0.012} roughness={0.38} clearcoat={0.35} sheen={0.35} />
          </mesh>
          {/* Left Lung Lobe */}
          <mesh position={[-0.58, 0.05, 0]} scale={[0.68, 1.35, 0.72]} rotation={[0, 0, 0.18]} castShadow>
            <sphereGeometry args={[0.72, 32, 24]} />
            <meshPhysicalMaterial color="#FB7185" roughnessMap={tissueMaps.roughnessMap} normalMap={tissueMaps.normalMap} bumpMap={tissueMaps.bumpMap} bumpScale={0.02} roughness={0.36} metalness={0.0} clearcoat={0.55} clearcoatRoughness={0.22} sheen={0.48} sheenColor="#FECDD3" />
          </mesh>
          {/* Right Lung Lobe */}
          <mesh position={[0.58, 0.05, 0]} scale={[0.74, 1.4, 0.76]} rotation={[0, 0, -0.18]} castShadow>
            <sphereGeometry args={[0.74, 32, 24]} />
            <meshPhysicalMaterial color="#F43F5E" roughnessMap={tissueMaps.roughnessMap} normalMap={tissueMaps.normalMap} bumpMap={tissueMaps.bumpMap} bumpScale={0.02} roughness={0.36} metalness={0.0} clearcoat={0.55} clearcoatRoughness={0.22} sheen={0.48} sheenColor="#FECDD3" />
          </mesh>
        </group>
      ) : organ === "brain" ? (
        <group position={[0, 0.1, 0]}>
          <mesh position={[-0.36, 0, 0]} scale={[0.85, 1.0, 1.18]} castShadow>
            <sphereGeometry args={[0.64, 32, 24]} />
            <meshPhysicalMaterial color="#FDBA74" roughnessMap={tissueMaps.roughnessMap} normalMap={tissueMaps.normalMap} bumpMap={tissueMaps.bumpMap} bumpScale={0.032} roughness={0.45} metalness={0.0} clearcoat={0.42} sheen={0.35} />
          </mesh>
          <mesh position={[0.36, 0, 0]} scale={[0.85, 1.0, 1.18]} castShadow>
            <sphereGeometry args={[0.64, 32, 24]} />
            <meshPhysicalMaterial color="#FB923C" roughnessMap={tissueMaps.roughnessMap} normalMap={tissueMaps.normalMap} bumpMap={tissueMaps.bumpMap} bumpScale={0.032} roughness={0.45} metalness={0.0} clearcoat={0.42} sheen={0.35} />
          </mesh>
          <mesh position={[0, 0.15, 0]}>
            <sphereGeometry args={[0.92, 18, 14]} />
            <meshBasicMaterial color={accentHex} wireframe transparent opacity={0.32} />
          </mesh>
        </group>
      ) : organ === "kidney" ? (
        <group>
          <mesh position={[-0.56, 0.05, 0]} rotation={[0, 0, -0.25]} scale={[0.65, 1.15, 0.55]} castShadow>
            <sphereGeometry args={[0.58, 28, 22]} />
            <meshPhysicalMaterial color="#B91C1C" roughnessMap={tissueMaps.roughnessMap} normalMap={tissueMaps.normalMap} bumpMap={tissueMaps.bumpMap} bumpScale={0.018} roughness={0.3} metalness={0.0} clearcoat={0.62} clearcoatRoughness={0.18} sheen={0.38} />
          </mesh>
          <mesh position={[0.56, 0.05, 0]} rotation={[0, 0, 0.25]} scale={[0.65, 1.15, 0.55]} castShadow>
            <sphereGeometry args={[0.58, 28, 22]} />
            <meshPhysicalMaterial color="#DC2626" roughnessMap={tissueMaps.roughnessMap} normalMap={tissueMaps.normalMap} bumpMap={tissueMaps.bumpMap} bumpScale={0.018} roughness={0.3} metalness={0.0} clearcoat={0.62} clearcoatRoughness={0.18} sheen={0.38} />
          </mesh>
        </group>
      ) : (
        /* Default Flagship Organ: Beating Heart + Major Vessels (moist organic PBR micro-tissue) */
        <group scale={[heartPulse, heartPulse, heartPulse]} rotation={[0, 0, -0.14]}>
          <mesh scale={[0.88, 1.18, 0.78]} castShadow>
            <sphereGeometry args={[0.74, 36, 28]} />
            <meshPhysicalMaterial color="#D62448" roughnessMap={tissueMaps.roughnessMap} normalMap={tissueMaps.normalMap} bumpMap={tissueMaps.bumpMap} bumpScale={0.022} roughness={0.28} metalness={0.0} clearcoat={0.72} clearcoatRoughness={0.16} sheen={0.45} sheenColor="#FDA4AF" />
          </mesh>
          {/* Aorta Arch & Pulmonary Vessels */}
          <mesh position={[0.12, 0.72, 0]} rotation={[0, 0, -0.2]} castShadow>
            <torusGeometry args={[0.38, 0.11, 16, 32, Math.PI]} />
            <meshPhysicalMaterial color="#E04444" roughnessMap={tissueMaps.roughnessMap} normalMap={tissueMaps.normalMap} roughness={0.3} metalness={0.0} clearcoat={0.6} />
          </mesh>
          <mesh position={[-0.36, 0.65, 0.18]} rotation={[0.2, 0, 0.35]} castShadow>
            <cylinderGeometry args={[0.11, 0.13, 0.72, 16]} />
            <meshPhysicalMaterial color="#2563EB" roughnessMap={tissueMaps.roughnessMap} normalMap={tissueMaps.normalMap} roughness={0.34} metalness={0.0} clearcoat={0.55} />
          </mesh>
        </group>
      )}

      {/* Zack D. 3D Cinema Red Force-Impact Shockwave Ring (deterministic impactRippleState) */}
      {impactRipple && (
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} scale={[ripple.scale, ripple.scale, 1]}>
          <ringGeometry args={[0.88, 1.0, 48]} />
          <meshBasicMaterial color={dangerHex} transparent opacity={ripple.opacity} side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* Optional Glowing Ring Wormhole Portal (R3D_2 single-take match-cut / scale jump) */}
      {portalRing && (
        <mesh position={[0, 0.06, portal.zOffset]} scale={[portal.ringScale, portal.ringScale, 1]}>
          <torusGeometry args={[1.38, 0.042, 16, 64]} />
          <meshBasicMaterial color={accentHex} transparent opacity={portal.glowOpacity} />
        </mesh>
      )}
      {/* Optional Diegetic 3D Flow Vector Arrow (b3_08 / b3_11 explain-by-showing) */}
      {impactRipple && !portalRing && (
        <ForceArrow3D from={[-0.92, -0.45, 0.85]} to={[-0.45, 0.58, 0.85]} color={accentHex} radius={0.032} pulseSec={sec} />
      )}
    </group>
  );
};

/**
 * Zack D. 3D Cinema Cutaway Stage (config/ZACK_D_3D_DNA.json):
 * - Zero boxed HUD cards (bare floating typography + optional HairlineCallout + IllustrationBadge).
 * - Supports optional `.glb` override (`glbPropPath`, e.g. BodyParts3D CC BY 4.0) without per-frame reload.
 * - Deterministic force-ripple shockwave (`impactRippleState`), freeze-frame ramp (`freezeDemo`),
 *   and glowing wormhole portal ring (`portalRing`) across overcast/cyan/noir/vacuum presets.
 */
export const AnatomyXRay3D: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));

  const organ = beat.visualData?.organPreset || "heart";
  const xraySlice = beat.visualData?.xraySlice ?? true;
  const impactRipple = beat.visualData?.impactRipple ?? true;
  const portalRing = beat.visualData?.portalRing ?? false;
  const freezeDemo = beat.visualData?.freezeDemo ?? false;
  const showIllustration = beat.visualData?.illustrationBadge ?? true;
  const calloutLabel = beat.visualData?.calloutLabel;
  const headline = beat.typography?.headline || beat.visualData?.statValue || "";
  const scaleBand = beat.visualData?.scaleBand || pickScaleBandFromText(`${organ} ${headline}`);
  const lightingPreset: ZackLightingPreset =
    beat.visualData?.zackLightingPreset ||
    (scaleBand === "deep_space_cosmic" || scaleBand === "earth_atmosphere_orbital"
      ? "deep_space_vacuum"
      : scaleBand === "tabletop_macro_demo"
        ? "dark_noir_macro"
        : scaleBand === "quantum_micro"
          ? "bright_physics_cyan"
          : "overcast_cinema_zack");
  const lc = lightingColorsForPreset(lightingPreset);
  const stamp = beat.visualData?.stampText || "";

  return (
    <AbsoluteFill style={{ backgroundColor: lc.bg, overflow: "hidden" }}>
      <PhysicalWorld3D
        preset={beat.visualData?.worldPreset || "stratosphere-noon"}
        cameraPos={[0, 0.45, 5.1]}
        fov={35}
        lensCombo={beat.visualData?.lensCombo}
        realismProfile={beat.visualData?.realismProfile}
        toneMapping={beat.visualData?.toneMapping}
        enablePostFx={beat.visualData?.enablePostFx}
        showFloor={false}
      >
        <ProceduralAnatomyInner
          organ={organ}
          glbPath={beat.visualData?.glbPropPath}
          xraySlice={xraySlice}
          impactRipple={impactRipple}
          portalRing={portalRing}
          freezeDemo={freezeDemo}
          accentHex={lc.accent}
          dangerHex={palette.danger}
          beatFrames={beatFrames}
          fps={fps}
        />
      </PhysicalWorld3D>

      {/* ZERO boxed HUD cards: bare typographic headline w/ soft drop shadow only (VIRAL_REEL_DNA) */}
      {(stamp || headline) && (
        <div
          style={{
            position: "absolute",
            top: isVertical ? 116 : 48,
            left: isVertical ? 56 : 64,
            right: isVertical ? 56 : undefined,
            maxWidth: isVertical ? width - 112 : Math.round(width * 0.52),
            textShadow: "0 4px 16px rgba(0,0,0,0.82)",
            pointerEvents: "none",
            zIndex: 14,
          }}
        >
          {stamp && (
            <HinglishText text={stamp} sizePx={isVertical ? 22 : 16} variant="mono" weight={700} color={lc.accent} />
          )}
          {headline && (
            <div style={{ marginTop: 4 }}>
              <HinglishText text={headline} sizePx={isVertical ? 48 : 38} variant="display" weight={900} color="#F8FAFC" />
            </div>
          )}
        </div>
      )}

      {calloutLabel && (
        <HairlineCallout
          label={calloutLabel}
          anchorX={Math.round(width * 0.54)}
          anchorY={Math.round(height * 0.49)}
          labelX={Math.round(width * 0.72)}
          labelY={Math.round(height * 0.41)}
        />
      )}

      {showIllustration && (
        <IllustrationBadge
          label="illustration"
          leftPx={isVertical ? 38 : 48}
          bottomPx={isVertical ? 128 : 42}
        />
      )}
    </AbsoluteFill>
  );
};
