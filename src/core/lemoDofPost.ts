/**
 * Physical Circle-of-Confusion Depth-of-Field Shader Math (`MIT` port from `lemo-opuscar` `core/three/post.js`).
 *
 * Uses thin-lens CoC (`coc = clamp(aper * (1/focus - 1/z), -maxCoc, maxCoc)`) and a golden-angle
 * spiral gather that prevents blurred background pixels from bleeding over sharp foreground edges.
 * Compatible with locked `three@0.187.0` and headless SwANGLE (`--gl=swangle`).
 */

import * as THREE from "three";

export interface PhysicalDofOptions {
  focusDistance?: number; // world units
  aperture?: number; // CoC gain in px (e.g. 4..12)
  maxCocPx?: number; // max blur radius in px (default 14)
  near?: number;
  far?: number;
  resolution?: [number, number];
}

/** Pass 1: compute physical signed CoC into alpha channel (negative = foreground, positive = background). */
export function createPhysicalCocShader(opts: PhysicalDofOptions = {}): {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
} {
  return {
    uniforms: {
      tColor: { value: null },
      tDepth: { value: null },
      uFocus: { value: opts.focusDistance ?? 4.0 },
      uAper: { value: opts.aperture ?? 6.0 },
      uMaxCoc: { value: opts.maxCocPx ?? 14.0 },
      uNear: { value: opts.near ?? 0.1 },
      uFar: { value: opts.far ?? 100.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      #include <packing>
      varying vec2 vUv;
      uniform sampler2D tColor;
      uniform sampler2D tDepth;
      uniform float uFocus;
      uniform float uAper;
      uniform float uMaxCoc;
      uniform float uNear;
      uniform float uFar;

      void main() {
        float d = texture2D(tDepth, vUv).x;
        float z = max(0.01, -perspectiveDepthToViewZ(d, uNear, uFar));
        float coc = clamp(uAper * (1.0 / max(0.01, uFocus) - 1.0 / z), -uMaxCoc, uMaxCoc);
        vec3 col = texture2D(tColor, vUv).rgb;
        gl_FragColor = vec4(col, coc);
      }
    `,
  };
}

/** Pass 2: golden-angle spiral bokeh gather with foreground edge-bleed suppression. */
export function createSpiralBokehGatherShader(opts: PhysicalDofOptions = {}): {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
} {
  const [w, h] = opts.resolution ?? [1920, 1080];
  return {
    uniforms: {
      tIn: { value: null },
      uRes: { value: new THREE.Vector2(w, h) },
      uMaxCoc: { value: opts.maxCocPx ?? 14.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D tIn;
      uniform vec2 uRes;
      uniform float uMaxCoc;

      void main() {
        vec4 c0 = texture2D(tIn, vUv);
        float a0 = abs(c0.a);
        if (uMaxCoc < 0.5) {
          gl_FragColor = vec4(c0.rgb, 1.0);
          return;
        }
        vec3 acc = c0.rgb / (a0 * a0 + 1.0);
        float wsum = 1.0 / (a0 * a0 + 1.0);
        const int SAMPLES = 64;
        for (int i = 0; i < SAMPLES; i++) {
          float r = uMaxCoc * sqrt((float(i) + 0.5) / float(SAMPLES));
          float theta = float(i) * 2.3999632; // golden angle
          vec2 off = vec2(cos(theta), sin(theta)) * r / max(vec2(1.0), uRes);
          vec4 s = texture2D(tIn, clamp(vUv + off, 0.0, 1.0));
          float sa = abs(s.a);
          // Prevent background samples from smearing over a sharper foreground edge
          if (s.a > c0.a) sa = min(sa, max(a0, 0.0));
          float w = smoothstep(r - 1.5, r + 0.5, sa) / (sa * sa + 1.0);
          acc += s.rgb * w;
          wsum += w;
        }
        gl_FragColor = vec4(acc / max(1e-5, wsum), 1.0);
      }
    `,
  };
}
