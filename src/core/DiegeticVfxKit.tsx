import React, { useMemo } from "react";
import * as THREE from "three";

/**
 * Diegetic Explain-By-Showing VFX Kit (`src/core/DiegeticVfxKit.tsx`).
 *
 * Implements all 8 measured Batch-3 Zack D. Films visual tools (`b3_01..b3_11`, 0/9 boxed HUD):
 *   1. `CircularCutawayMask` (b3_05): circular shirt/skin window exposing inner organ.
 *   2. `ForceArrow3D` (b3_08/b3_11): glowing cyan/pink 3D directional force vector.
 *   3. `ElectricSparkArc` (b3_11): deterministic zigzag electric discharge arc between poles.
 *   4. `NeonTargetOutline` (b3_08): crisp emissive BackSide selection shell around active prop.
 *   5. `DepthHeatmapMaterial` (b3_06): concave/convex depth-heatmap overlay shader (hollow mask).
 *   6. `MetaballDropletShader` (b3_01): glossy coalescing cyan fog-droplet shader disc.
 *   7. `ColorScriptActLighting` (b3_10): act-based full-scene lighting shift (cyan->amber->red->navy->daylight).
 *   8. `TrackedScreenCard3D` (b3_07): tilted perspective-locked UI card living inside 3D space.
 */

export type ColorScriptAct = "cyan_flood" | "amber_deck" | "emergency_red" | "moonlit_navy" | "daylight_helipad";

export const COLOR_SCRIPT_ACTS: Record<
  ColorScriptAct,
  { bg: string; ambient: string; key: string; rim: string; intensity: number }
> = {
  cyan_flood: { bg: "#0A2A3B", ambient: "#7DD3FC", key: "#E0F2FE", rim: "#22D3EE", intensity: 2.6 },
  amber_deck: { bg: "#2B190C", ambient: "#FDBA74", key: "#FEF3C7", rim: "#F59E0B", intensity: 2.8 },
  emergency_red: { bg: "#2A0A0D", ambient: "#FCA5A5", key: "#FEE2E2", rim: "#EF4444", intensity: 2.9 },
  moonlit_navy: { bg: "#081224", ambient: "#60A5FA", key: "#E2E8F0", rim: "#38BDF8", intensity: 2.4 },
  daylight_helipad: { bg: "#3A5468", ambient: "#E2E8F0", key: "#FFFFFF", rim: "#93C5FD", intensity: 3.1 },
};

export const ColorScriptActLighting: React.FC<{ act: ColorScriptAct }> = ({ act }) => {
  const cfg = COLOR_SCRIPT_ACTS[act] || COLOR_SCRIPT_ACTS.cyan_flood;
  return (
    <group>
      <ambientLight intensity={0.52} color={cfg.ambient} />
      <directionalLight position={[4.2, 3.8, 5.2]} intensity={cfg.intensity} color={cfg.key} />
      <directionalLight position={[-4.5, 2.5, -3.5]} intensity={cfg.intensity * 0.85} color={cfg.rim} />
    </group>
  );
};

export const ForceArrow3D: React.FC<{
  from: [number, number, number];
  to: [number, number, number];
  color?: string;
  radius?: number;
  pulseSec?: number;
}> = ({ from, to, color = "#22D3EE", radius = 0.042, pulseSec = 0 }) => {
  const xform = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = Math.max(0.12, dir.length());
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    return { mid, q, len, headH: Math.min(0.32, len * 0.34), shaftLen: Math.max(0.06, len - Math.min(0.32, len * 0.34)) };
  }, [from, to]);

  const pulse = 1 + 0.08 * Math.sin(pulseSec * 6.2);
  return (
    <group position={xform.mid} quaternion={xform.q} scale={[pulse, 1, pulse]}>
      <mesh position={[0, -xform.headH * 0.5, 0]}>
        <cylinderGeometry args={[radius, radius, xform.shaftLen, 16]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.1} roughness={0.28} />
      </mesh>
      <mesh position={[0, xform.shaftLen * 0.5, 0]}>
        <coneGeometry args={[radius * 2.55, xform.headH, 20]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.35} roughness={0.22} />
      </mesh>
    </group>
  );
};

export const ElectricSparkArc: React.FC<{
  from: [number, number, number];
  to: [number, number, number];
  sec: number;
  color?: string;
  segments?: number;
}> = ({ from, to, sec, color = "#60A5FA", segments = 10 }) => {
  const geo = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segments; i++) {
      const f = i / segments;
      const p = new THREE.Vector3().lerpVectors(a, b, f);
      if (i > 0 && i < segments) {
        const amp = Math.sin(f * Math.PI) * 0.14;
        const j1 = Math.sin(i * 19.7 + Math.floor(sec * 24) * 7.3) * amp;
        const j2 = Math.cos(i * 13.1 + Math.floor(sec * 24) * 5.9) * amp;
        p.x += j1;
        p.y += j2;
      }
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    return new THREE.TubeGeometry(curve, segments * 2, 0.016, 6, false);
  }, [from, to, sec, segments]);

  return (
    <mesh geometry={geo}>
      <meshBasicMaterial color={color} transparent opacity={0.92} />
    </mesh>
  );
};

