/**
 * Authentic CRT / Videotape Post-Processing Shader (`MIT` port from `lemo-opuscar` `core/post/crt.js`).
 *
 * Strictly deterministic for Remotion:
 *  - Driven purely by `uFrame` (NO `useFrame`, NO wall-clock, NO `Math.random()`).
 *  - Features NTSC/VHS chroma bleed + slight red shift, phosphor scanlines, RGB aperture grille,
 *    power-on horizontal/vertical beam expand, subtle corner darkening, and tape tracking noise.
 */

import * as THREE from "three";

export interface CrtShaderOptions {
  resolution?: [number, number];
  scanlineStrength?: number; // 0..0.4 (default 0.16)
  grilleStrength?: number; // 0..0.25 (default 0.08)
  chromaBleed?: number; // horizontal shift in pixels (default 1.4)
  vignetteStrength?: number; // 0..0.8 (default 0.28)
  noiseAmount?: number; // 0..0.08 (default 0.018)
  power?: number; // 0..1 (1 = fully on; <1 animates CRT beam expand)
  tracking?: number; // 0..1 VHS tracking glitch intensity
}

export function createCrtPostShader(opts: CrtShaderOptions = {}): {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
} {
  const [w, h] = opts.resolution ?? [1920, 1080];
  return {
    uniforms: {
      tDiffuse: { value: null },
      uRes: { value: new THREE.Vector2(w, h) },
      uFrame: { value: 0 },
      uScan: { value: opts.scanlineStrength ?? 0.16 },
      uGrille: { value: opts.grilleStrength ?? 0.08 },
      uBleed: { value: opts.chromaBleed ?? 1.4 },
      uCorner: { value: opts.vignetteStrength ?? 0.28 },
      uNoise: { value: opts.noiseAmount ?? 0.018 },
      uPower: { value: opts.power ?? 1.0 },
      uTrack: { value: opts.tracking ?? 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform vec2 uRes;
      uniform float uFrame;
      uniform float uScan;
      uniform float uGrille;
      uniform float uBleed;
      uniform float uCorner;
      uniform float uNoise;
      uniform float uPower;
      uniform float uTrack;
      varying vec2 vUv;

      float h1(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
      float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

      void main() {
        // CRT power-on horizontal line -> vertical expand
        float sx = 1.0;
        float sy = 1.0;
        float boost = 0.0;
        if (uPower < 1.0) {
          sx = max(0.004, smoothstep(0.0, 0.30, uPower));
          sy = max(0.003, smoothstep(0.30, 1.0, uPower));
          boost = pow(1.0 - sy, 3.0) * 1.4;
        }
        vec2 cUv = (vUv - 0.5) / vec2(sx, sy) + 0.5;
        if (cUv.x < 0.0 || cUv.x > 1.0 || cUv.y < 0.0 || cUv.y > 1.0) {
          gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
          return;
        }

        // Subtle CRT barrel curvature
        vec2 d = cUv - 0.5;
        float r2 = dot(d, d);
        vec2 q = cUv + d * r2 * 0.045;

        // Optional VHS tracking horizontal tear band
        if (uTrack > 0.001) {
          float bandY = h1(floor(uFrame * 0.25));
          float band = smoothstep(0.06, 0.0, abs(q.y - bandY));
          q.x += (h1(q.y * 90.0 + uFrame) - 0.5) * 0.025 * uTrack * band;
        }

        vec2 px = vec2(uBleed / max(1.0, uRes.x), 0.0);
        float r = texture2D(tDiffuse, clamp(q - px, 0.0, 1.0)).r;
        float g = texture2D(tDiffuse, clamp(q, 0.0, 1.0)).g;
        float b = texture2D(tDiffuse, clamp(q + px * 0.7, 0.0, 1.0)).b;
        vec3 col = vec3(r, g, b) + vec3(boost);

        // Scanlines + RGB aperture grille
        float scan = 1.0 - uScan * (0.5 + 0.5 * sin(q.y * uRes.y * 3.14159265));
        float gx = mod(floor(q.x * uRes.x), 3.0);
        vec3 grille = vec3(
          gx == 0.0 ? 1.0 : 1.0 - uGrille,
          gx == 1.0 ? 1.0 : 1.0 - uGrille,
          gx == 2.0 ? 1.0 : 1.0 - uGrille
        );
        col *= scan * grille;

        // Deterministic phosphor grain + corner darkening
        col += (h2(q * uRes + vec2(uFrame * 13.7, uFrame * 29.3)) - 0.5) * uNoise;
        float vig = 1.0 - clamp(r2 * 2.1 * uCorner, 0.0, 0.85);
        col *= vig;

        gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
      }
    `,
  };
}
