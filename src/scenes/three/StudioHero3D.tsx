import { ThreeCanvas } from "@remotion/three";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { HinglishText } from "../../core/HinglishTypography";
import { smoothNoise1D } from "../../core/cameraPhysics";
import { getThreeLookMaterialProps, PhysicalWorld3D, RoundedBevelBox, StylizedNatureBackdrop, type LookStyle3dId } from "../../core/PhysicalWorld3D";
import { getOrBuildProceduralPmrem, getProceduralPbrMaps } from "../../core/proceduralPbrKit";
import { apartExplodeK, getCurveProgress, gravityJumpCurve, lockImpactShake, squishWeightK, stretchWeightK } from "../../core/motionCurves.v9";
import type { SceneModuleProps } from "../sceneTypes";
import { GlbBallisticsStage } from "./GlbBallisticsStage";
import { GlbShowcase3D } from "./GlbShowcase3D";
import { RealisticStage3D } from "./RealisticStage3D";
import { SpaceCinema3D, type SpaceCinemaShotId } from "./SpaceCinema3D";
import { WaterCaustics3D } from "./WaterCaustics3D";

const StudioProductInner: React.FC<{
  shapePreset: string;
  accentHex: string;
  dangerHex: string;
  lookStyle?: LookStyle3dId;
  moveWeight?: "stretch" | "squish" | "jump" | "apart";
  beatFrames: number;
  fps: number;
}> = ({ shapePreset, accentHex, dangerHex, lookStyle, moveWeight, beatFrames, fps }) => {
  const frame = useCurrentFrame();
  const enter = getCurveProgress(frame, fps, "POP_OVER", 18, 0);
  const tSec = frame / Math.max(1, fps);
  const durSec = beatFrames / Math.max(1, fps);
  const t = Math.min(1, frame / Math.max(1, beatFrames));
  const spinY = interpolate(t, [0, 1], [-0.85, 1.35], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  let posY = Math.sin(tSec * 2.2) * 0.14;
  let scaleX = 1;
  let scaleY = 1;
  let scaleZ = 1;
  let tiltX = 0.26;
  let explodeOffset = 0;

  if (moveWeight === "stretch") {
    const k = stretchWeightK(tSec, 0.35);
    scaleY = Math.max(0.5, 1 + 0.55 * k);
    scaleX = scaleZ = Math.max(0.65, 1 - 0.16 * k);
  } else if (moveWeight === "squish") {
    const k = squishWeightK(tSec, 0.35);
    scaleY = Math.max(0.45, 1 - 0.42 * k);
    scaleX = scaleZ = 1 / Math.sqrt(scaleY);
  } else if (moveWeight === "jump") {
    const j = gravityJumpCurve(tSec, 0.35, { heightM: 0.42 });
    posY = j.y - 0.08 * j.crouch;
    scaleY = (1 - 0.12 * j.crouch) * (1 - 0.10 * j.hit);
    scaleX = scaleZ = 1 / Math.sqrt(Math.max(0.6, scaleY));
    tiltX = 0.26 - 0.08 * j.air + 0.06 * j.rock;
  } else if (moveWeight === "apart") {
    const lockAt = Math.max(1.2, durSec - 0.45);
    explodeOffset = apartExplodeK(tSec, 0.3, lockAt, 0.04);
    posY += lockImpactShake(tSec, lockAt) * 0.04;
  }

  const ringRot = tSec * 0.7;
  const matProps = getThreeLookMaterialProps(lookStyle, "#E2E8F0", accentHex);
  const metalMaps = useMemo(() => getProceduralPbrMaps("brushed_metal", 73, 256, 2), []);
  const carbonMaps = useMemo(() => getProceduralPbrMaps("anodized_carbon", 91, 256, 2), []);
  const swayX = smoothNoise1D(tSec * 0.55 + 1.3) * 0.035;
  const swayY = smoothNoise1D(tSec * 0.42 + 4.9) * 0.025;

  return (
    <group
      position={[swayX, posY + swayY, 0]}
      scale={[
        Math.max(0.2, Math.min(1.45, enter * scaleX)),
        Math.max(0.2, Math.min(1.85, enter * scaleY)),
        Math.max(0.2, Math.min(1.45, enter * scaleZ)),
      ]}
    >
      {/* Studio Pedestal Ring */}
      <mesh position={[0, -1.15, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.35, 1.55, 48]} />
        <meshBasicMaterial color={accentHex} transparent opacity={0.6} />
      </mesh>
      <mesh position={[0, -1.22, 0]} receiveShadow>
        <cylinderGeometry args={[1.6, 1.85, 0.12, 48]} />
        <meshPhysicalMaterial
          color="#1E293B"
          map={metalMaps.albedoMap}
          roughnessMap={metalMaps.roughnessMap}
          normalMap={metalMaps.normalMap}
          bumpMap={metalMaps.bumpMap}
          bumpScale={0.014}
          roughness={0.34}
          metalness={1.0}
          clearcoat={0.25}
        />
      </mesh>

      {/* Main Sculptural Hero Object */}
      <group rotation={[tiltX, spinY, 0.08]}>
        {shapePreset === "wafer" ? (
          <>
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[1.25, 1.25, 0.1, 48]} />
              <meshPhysicalMaterial
                {...getThreeLookMaterialProps(lookStyle, "#38BDF8", accentHex)}
                roughnessMap={metalMaps.roughnessMap}
                normalMap={metalMaps.normalMap}
                bumpMap={metalMaps.bumpMap}
                bumpScale={0.012}
                clearcoat={0.9}
                clearcoatRoughness={0.08}
              />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.38 * explodeOffset, 0.06]} castShadow>
              <boxGeometry args={[1.3, 1.3, 0.03]} />
              <meshPhysicalMaterial color={accentHex} roughnessMap={metalMaps.roughnessMap} normalMap={metalMaps.normalMap} roughness={0.22} metalness={1.0} clearcoat={0.6} />
            </mesh>
          </>
        ) : shapePreset === "orb" ? (
          <>
            <mesh castShadow receiveShadow>
              <sphereGeometry args={[0.92, 48, 36]} />
              <meshPhysicalMaterial
                {...getThreeLookMaterialProps(lookStyle, "#DCE3EC", accentHex)}
                roughnessMap={carbonMaps.roughnessMap}
                normalMap={carbonMaps.normalMap}
                bumpMap={carbonMaps.bumpMap}
                bumpScale={0.01}
                clearcoat={0.65}
                clearcoatRoughness={0.14}
              />
            </mesh>
            <mesh rotation={[0.5, ringRot, 0.2]} position={[0, 0.42 * explodeOffset, 0]} castShadow>
              <torusGeometry args={[1.38, 0.045, 16, 72]} />
              <meshPhysicalMaterial color={dangerHex} roughnessMap={metalMaps.roughnessMap} normalMap={metalMaps.normalMap} roughness={0.22} metalness={1.0} />
            </mesh>
          </>
        ) : shapePreset === "monolith" ? (
          <>
            <RoundedBevelBox args={[1.1, 2.0, 0.28]} radius={0.04}>
              <meshPhysicalMaterial
                {...getThreeLookMaterialProps(lookStyle, "#0F172A", accentHex)}
                map={carbonMaps.albedoMap}
                roughnessMap={carbonMaps.roughnessMap}
                normalMap={carbonMaps.normalMap}
                clearcoat={0.78}
                clearcoatRoughness={0.12}
              />
            </RoundedBevelBox>
            <mesh position={[0, 0.15 + 0.35 * explodeOffset, 0.155 + 0.25 * explodeOffset]}>
              <planeGeometry args={[0.88, 1.48]} />
              <meshBasicMaterial color={accentHex} />
            </mesh>
          </>
        ) : shapePreset === "chassis" ? (
          <>
            <RoundedBevelBox args={[2.1, 0.95, 1.2]} radius={0.07}>
              <meshPhysicalMaterial
                {...getThreeLookMaterialProps(lookStyle, "#334155", accentHex)}
                map={metalMaps.albedoMap}
                roughnessMap={metalMaps.roughnessMap}
                normalMap={metalMaps.normalMap}
                bumpMap={metalMaps.bumpMap}
                bumpScale={0.015}
                metalness={1.0}
              />
            </RoundedBevelBox>
            <RoundedBevelBox args={[1.45, 0.12, 0.85]} radius={0.025} position={[0, 0.52 + 0.55 * explodeOffset, 0]}>
              <meshPhysicalMaterial color={dangerHex} roughnessMap={metalMaps.roughnessMap} normalMap={metalMaps.normalMap} roughness={0.22} metalness={1.0} clearcoat={0.5} />
            </RoundedBevelBox>
          </>
        ) : (
          /* Default: Faceted Studio Prism */
          <>
            <mesh castShadow receiveShadow>
              <octahedronGeometry args={[1.05, 0]} />
              <meshPhysicalMaterial
                {...matProps}
                roughnessMap={metalMaps.roughnessMap}
                normalMap={metalMaps.normalMap}
                bumpMap={metalMaps.bumpMap}
                bumpScale={0.014}
                clearcoat={0.7}
                clearcoatRoughness={0.1}
              />
            </mesh>
            <mesh rotation={[0.7, ringRot, 0.35]} position={[0, 0.45 * explodeOffset, 0]} castShadow>
              <torusGeometry args={[1.5, 0.035, 16, 72]} />
              <meshPhysicalMaterial color={accentHex} roughnessMap={metalMaps.roughnessMap} normalMap={metalMaps.normalMap} roughness={0.2} metalness={1.0} />
            </mesh>
          </>
        )}
      </group>
    </group>
  );
};