export const NeonTargetOutline: React.FC<{
  radius?: number;
  color?: string;
  position?: [number, number, number];
  opacity?: number;
}> = ({ radius = 0.72, color = "#4ADE80", position = [0, 0, 0], opacity = 0.42 }) => (
  <mesh position={position} scale={1.06}>
    <sphereGeometry args={[radius, 32, 24]} />
    <meshBasicMaterial color={color} side={THREE.BackSide} transparent opacity={opacity} depthWrite={false} />
  </mesh>
);

export const TrackedScreenCard3D: React.FC<{
  position?: [number, number, number];
  rotation?: [number, number, number];
  size?: [number, number];
  texture?: THREE.Texture | null;
  frameColor?: string;
}> = ({ position = [0, 0, 0], rotation = [-0.08, -0.24, 0.03], size = [2.2, 1.35], texture = null, frameColor = "#1E293B" }) => (
  <group position={position} rotation={rotation}>
    <mesh position={[0, 0, -0.025]}>
      <boxGeometry args={[size[0] + 0.08, size[1] + 0.08, 0.04]} />
      <meshStandardMaterial color={frameColor} roughness={0.35} metalness={0.65} />
    </mesh>
    <mesh>
      <planeGeometry args={size} />
      {texture ? (
        <meshBasicMaterial key={texture.uuid} map={texture} toneMapped={false} />
      ) : (
        <meshStandardMaterial color="#0F172A" emissive="#38BDF8" emissiveIntensity={0.28} roughness={0.2} />
      )}
    </mesh>
  </group>
);

export function createDepthHeatmapMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uNear: { value: 3.2 }, uFar: { value: 7.4 } },
    vertexShader: `
      varying float vDist;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uNear;
      uniform float uFar;
      varying float vDist;
      void main() {
        float t = clamp((vDist - uNear) / max(0.001, uFar - uNear), 0.0, 1.0);
        vec3 nearCol = vec3(0.98, 0.88, 0.16);
        vec3 midCol  = vec3(0.18, 0.86, 0.45);
        vec3 farCol  = vec3(0.10, 0.46, 0.96);
        vec3 col = t < 0.5 ? mix(nearCol, midCol, t * 2.0) : mix(midCol, farCol, (t - 0.5) * 2.0);
        gl_FragColor = vec4(col, 0.88);
      }
    `,
    transparent: true,
  });
}

export function createMetaballDropletMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0.0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        vec2 c1 = vec2(-0.24 + 0.16 * sin(uTime * 1.4), 0.0);
        vec2 c2 = vec2( 0.24 - 0.16 * sin(uTime * 1.4), 0.04 * cos(uTime * 1.1));
        float field = 0.095 / (dot(p - c1, p - c1) + 0.015) + 0.080 / (dot(p - c2, p - c2) + 0.015);
        float alpha = smoothstep(0.92, 1.12, field);
        if (alpha < 0.02) discard;
        vec3 col = mix(vec3(0.08, 0.62, 0.88), vec3(0.84, 0.96, 1.0), smoothstep(1.0, 2.8, field));
        gl_FragColor = vec4(col, alpha * 0.92);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}

/**
 * Circular CSS reveal window (b3_05 garment/skin organ cutaway overlay).
 */
export const CircularCutawayMask: React.FC<{
  radiusPx: number;
  cxPct?: number;
  cyPct?: number;
  ringColor?: string;
  children: React.ReactNode;
}> = ({ radiusPx, cxPct = 50, cyPct = 48, ringColor = "#38BDF8", children }) => (
  <div
    style={{
      position: "absolute",
      inset: 0,
      clipPath: `circle(${Math.max(0, radiusPx)}px at ${cxPct}% ${cyPct}%)`,
      pointerEvents: "none",
    }}
  >
    {children}
    <div
      style={{
        position: "absolute",
        left: `${cxPct}%`,
        top: `${cyPct}%`,
        width: radiusPx * 2,
        height: radiusPx * 2,
        marginLeft: -radiusPx,
        marginTop: -radiusPx,
        borderRadius: "50%",
        border: `2.5px solid ${ringColor}`,
        boxShadow: `0 0 24px ${ringColor}66`,
      }}
    />
  </div>
);
