import { ThreeCanvas } from "@remotion/three";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { IllustrationBadge, ZackMinimalCaption } from "../../core/EditorialReelKit";
import { createGltfLoader } from "../../core/gltfLoaderFactory";
import type { SceneModuleProps } from "../sceneTypes";

// Deterministic 3D hash + value noise + FBM (zero Math.random across parallel Cloud shards!)
function hash3(x: number, y: number, z: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);
  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;
  const nxy0 = nx00 + (nx10 - nx00) * uy;
  const nxy1 = nx01 + (nx11 - nx01) * uy;
  return nxy0 + (nxy1 - nxy0) * uz;
}

function fbm3(x: number, y: number, z: number): number {
  let v = 0;
  let a = 0.5;
  let f = 1.0;
  for (let i = 0; i < 4; i++) {
    v += a * noise3(x * f, y * f, z * f);
    f *= 2.02;
    a *= 0.5;
  }
  return v;
}

// Color real CT-scan geometry in smooth 3D object space (ZERO UV seams, ZERO rough leather cracks!)
function paintOrganicTissueColors(
  geo: THREE.BufferGeometry,
  cDeep: THREE.Color,
  cMid: THREE.Color,
  cFat: THREE.Color,
  cVein: THREE.Color,
  fatAmount: number,
  veinStrength: number,
): void {
  geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();
  const veinPos = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const nx = nrm.getX(i);
    const ny = nrm.getY(i);
    const nz = nrm.getZ(i);

    // Smooth low-frequency organic muscle mottling
    const m = fbm3(px * 46.0 + 3.1, py * 46.0 + 1.7, pz * 46.0 + 5.3);
    tmp.copy(cDeep).lerp(cMid, THREE.MathUtils.clamp((m - 0.25) / 0.52, 0, 1));

    // Delicate branching coronary capillaries (thin ridge isolines of warped FBM)
    const warp = fbm3(px * 38.0 + 9.2, py * 38.0 + 4.4, pz * 38.0 + 2.1);
    veinPos.set(px * 62.0 + warp * 1.4, py * 62.0 + warp * 1.1, pz * 62.0 + warp * 1.3);
    const ridge = Math.abs(fbm3(veinPos.x, veinPos.y, veinPos.z) - 0.5);
    const veinMask = THREE.MathUtils.clamp(1.0 - ridge / 0.022, 0, 1);
    tmp.lerp(cVein, veinMask * veinStrength);

    // Soft creamy subepicardial fat deposits (authentic cardiac surface!)
    if (fatAmount > 0.01) {
      const fNoise = fbm3(px * 52.0 - 4.0, py * 52.0 + 7.0, pz * 52.0 - 2.0);
      const fatMask = THREE.MathUtils.clamp((fNoise - 0.61) / 0.16, 0, 1);
      tmp.lerp(cFat, fatMask * fatAmount);
    }

    // Gentle anterior/upward organic tonal shaping for sculptural depth
    const lightBias = 0.86 + 0.16 * THREE.MathUtils.clamp(ny * 0.5 + nz * 0.35 + nx * 0.15, -0.5, 1.0);
    colors[i * 3] = THREE.MathUtils.clamp(tmp.r * lightBias, 0, 1);
    colors[i * 3 + 1] = THREE.MathUtils.clamp(tmp.g * lightBias, 0, 1);
    colors[i * 3 + 2] = THREE.MathUtils.clamp(tmp.b * lightBias, 0, 1);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

// Smooth true Evans-Fung biconcave Red Blood Cell LatheGeometry
function makeRbcGeo(outerR = 0.125): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const N = 32;
  for (let i = 0; i <= N; i++) {
    const theta = (i / N) * Math.PI;
    const rr = Math.sin(theta);
    const rr2 = rr * rr;
    const halfScale = 0.56 * (0.207 + 2.003 * rr2 - 1.123 * rr2 * rr2);
    pts.push(new THREE.Vector2(Math.max(0.002, rr * outerR), Math.cos(theta) * halfScale * outerR));
  }
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.computeVertexNormals();
  return geo;
}