const _scHdriCache = new Map<string, THREE.Texture>();

const SpaceCinemaWrapper: React.FC<{
  shot: SpaceCinemaShotId;
  mediaBase: string;
  hdriPath?: string;
  beatFrames: number;
  fps: number;
  width: number;
  height: number;
}> = ({ shot, mediaBase, hdriPath, beatFrames, fps, width, height }) => {
  const hdriHandleRef = useRef<number | null>(null);
  const [camObj, setCamObj] = useState<THREE.Camera | null>(null);
  useEffect(() => {
    if (!hdriPath || _scHdriCache.has(hdriPath)) return;
    const h = delayRender(`SpaceCinema HDRI: ${hdriPath}`, { timeoutInMilliseconds: 120000 });
    hdriHandleRef.current = h;
    return () => {
      if (hdriHandleRef.current !== null) {
        continueRender(hdriHandleRef.current);
        hdriHandleRef.current = null;
      }
    };
  }, [hdriPath]);

  const onCreated = useCallback(
    (state: { gl: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.Camera }) => {
      setCamObj(state.camera);
      state.gl.toneMapping = THREE.AgXToneMapping;
      state.gl.toneMappingExposure = shot === "jwst_deepfield" ? 1.18 : 1.05;
      state.gl.outputColorSpace = THREE.SRGBColorSpace;
      state.gl.shadowMap.enabled = true;
      state.gl.shadowMap.type = THREE.PCFShadowMap;

      const mood = shot === "earth_limb" || shot === "jwst_deepfield" ? "studio_dark" : "sky_golden";
      const isMars = shot === "mars_rover" || shot === "mars_wheels" || shot === "mars_ingenuity";

      // Custom bright warm-gold softbox PMREM for JWST so all 18 24K gold hex mirrors blaze unmistakably against obsidian space
      const buildSpaceGoldPmrem = () => {
        const pmrem = new THREE.PMREMGenerator(state.gl);
        const envScene = new THREE.Scene();
        envScene.background = new THREE.Color("#422D14");
        const addPanel = (pos: [number, number, number], size: [number, number], col: string, mult: number) => {
          const m = new THREE.Mesh(
            new THREE.PlaneGeometry(size[0], size[1]),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(mult), side: THREE.DoubleSide }),
          );
          m.position.set(pos[0], pos[1], pos[2]);
          m.lookAt(0, 0, 0);
          envScene.add(m);
        };
        addPanel([0, 2, 10], [18, 14], "#FFE7A3", 2.8);
        addPanel([7, 7, 8], [12, 10], "#FFD56B", 2.4);
        addPanel([-8, 5, 8], [10, 9], "#FFBF47", 2.1);
        addPanel([2, -5, 9], [14, 7], "#E5A038", 1.5);
        addPanel([-9, -2, -6], [10, 8], "#6B9CFF", 1.0);
        addPanel([9, 3, -7], [8, 6], "#FFD27D", 1.4);
        const rt = pmrem.fromScene(envScene, 0.04);
        pmrem.dispose();
        return rt.texture;
      };

      // Mars warm ochre environment bounce so titanium wheels & chassis never reflect icy blue sky
      const buildMarsPmrem = () => {
        const pmrem = new THREE.PMREMGenerator(state.gl);
        const envScene = new THREE.Scene();
        envScene.background = new THREE.Color("#8B5335");
        const addDomeBand = (y: number, radius: number, h: number, col: string, mult: number) => {
          const m = new THREE.Mesh(
            new THREE.CylinderGeometry(radius, radius, h, 24, 1, true),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(mult), side: THREE.BackSide }),
          );
          m.position.y = y;
          envScene.add(m);
        };
        addDomeBand(6, 14, 10, "#B87A50", 1.0);
        addDomeBand(0, 14, 4, "#DF9B6E", 1.15);
        addDomeBand(-6, 14, 10, "#5C2A17", 0.8);
        const sun = new THREE.Mesh(
          new THREE.PlaneGeometry(5, 5),
          new THREE.MeshBasicMaterial({ color: new THREE.Color("#FFE4B8").multiplyScalar(3.2), side: THREE.DoubleSide }),
        );
        sun.position.set(10, 6, 8);
        sun.lookAt(0, 0, 0);
        envScene.add(sun);
        const rt = pmrem.fromScene(envScene, 0.05);
        pmrem.dispose();
        return rt.texture;
      };

      const finishHdri = () => {
        if (hdriHandleRef.current !== null) {
          continueRender(hdriHandleRef.current);
          hdriHandleRef.current = null;
        }
      };

      if (shot === "jwst_deepfield") {
        state.scene.environment = buildSpaceGoldPmrem();
        state.scene.environmentIntensity = 1.25;
        finishHdri();
        return;
      }
      if (shot === "earth_limb") {
        // Custom GLSL Earth shader computes exact analytical sunlight/ocean glint/terminator — no washed-out env needed!
        state.scene.environment = null;
        finishHdri();
        return;
      }
      if (isMars) {
        state.scene.environment = buildMarsPmrem();
        state.scene.environmentIntensity = 0.42;
        finishHdri();
        return;
      }
      if (!hdriPath) {
        const proc = getOrBuildProceduralPmrem(state.gl, mood);
        if (proc) state.scene.environment = proc;
        finishHdri();
        return;
      }
      const cached = _scHdriCache.get(hdriPath);
      if (cached) {
        state.scene.environment = cached;
        finishHdri();
        return;
      }
      new HDRLoader().load(
        staticFile(hdriPath),
        (hdrTex) => {
          try {
            const pmrem = new THREE.PMREMGenerator(state.gl);
            pmrem.compileEquirectangularShader();
            const envRT = pmrem.fromEquirectangular(hdrTex);
            _scHdriCache.set(hdriPath, envRT.texture);
            state.scene.environment = envRT.texture;
            hdrTex.dispose();
            pmrem.dispose();
          } catch {
            const proc = getOrBuildProceduralPmrem(state.gl, mood);
            if (proc) state.scene.environment = proc;
          } finally {
            finishHdri();
          }
        },
        undefined,
        () => {
          const proc = getOrBuildProceduralPmrem(state.gl, mood);
          if (proc) state.scene.environment = proc;
          finishHdri();
        },
      );
    },
    [hdriPath, shot],
  );

  return (
    <AbsoluteFill style={{ backgroundColor: shot === "earth_limb" || shot === "jwst_deepfield" ? "#020308" : "#6F4A33", overflow: "hidden" }}>
      <ThreeCanvas
        width={width}
        height={height}
        shadows
        camera={{ position: [0, 1.2, 6.2], fov: 44 }}
        gl={{ antialias: true, alpha: false, powerPreference: "default" }}
        onCreated={onCreated}
      >
        <SpaceCinema3D shot={shot} mediaBase={mediaBase} beatFrames={beatFrames} fps={fps} camera={camObj} />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};

