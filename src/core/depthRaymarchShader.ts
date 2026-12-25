/**
 * Clean-room MIT 2.5D Depth Raymarch Parallax Material (Three.js r187 ShaderMaterial).
 *
 * Implements a textbook 2-stage ray-heightfield intersection (coarse linear march +
 * binary/fine refinement) with analytical steepness halo fade and camera focus/steady/
 * isometric/dolly controls. Written from scratch (zero AGPL code) for crisp edge-free
 * 2.5D camera moves over DA2S (`models/da2s.onnx`) depth maps.
 */
import * as THREE from "three";

export type DepthCameraMode = "steady" | "focus" | "isometric" | "dolly";

export interface DepthRaymarchOptions {
  /** Maximum UV parallax amplitude (default 0.042). */
  strength?: number;
  /** Coarse forward march steps (default 48; GPU can raise to 96). */
  coarseSteps?: number;
  /** Fine refinement bisection steps (default 8). */
  refineSteps?: number;
  /** Camera projection feel matching classic 2.5D depth rigs. */
  cameraMode?: DepthCameraMode;
  /** Depth focal plane in [0..1] where pixels stay anchored during dolly/orbit. */
  focusPlane?: number;
  /** Normalized XY camera offset in [-1..1]. */
  offsetX?: number;
  offsetY?: number;
  /** Zoom factor (>= 1.0 avoids borders; default 1.06). */
  zoom?: number;
  /** Suppress tearing across steep depth cliffs (0=off, 1=strong fade). */
  steepnessFade?: number;
  /** Vignette strength (default 0.0 = clean un-smoked frame!). */
  vignette?: number;
}

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uColorMap;
  uniform sampler2D uDepthMap;
  uniform vec2 uOffset;
  uniform float uZoom;
  uniform float uStrength;
  uniform float uFocusPlane;
  uniform float uSteepnessFade;
  uniform float uVignette;
  uniform int uMode; // 0=steady, 1=focus, 2=isometric, 3=dolly
  uniform int uCoarseSteps;
  uniform int uRefineSteps;

  varying vec2 vUv;

  float sampleDepth(vec2 uv) {
    return texture2D(uDepthMap, clamp(uv, vec2(0.001), vec2(0.999))).r;
  }

  void main() {
    // Center-anchored zoom so borders stay clean under parallax shift
    vec2 baseUv = (vUv - 0.5) / max(0.5, uZoom) + 0.5;

    // Camera ray direction scaled by selected depth rig feel
    vec2 raySpan = uOffset * uStrength;
    if (uMode == 2) {
      // Isometric: uniform orthographic parallax independent of screen edge
      raySpan = uOffset * uStrength * 1.15;
    } else if (uMode == 3) {
      // Dolly: radial push from center coupled with focus plane offset
      raySpan = (baseUv - 0.5) * uStrength * (uOffset.x * 1.4 + uOffset.y * 0.6);
    }

    vec2 startUv = baseUv - raySpan * uFocusPlane;
    vec2 endUv = baseUv + raySpan * (1.0 - uFocusPlane);

    // Stage 1: coarse forward raymarch from near depth (1.0) toward far (0.0)
    float prevT = 0.0;
    float curT = 0.0;
    float hitT = 0.0;
    bool hit = false;
    int steps = max(8, uCoarseSteps);
    float invSteps = 1.0 / float(steps);

    for (int i = 0; i <= 128; i++) {
      if (i > steps) break;
      float t = float(i) * invSteps;
      float rayZ = 1.0 - t;
      vec2 pUv = mix(startUv, endUv, t);
      float sceneZ = sampleDepth(pUv);
      if (sceneZ >= rayZ) {
        curT = t;
        hit = true;
        break;
      }
      prevT = t;
    }

    // Stage 2: binary bisection refinement between [prevT, curT]
    if (hit) {
      float lo = prevT;
      float hi = curT;
      int rSteps = max(1, uRefineSteps);
      for (int j = 0; j < 12; j++) {
        if (j >= rSteps) break;
        float mid = 0.5 * (lo + hi);
        float zMid = sampleDepth(mix(startUv, endUv, mid));
        if (zMid >= (1.0 - mid)) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      hitT = 0.5 * (lo + hi);
    } else {
      hitT = 1.0;
    }

    vec2 finalUv = clamp(mix(startUv, endUv, hitT), vec2(0.001), vec2(0.999));

    // Analytical steepness dampening across sharp foreground/background depth cliffs
    vec2 texel = vec2(0.0025);
    float dzX = sampleDepth(finalUv + vec2(texel.x, 0.0)) - sampleDepth(finalUv - vec2(texel.x, 0.0));
    float dzY = sampleDepth(finalUv + vec2(0.0, texel.y)) - sampleDepth(finalUv - vec2(0.0, texel.y));
    float slope = clamp(length(vec2(dzX, dzY)) * 3.5, 0.0, 1.0);
    float fadeAmt = slope * uSteepnessFade * 0.45;
    vec2 safeUv = mix(finalUv, clamp(baseUv, vec2(0.001), vec2(0.999)), fadeAmt);

    vec3 col = texture2D(uColorMap, safeUv).rgb;
    if (uVignette > 0.001) {
      float d = length(vUv - 0.5) * 1.414;
      col *= 1.0 - smoothstep(0.65, 1.15, d) * uVignette;
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function modeToUniformInt(mode: DepthCameraMode = "steady"): number {
  if (mode === "focus") return 1;
  if (mode === "isometric") return 2;
  if (mode === "dolly") return 3;
  return 0;
}

export function createDepthRaymarchMaterial(
  colorMap: THREE.Texture,
  depthMap: THREE.Texture,
  opts: DepthRaymarchOptions = {},
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    uniforms: {
      uColorMap: { value: colorMap },
      uDepthMap: { value: depthMap },
      uOffset: { value: new THREE.Vector2(opts.offsetX ?? 0, opts.offsetY ?? 0) },
      uZoom: { value: opts.zoom ?? 1.06 },
      uStrength: { value: opts.strength ?? 0.042 },
      uFocusPlane: { value: opts.focusPlane ?? 0.5 },
      uSteepnessFade: { value: opts.steepnessFade ?? 0.65 },
      uVignette: { value: opts.vignette ?? 0.0 },
      uMode: { value: modeToUniformInt(opts.cameraMode ?? "steady") },
      uCoarseSteps: { value: opts.coarseSteps ?? 48 },
      uRefineSteps: { value: opts.refineSteps ?? 8 },
    },
    toneMapped: false,
    depthWrite: true,
    side: THREE.DoubleSide,
  });
}

export function updateDepthRaymarchUniforms(
  mat: THREE.ShaderMaterial,
  offsetX: number,
  offsetY: number,
  zoom?: number,
  focusPlane?: number,
): void {
  const off = mat.uniforms.uOffset?.value as THREE.Vector2 | undefined;
  if (off) off.set(offsetX, offsetY);
  if (typeof zoom === "number" && mat.uniforms.uZoom) mat.uniforms.uZoom.value = zoom;
  if (typeof focusPlane === "number" && mat.uniforms.uFocusPlane) mat.uniforms.uFocusPlane.value = focusPlane;
}
