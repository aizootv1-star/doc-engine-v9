/**
 * Deterministic Three.js GLSL Shader Kit (`build-your-own-x`: PBR Book, Scratchapixel,
 * Ray Tracing in One Weekend, and WebGL Water references).
 *
 * Strictly Remotion-safe:
 *  - Every animation is driven purely by `uTime = frame / fps` (NO `useFrame`, NO wall-clock).
 *  - Compatible with headless SwANGLE (`--gl=swangle`) — uses Fresnel alpha blend instead of
 *    `transmission: 0.92` which renders as opaque grey fog in software WebGL2!
 */

import * as THREE from 'three';
import { GLSL_COLOR_OPTICS } from './cleanGlslLib';

export interface OceanWaterOptions {
  deepColor?: string;
  shallowColor?: string;
  foamColor?: string;
  sunDirection?: [number, number, number];
  waveAmplitude?: number;
  waveSpeed?: number;
}

export function createOceanWaterMaterial(opts: OceanWaterOptions = {}): THREE.ShaderMaterial {
  const {
    deepColor = '#041c2c',
    shallowColor = '#0c5f78',
    foamColor = '#d9eef5',
    sunDirection = [0.45, 0.72, 0.52],
    waveAmplitude = 0.28,
    waveSpeed = 1.0,
  } = opts;

  const sun = new THREE.Vector3(...sunDirection).normalize();

  return new THREE.ShaderMaterial({
    transparent: false,
    uniforms: {
      uTime: { value: 0 },
      uAmp: { value: waveAmplitude },
      uSpeed: { value: waveSpeed },
      uDeep: { value: new THREE.Color(deepColor) },
      uShallow: { value: new THREE.Color(shallowColor) },
      uFoam: { value: new THREE.Color(foamColor) },
      uSunDir: { value: sun },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uAmp;
      uniform float uSpeed;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vCrest;

      vec3 gerstner(vec2 d, float steep, float wl, vec2 pxy, inout vec3 tangent, inout vec3 binormal) {
        float k = 6.2831853 / wl;
        float c = sqrt(9.81 / k);
        vec2 dir = normalize(d);
        // PlaneGeometry lies in LOCAL XY (z = 0)! When rotated [-PI/2, 0, 0]:
        //   local +X -> world +X, local +Y -> world -Z, local +Z -> world +Y (UP wave height!).
        float f = k * (dot(dir, pxy) - c * uTime * uSpeed);
        float a = (steep / k) * uAmp;
        float cf = cos(f);
        float sf = sin(f);
        tangent += vec3(-dir.x * dir.x * (steep * sf), -dir.x * dir.y * (steep * sf), dir.x * (steep * cf));
        binormal += vec3(-dir.x * dir.y * (steep * sf), -dir.y * dir.y * (steep * sf), dir.y * (steep * cf));
        return vec3(dir.x * (a * cf), dir.y * (a * cf), a * sf);
      }

      void main() {
        vec3 p = position;
        vec3 t = vec3(1.0, 0.0, 0.0);
        vec3 b = vec3(0.0, 1.0, 0.0);
        vec3 disp = vec3(0.0);
        disp += gerstner(vec2(1.0, 0.35), 0.30, 8.2, p.xy, t, b);
        disp += gerstner(vec2(-0.45, 0.9), 0.24, 4.6, p.xy, t, b);
        disp += gerstner(vec2(0.7, -0.65), 0.18, 2.8, p.xy, t, b);
        disp += gerstner(vec2(-0.85, -0.25), 0.13, 1.7, p.xy, t, b);

        vec3 displaced = p + disp;
        vec4 wp = modelMatrix * vec4(displaced, 1.0);
        vWorldPos = wp.xyz;
        // cross(t, b) points along local +Z -> world +Y after [-PI/2, 0, 0] rotation!
        vNormal = normalize(mat3(modelMatrix) * cross(t, b));
        vCrest = clamp(disp.z / max(0.001, uAmp * 0.72), 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uFoam;
      uniform vec3 uSunDir;
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vCrest;

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);

        // Schlick Fresnel (IOR water 1.333 -> F0 = 0.02)
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.02 + 0.98 * pow(1.0 - ndotv, 5.0);

        // Beer-Lambert shallow/deep tint + crest scatter
        float scatter = smoothstep(0.1, 0.95, vCrest) * 0.65;
        vec3 waterCol = mix(uDeep, uShallow, clamp(scatter + fresnel * 0.55, 0.0, 1.0));

        // GGX-inspired crisp sun specular glint
        float spec = pow(max(dot(N, H), 0.0), 140.0) * 1.45;
        float broadSpec = pow(max(dot(N, H), 0.0), 18.0) * 0.18;

        // Subtle sky reflection gradient
        vec3 skyCol = vec3(0.46, 0.68, 0.88);
        vec3 col = mix(waterCol, skyCol, fresnel * 0.62);
        col += vec3(1.0, 0.97, 0.90) * (spec + broadSpec);

        // Micro crest foam
        float ripple = sin(vWorldPos.x * 2.4 + uTime * 1.6) * sin(vWorldPos.z * 2.7 - uTime * 1.3);
        float foam = smoothstep(0.76, 0.98, vCrest + ripple * 0.08);
        col = mix(col, uFoam, foam * 0.52);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export interface CausticOptions {
  color?: string;
  intensity?: number;
  scale?: number;
}

/** Underwater caustic light projection shader for seabed/subsea-cable planes. */
export function createUnderwaterCausticMaterial(opts: CausticOptions = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(opts.color ?? '#58d8ff') },
      uIntensity: { value: opts.intensity ?? 0.36 },
      uScale: { value: opts.scale ?? 1.4 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uScale;
      varying vec2 vUv;

      float causticPattern(vec2 p, float t) {
        vec2 i = p;
        float c = 0.0;
        for (int n = 0; n < 3; n++) {
          float phase = t * (0.45 + float(n) * 0.14);
          i = p + vec2(cos(phase - i.x) + sin(phase + i.y), sin(phase - i.y) + cos(phase + i.x));
          c += 1.0 / max(0.08, length(vec2(p.x / (sin(i.x + phase) + 1.3), p.y / (cos(i.y + phase) + 1.3))));
        }
        return clamp(pow(c * 0.12, 3.0), 0.0, 1.0);
      }

      void main() {
        vec2 p = (vUv - 0.5) * 6.0 * uScale;
        float c = causticPattern(p, uTime);
        float edgeFade = smoothstep(0.5, 0.15, length(vUv - 0.5));
        gl_FragColor = vec4(uColor * c * uIntensity * edgeFade, c * uIntensity * edgeFade);
      }
    `,
  });
}

export interface SilicaGlassOptions {
  tint?: string;
  opacity?: number;
  rimIntensity?: number;
  ior?: number;
  thickness?: number;
  attenuationColor?: string;
  attenuationDistance?: number;
  dispersionB?: number;
}

/**
 * SwANGLE-safe Prisma-grade optical glass shader (`L013` + `L035` + `L061`):
 * Uses `cgSchlickFresnel`, `cgBeerLambert` thickness absorption, and `cgCauchyIorRgb`
 * 3-band chromatic dispersion from `cleanGlslLib.ts` (zero opaque-grey fog bug on CPU WebGL2!).
 */
export function createGlassRefractionMaterial(opts: SilicaGlassOptions = {}): THREE.ShaderMaterial {
  const ior = opts.ior ?? 1.515;
  // Slice pure dielectric optics helpers only (zero dFdx/dFdy inside raw ShaderMaterial for SwANGLE safety!)
  const optStart = GLSL_COLOR_OPTICS.indexOf('float cgF0FromIor');
  const optEnd = GLSL_COLOR_OPTICS.indexOf('/** Kaplanyan/Toksvig');
  const glassOpticsChunk =
    optStart >= 0 && optEnd > optStart ? GLSL_COLOR_OPTICS.slice(optStart, optEnd) : GLSL_COLOR_OPTICS;
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uTint: { value: new THREE.Color(opts.tint ?? '#8fe2ff') },
      uBaseOpacity: { value: opts.opacity ?? 0.18 },
      uRim: { value: opts.rimIntensity ?? 0.85 },
      uIor: { value: ior },
      uThickness: { value: opts.thickness ?? 0.75 },
      uAttnColor: { value: new THREE.Color(opts.attenuationColor ?? opts.tint ?? '#89d6f5') },
      uAttnDist: { value: opts.attenuationDistance ?? 2.0 },
      uDispersionB: { value: opts.dispersionB ?? 0.018 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint;
      uniform float uBaseOpacity;
      uniform float uRim;
      uniform float uIor;
      uniform float uThickness;
      uniform vec3 uAttnColor;
      uniform float uAttnDist;
      uniform float uDispersionB;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      ${glassOpticsChunk}
      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
        // 3-band Cauchy RGB Fresnel split (Prisma channelIor concept)
        vec3 iorRgb = cgCauchyIorRgb(uIor, uDispersionB);
        vec3 f0Rgb = vec3(cgF0FromIor(iorRgb.r), cgF0FromIor(iorRgb.g), cgF0FromIor(iorRgb.b));
        vec3 fresRgb = vec3(
          cgSchlickFresnel(ndotv, f0Rgb.r),
          cgSchlickFresnel(ndotv, f0Rgb.g),
          cgSchlickFresnel(ndotv, f0Rgb.b)
        );
        // Beer-Lambert optical thickness absorption (edges denser & richer!)
        float pathLen = uThickness / max(0.22, ndotv);
        vec3 transmitCol = cgBeerLambert(uAttnColor, uAttnDist, pathLen);
        // Dual studio strip softbox specular glints
        vec3 L1 = normalize(vec3(0.65, 0.72, 0.55));
        vec3 L2 = normalize(vec3(-0.78, 0.42, -0.35));
        float spec1 = pow(max(dot(N, normalize(L1 + V)), 0.0), 160.0) * 1.4;
        float spec2 = pow(max(dot(N, normalize(L2 + V)), 0.0), 64.0) * 0.55;
        vec3 col = mix(uTint * transmitCol, vec3(0.95, 0.98, 1.0), clamp(dot(fresRgb, vec3(0.333)) * 1.8, 0.0, 0.85));
        col += fresRgb * uRim * 0.55 + vec3(spec1 + spec2);
        float fresAvg = dot(fresRgb, vec3(0.333));
        float alpha = clamp(uBaseOpacity + fresAvg * (uRim * 1.15) + (1.0 - dot(transmitCol, vec3(0.333))) * 0.35, 0.06, 0.94);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}