// Build a dark medical studio PMREM softbox card environment (sharp wet reflections, zero external HDR!)
function attachStudioPmrem(gl: THREE.WebGLRenderer, scene: THREE.Scene): () => void {
  const pmrem = new THREE.PMREMGenerator(gl);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color("#0A1826");

  const addCard = (pos: [number, number, number], size: [number, number], color: string, intensity: number) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(size[0], size[1]),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }),
    );
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  // Tall vertical softbox key strip for luscious wet heart highlight streaks!
  addCard([6.5, 2.5, 6.2], [2.4, 9.0], "#FFF5EB", 4.6);
  // Cool cyan medical back-rim strip
  addCard([-7.2, 3.0, -4.5], [3.2, 8.2], "#8ED4FF", 4.2);
  // Warm crimson bounce behind for translucent tissue depth
  addCard([0.5, -1.5, -7.8], [6.0, 4.5], "#FF6B58", 2.8);
  // Gentle soft front-left fill
  addCard([-5.5, -2.5, 6.0], [5.5, 5.5], "#FFD6CE", 1.45);
  // Overhead soft halo card
  addCard([0.0, 8.5, 1.5], [5.0, 3.8], "#F0F7FF", 2.6);

  const rt = pmrem.fromScene(envScene, 0.035);
  scene.environment = rt.texture;
  return () => {
    scene.environment = null;
    rt.dispose();
    pmrem.dispose();
    envScene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        (o as THREE.Mesh).geometry.dispose();
        ((o as THREE.Mesh).material as THREE.Material).dispose();
      }
    });
  };
}

interface LoadedAnatomy {
  heartRoot: THREE.Group;
  heartMeshes: THREE.Mesh[];
  heartBaseScales: THREE.Vector3[];
  aortaRoot: THREE.Group;
}