export const StudioHero3D: React.FC<SceneModuleProps> = ({ beat, palette }) => {
  const { width, height, fps } = useVideoConfig();
  if (beat.visualData?.heroShapePreset === "water_caustics") {
    return (
      <WaterCaustics3D
        uiLabel={beat.visualData.waterUiLabel || "Shallow Sea"}
        uiSublabel={beat.visualData.waterUiSublabel || "Interactive 3D · Caustics"}
        totalFrames={beat.visualData.waterTotalFrames || Math.max(30, Math.round(beat.durationSec * fps))}
        startFrame={beat.visualData.waterStartFrame || 0}
        width={width}
        height={height}
        fps={fps}
      />
    );
  }
  if (beat.visualData?.heroShapePreset === "space_cinema" && beat.visualData?.spaceCinemaShot && beat.visualData?.mediaDir) {
    return (
      <SpaceCinemaWrapper
        shot={beat.visualData.spaceCinemaShot}
        mediaBase={beat.visualData.mediaDir.replace(/\/+$/, "")}
        hdriPath={beat.visualData.hdriPath}
        beatFrames={Math.max(15, Math.round(beat.durationSec * fps))}
        fps={fps}
        width={width}
        height={height}
      />
    );
  }
  if (beat.visualData?.useRealisticStage) {
    return (
      <RealisticStage3D
        title={beat.typography?.headline || beat.visualData?.statValue || "PRECISION CORE"}
        eyebrow={beat.visualData?.stampText || "REALISTIC 3D // HDRI + PBR"}
        lookStyle={beat.visualData?.lookStyle3d || "lit"}
        worldPreset={beat.visualData?.worldPreset || "noir-maquette"}
        hdriPath={beat.visualData?.hdriPath}
        realismProfile={beat.visualData?.realismProfile}
        toneMapping={beat.visualData?.toneMapping}
        accentHex={palette.accent}
        dangerHex={palette.danger}
        enablePostFx={beat.visualData?.enablePostFx}
        enableDof={beat.visualData?.enableDof}
        cutawayClip={Boolean(beat.visualData?.xraySlice)}
        exploded={beat.visualData?.moveWeight === "apart"}
      />
    );
  }
  const isVertical = height > width;
  const beatFrames = Math.max(15, Math.round(beat.durationSec * fps));
  const shapePreset = beat.visualData?.heroShapePreset || "prism";
  const ballisticsShot = beat.visualData?.ballisticsShot;
  const isGlbBallistics = shapePreset === "glb_ballistics" || Boolean(ballisticsShot);
  const isGlbShowcase = shapePreset === "glb_showcase" && Boolean(beat.visualData?.glbPropPath);
  const stamp = beat.visualData?.stampText || `STUDIO 3D // ${shapePreset.toUpperCase()}`;
  const headline = beat.typography?.headline || beat.visualData?.statValue || "PRECISION CORE";

  return (
    <AbsoluteFill style={{ backgroundColor: palette.carbonBg, overflow: "hidden" }}>
      <PhysicalWorld3D
        preset={beat.visualData?.worldPreset || (isGlbBallistics ? "stratosphere-noon" : "noir-maquette")}
        cameraPos={
          isGlbShowcase
            ? isVertical
              ? beat.visualData?.glbHoverHeight
                ? [0.95, 2.0, 7.4]
                : [1.15, 2.25, 7.2]
              : beat.visualData?.glbHoverHeight
                ? [0.8, 1.85, 5.2]
                : [0.95, 1.95, 5.0]
            : isGlbBallistics
              ? [0.65, 1.85, 5.4]
              : [0, 0.9, 5.4]
        }
        fov={isGlbShowcase ? (isVertical ? 38 : 35) : 34}
        lensCombo={beat.visualData?.lensCombo}
        showFloor={!isGlbBallistics && !isGlbShowcase}
        cyclorama={isGlbBallistics}
        hdriPath={beat.visualData?.hdriPath || (isGlbBallistics ? "assets/textures/hdri/studio_small_09_1k.hdr" : undefined)}
        splatPath={beat.visualData?.splatPath}
        realismProfile={beat.visualData?.realismProfile}
        lookProfile={beat.visualData?.lookProfile}
        environmentClass={beat.visualData?.environmentClass}
        toneMapping={beat.visualData?.toneMapping}
        enablePostFx={beat.visualData?.enablePostFx}
        enableN8ao={beat.visualData?.enableN8ao}
        enableDof={beat.visualData?.enableDof}
      >
        {beat.visualData?.worldEnv === "nature_day" || beat.visualData?.worldEnv === "nature_golden" ? (
          <StylizedNatureBackdrop golden={beat.visualData.worldEnv === "nature_golden"} />
        ) : null}
        {isGlbShowcase && beat.visualData?.glbPropPath ? (
          <GlbShowcase3D
            glbPath={beat.visualData.glbPropPath}
            targetSize={beat.visualData.glbTargetSize ?? 2.8}
            hoverHeight={beat.visualData.glbHoverHeight ?? 0}
            startYawDeg={beat.visualData.glbStartYawDeg ?? -34}
            orbitDeg={beat.visualData.glbOrbitDeg ?? 48}
            groundPbrDir={beat.visualData.groundPbrDir}
            beatFrames={beatFrames}
            fps={fps}
          />
        ) : isGlbBallistics ? (
          <GlbBallisticsStage
            ballisticsShot={ballisticsShot || "slowmo_flatten"}
            glbPropPath={beat.visualData?.glbPropPath}
            humanGlbPath={beat.visualData?.humanGlbPath}
            accentHex={palette.accent}
            dangerHex={palette.danger}
            beatFrames={beatFrames}
            fps={fps}
          />
        ) : (
          <StudioProductInner
            shapePreset={shapePreset}
            accentHex={palette.accent}
            dangerHex={palette.danger}
            lookStyle={beat.visualData?.lookStyle3d}
            moveWeight={beat.visualData?.moveWeight}
            beatFrames={beatFrames}
            fps={fps}
          />
        )}
      </PhysicalWorld3D>

      <div
        style={{
          position: "absolute",
          top: isVertical ? 90 : 44,
          left: isVertical ? 48 : 56,
          maxWidth: isVertical ? width - 96 : Math.round(width * 0.46),
          backgroundColor: "rgba(15, 23, 42, 0.85)",
          borderLeft: `5px solid ${palette.accent}`,
          padding: isVertical ? "14px 20px" : "12px 20px",
          zIndex: 14,
        }}
      >
        <HinglishText text={stamp} sizePx={isVertical ? 16 : 13} variant="mono" weight={800} color="#93C5FD" />
        <div style={{ marginTop: 4 }}>
          <HinglishText text={headline} sizePx={isVertical ? 44 : 36} variant="display" weight={900} color="#F8FAFC" />
        </div>
      </div>
    </AbsoluteFill>
  );
};