const RealCtHeartScene: React.FC<{ t: number; sec: number }> = ({ t, sec }) => {
  const [anatomy, setAnatomy] = useState<LoadedAnatomy | null>(null);
  const matsRef = useRef<THREE.Material[]>([]);

  // Load REAL hospital CT-scan s0690 GLBs ONCE (CC BY 4.0 TotalSegmentator v2.0.1 via codepawl/ct-anatomy-glb)
  useEffect(() => {
    let cancelled = false;
    let released = false;
    const handle = delayRender("Load CT-scan s0690 heart + aorta GLBs", { timeoutInMilliseconds: 120000 });
    const done = () => {
      if (!released) {
        released = true;
        continueRender(handle);
      }
    };

    const loader = createGltfLoader();
    Promise.all([
      loader.loadAsync(staticFile("ct-heart-test/s0690_heart.glb")),
      loader.loadAsync(staticFile("ct-heart-test/s0690_aorta_and_veins.glb")),
    ])
      .then(([heartGltf, aortaGltf]) => {
        if (cancelled) {
          done();
          return;
        }
        const hRoot = heartGltf.scene;
        const aRoot = aortaGltf.scene;

        const heartMat = new THREE.MeshPhysicalMaterial({
          vertexColors: true,
          roughness: 0.25,
          metalness: 0.0,
          clearcoat: 0.92,
          clearcoatRoughness: 0.14,
          sheen: 0.45,
          sheenColor: new THREE.Color("#FF7868"),
          sheenRoughness: 0.55,
          envMapIntensity: 1.55,
        });
        const arteryMat = new THREE.MeshPhysicalMaterial({
          vertexColors: true,
          roughness: 0.26,
          metalness: 0.0,
          clearcoat: 0.86,
          clearcoatRoughness: 0.16,
          sheen: 0.35,
          sheenColor: new THREE.Color("#FF8872"),
          sheenRoughness: 0.52,
          envMapIntensity: 1.45,
        });
        const veinMat = new THREE.MeshPhysicalMaterial({
          vertexColors: true,
          roughness: 0.28,
          metalness: 0.0,
          clearcoat: 0.80,
          clearcoatRoughness: 0.18,
          sheen: 0.28,
          sheenColor: new THREE.Color("#60A5FA"),
          sheenRoughness: 0.55,
          envMapIntensity: 1.35,
        });
        matsRef.current = [heartMat, arteryMat, veinMat];

        const hDeep = new THREE.Color("#520B10");
        const hMid = new THREE.Color("#A81D20");
        const hFat = new THREE.Color("#D4A86A");
        const hVein = new THREE.Color("#2A0716");

        const aDeep = new THREE.Color("#731215");
        const aMid = new THREE.Color("#C92C27");
        const aVein = new THREE.Color("#450A12");

        const vDeep = new THREE.Color("#142C66");
        const vMid = new THREE.Color("#2F5BA8");
        const vVein = new THREE.Color("#0C1838");

        const heartMeshes: THREE.Mesh[] = [];
        const heartBaseScales: THREE.Vector3[] = [];

        hRoot.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const m = child as THREE.Mesh;
            const nm = m.name.toLowerCase();
            if (nm.includes("pulmonary")) {
              m.visible = false;
              return;
            }
            paintOrganicTissueColors(m.geometry, hDeep, hMid, hFat, hVein, 0.34, 0.58);
            m.material = heartMat;
            heartMeshes.push(m);
            heartBaseScales.push(m.scale.clone());
          }
        });

        aRoot.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const m = child as THREE.Mesh;
            const nm = m.name.toLowerCase();
            if (
              nm.includes("iliac") ||
              nm.includes("femoral") ||
              nm.includes("subclavian") ||
              nm.includes("carotid") ||
              nm.includes("inferior_vena") ||
              nm.includes("brachiocephalic_vein")
            ) {
              m.visible = false;
              return;
            }
            const isVein = nm.includes("vein") || nm.includes("vena") || nm.includes("cava");
            paintOrganicTissueColors(
              m.geometry,
              isVein ? vDeep : aDeep,
              isVein ? vMid : aMid,
              hFat,
              isVein ? vVein : aVein,
              isVein ? 0.05 : 0.10,
              0.38,
            );
            m.material = isVein ? veinMat : arteryMat;
          }
        });

        setAnatomy({ heartRoot: hRoot, heartMeshes, heartBaseScales, aortaRoot: aRoot });
        done();
      })
      .catch(() => done());

    return () => {
      cancelled = true;
      for (const m of matsRef.current) m.dispose();
      matsRef.current = [];
    };
  }, []);

  // Compute unified patient-space scale + seat aortic arch cleanly atop heart
  const placement = useMemo(() => {
    if (!anatomy) return null;
    const box = new THREE.Box3().setFromObject(anatomy.heartRoot);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const s = 2.05 / Math.max(size.x, size.y, size.z, 0.001);
    return { s, center };
  }, [anatomy]);

  // Smooth ruby biconcave RBCs in peripheral foreground/background depth
  const rbcGeo = useMemo(() => makeRbcGeo(0.115), []);
  const rbcMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#A81018",
        roughness: 0.16,
        metalness: 0.0,
        clearcoat: 0.94,
        clearcoatRoughness: 0.09,
        sheen: 0.55,
        sheenColor: new THREE.Color("#FF5252"),
        envMapIntensity: 1.5,
      }),
    [],
  );

  useEffect(() => () => {
    rbcGeo.dispose();
    rbcMat.dispose();
  }, [rbcGeo, rbcMat]);

  const rbcSpecs = useMemo(() => {
    return Array.from({ length: 14 }, (_, i) => ({
      id: `rbc_${i}`,
      ang0: i * 2.39996 + 0.55,
      rad: 1.55 + (i % 4) * 0.34,
      y0: ((i / 14) - 0.5) * 3.1,
      sc: 0.72 + (i % 3) * 0.22,
    }));
  }, []);

  // Physiological 72 BPM double-peak lub-dub contraction (EXACTLY synced to master_v9.wav!)
  const cycle = 0.833;
  const phase = (sec % cycle) / cycle;
  const lub = Math.exp(-Math.pow((phase - 0.14) / 0.055, 2));
  const dub = 0.55 * Math.exp(-Math.pow((phase - 0.36) / 0.045, 2));
  const pulse = lub + dub;

  // Apply beat squeeze preserving glTF per-mesh base scales
  if (anatomy) {
    for (let i = 0; i < anatomy.heartMeshes.length; i++) {
      const m = anatomy.heartMeshes[i];
      const bs = anatomy.heartBaseScales[i];
      m.scale.set(bs.x * (1 + 0.022 * pulse), bs.y * (1 - 0.055 * pulse), bs.z * (1 + 0.022 * pulse));
    }
  }

  // Deterministic Zack D. orbit + push-in via world rig (100% shard-safe, zero camera race!)
  const rigYaw = 0.28 - t * 0.72;
  const rigPitch = -0.05 + Math.sin(t * Math.PI) * 0.06;
  const zoomZ = t * 0.92;

  return (
    <group>
      {/* Balanced 3-point sculptural lighting + warm SSS rim */}
      <ambientLight intensity={0.48} color="#CFE2EE" />
      <directionalLight position={[4.2, 3.8, 5.2]} intensity={3.2} color="#FFF3E6" />
      <directionalLight position={[-4.5, 2.8, -3.6]} intensity={2.9} color="#7DD3FC" />
      <directionalLight position={[0.4, -1.6, -4.8]} intensity={2.1} color="#FF6B58" />
      <pointLight position={[-2.8, -1.5, 3.4]} intensity={5.2} color="#FFE4D6" decay={2} />

      <group position={[0, 0.06, zoomZ]} rotation={[rigPitch, rigYaw, 0]}>
        {anatomy && placement && (
          <group
            rotation={[0, -0.22 + Math.sin(t * Math.PI) * 0.06, 0]}
            scale={placement.s}
            position={[
              -placement.center.x * placement.s,
              -placement.center.y * placement.s + 0.05,
              -placement.center.z * placement.s,
            ]}
          >
            <primitive object={anatomy.heartRoot} />
            <group position={[0.010, -0.320, 0.012]}>
              <primitive object={anatomy.aortaRoot} />
            </group>
          </group>
        )}

        {/* Smooth ruby biconcave Red Blood Cells floating around heart */}
        {rbcSpecs.map((r) => {
          const a = r.ang0 + sec * 0.45;
          return (
            <mesh
              key={r.id}
              geometry={rbcGeo}
              material={rbcMat}
              scale={r.sc}
              position={[Math.cos(a) * r.rad, r.y0 + Math.sin(sec * 1.1 + r.ang0) * 0.22, Math.sin(a) * r.rad]}
              rotation={[sec * 0.65 + r.ang0, sec * 0.85, r.ang0 * 0.4]}
            />
          );
        })}
      </group>
    </group>
  );
};

export const CtHeartThreeTest3D: React.FC<SceneModuleProps> = ({ beat }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const pmremCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => {
    pmremCleanupRef.current?.();
  }, []);
  const isPart2 = (beat.visualData?.gsapPreset || "").endsWith("_02");
  const sec = (isPart2 ? 2.5 : 0) + frame / Math.max(1, fps);
  const t = Math.min(1, sec / 5.0);
  const fadeIn = isPart2
    ? 0
    : interpolate(frame, [0, 8], [0.22, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <AbsoluteFill
      style={{
        background: "radial-gradient(circle at 50% 44%, #204057 0%, #132838 48%, #0B1824 100%)",
        overflow: "hidden",
      }}
    >
      <ThreeCanvas
        width={width}
        height={height}
        shadows={false}
        camera={{ fov: 36, position: [0, 0.24, 6.2], near: 0.1, far: 100 }}
        onCreated={(state) => {
          pmremCleanupRef.current?.();
          pmremCleanupRef.current = attachStudioPmrem(state.gl, state.scene);
        }}
        gl={{
          antialias: true,
          alpha: true,
          toneMapping: THREE.AgXToneMapping,
          toneMappingExposure: 1.24,
        }}
      >
        <RealCtHeartScene t={t} sec={sec} />
      </ThreeCanvas>

      {fadeIn > 0.01 && (
        <AbsoluteFill style={{ backgroundColor: "#0B1824", opacity: fadeIn, pointerEvents: "none" }} />
      )}

      <IllustrationBadge label="illustration · TotalSegmentator CT (CC BY 4.0)" leftPx={38} bottomPx={124} />
      <ZackMinimalCaption text={beat.displayText || "दिल कैसे धड़कता है"} bottomPx={290} fontSize={64} />
    </AbsoluteFill>
  );
};
