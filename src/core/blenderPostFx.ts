import * as THREE from "three";
import {
  BlendFunction,
  BloomEffect,
  ChromaticAberrationEffect,
  DepthOfFieldEffect,
  Effect,
  EffectAttribute,
  EffectComposer,
  EffectPass,
  LensDistortionEffect,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
} from "postprocessing";
import { N8AOPostPass } from "n8ao";
import { resolveActiveRealismProfile, resolveLookProfile, type LookProfileId, type RealismProfileId } from "./proceduralPbrKit";

const FILM_FINISH_FRAGMENT = /* glsl */ `
uniform float uGrainStrength;
uniform float uVignetteDarkness;
uniform float uFrameSeed;
uniform float uPunchyLook;

float ffHash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float ffTpdf(vec2 px, float seed) {
  float r1 = ffHash12(px + vec2(seed * 13.7, seed * 29.3));
  float r2 = ffHash12(px + vec2(seed * 41.1 + 7.9, seed * 19.9 + 3.1));
  return (r1 + r2 - 1.0);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 col = max(inputColor.rgb, vec3(0.0));

  // Optional Prisma AgX-Punchy filmic grade look (calibrated to match cleanGlslLib.ts cgAgxPunchy: pow 1.35 / sat 1.40 with soft toe guard)
  if (uPunchyLook > 0.5) {
    vec3 toeSafe = max(col, vec3(0.0));
    col = mix(toeSafe, pow(toeSafe, vec3(1.30)), smoothstep(0.0, 0.14, max(toeSafe.r, max(toeSafe.g, toeSafe.b))));
    float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = clamp(vec3(l) + (col - vec3(l)) * 1.36, 0.0, 1.0);
  }

  // Subtle natural cos^4 optical lens vignetting (never muddy black walls)
  vec2 q = (uv - 0.5) * 1.45;
  float r2 = dot(q, q);
  float vig = 1.0 / ((1.0 + r2 * uVignetteDarkness * 1.25) * (1.0 + r2 * uVignetteDarkness * 1.25));
  col *= mix(1.0, clamp(vig, 0.42, 1.0), clamp(uVignetteDarkness * 3.0, 0.0, 0.85));

  // Photochemical 35mm luminance-weighted film grain (strongest in shadows/midtones, subtle in highlights)
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float grainWeight = clamp(1.0 - smoothstep(0.15, 0.95, luma), 0.18, 1.0);
  float g = (ffHash12(gl_FragCoord.xy + vec2(uFrameSeed * 17.13, uFrameSeed * 31.71)) - 0.5) * 2.0;
  col += g * uGrainStrength * grainWeight;

  // Triangular-PDF (TPDF) anti-banding dither before 8-bit/10-bit quantization
  col += ffTpdf(gl_FragCoord.xy, uFrameSeed) / 255.0;

  outputColor = vec4(clamp(col, 0.0, 1.0), inputColor.a);
}
`;

export class FilmFinishEffect extends Effect {
  constructor(opts: { grainStrength?: number; vignetteDarkness?: number; frameSeed?: number; punchyLook?: boolean } = {}) {
    super("FilmFinishEffect", FILM_FINISH_FRAGMENT, {
      blendFunction: BlendFunction.SRC,
      attributes: EffectAttribute.NONE,
      uniforms: new Map<string, THREE.Uniform<number>>([
        ["uGrainStrength", new THREE.Uniform(Math.max(0, Math.min(0.014, opts.grainStrength ?? 0.004)))],
        ["uVignetteDarkness", new THREE.Uniform(Math.max(0, Math.min(0.24, opts.vignetteDarkness ?? 0.16)))],
        ["uFrameSeed", new THREE.Uniform(opts.frameSeed ?? 0)],
        ["uPunchyLook", new THREE.Uniform(opts.punchyLook ? 1 : 0)],
      ]),
    });
  }

  setFrameSeed(seed: number): void {
    const u = this.uniforms.get("uFrameSeed");
    if (u) u.value = seed;
  }
}

export interface BlenderPostFxOptions {
  width: number;
  height: number;
  realismProfile?: RealismProfileId | string;
  lookProfile?: LookProfileId | string;
  toneMapping?: "agx" | "agx_punchy" | "aces_filmic" | "neutral";
  enableN8ao?: boolean;
  enableDof?: boolean;
  focusDistance?: number;
  focalLength?: number;
  bokehScale?: number;
  bloomIntensity?: number;
  bloomThreshold?: number;
  bloomRadius?: number;
  chromaticAberration?: number;
  filmGrain?: number;
  vignetteDarkness?: number;
  enableLensDistortion?: boolean;
  enableSmaa?: boolean;
  frameSeed?: number;
}

export interface BlenderComposerHandle {
  composer: EffectComposer;
  filmFinish: FilmFinishEffect;
  setFrameSeed: (seed: number) => void;
  dispose: () => void;
}

/**
 * Universal 8-Law Uber-Shader Post-Processing Stack (`pmndrs/postprocessing` + `n8ao`):
 * Strict physical order:
 *   1. Linear HDR RenderPass (`HalfFloatType`, base renderer `NoToneMapping`)
 *   2. N8AO (`gammaCorrection = false`, `halfRes: true` on CPU for ~4x speed!)
 *   3. Pass A (Linear HDR): Physical Bokeh DoF -> Mipmap Bloom (`threshold > 1.0`) ->
 *      Subtle Lens Distortion -> Edge-Weighted Chromatic Aberration (`< 0.0012`) -> AgX / ACES
 *   4. Pass B (Display): Fused 35mm Luminance Grain + cos^4 Vignette + TPDF Dither + SMAA Ultra
 */
export function createBlenderEeveeComposerHandle(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  opts: BlenderPostFxOptions,
): BlenderComposerHandle {
  const prof = resolveActiveRealismProfile(opts.realismProfile);
  const lookProf = opts.lookProfile ? resolveLookProfile(opts.lookProfile) : null;
  const effectiveToneMapping = opts.toneMapping ?? lookProf?.toneMapping ?? "agx_punchy";

  // Enforce zero double tone-mapping on base renderer whenever composer owns output
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  let composer: EffectComposer;
  try {
    composer = new EffectComposer(renderer, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: prof.multisampling,
    });
  } catch {
    // Graceful fallback if software WebGL2 rejects MSAA FBOs (SMAA Ultra still cleans edges!)
    composer = new EffectComposer(renderer, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: 0,
    });
  }

  composer.addPass(new RenderPass(scene, camera));

  const useN8ao = opts.enableN8ao ?? prof.enableN8ao;
  if (useN8ao && prof.n8aoSamples > 0) {
    const n8aoPass = new N8AOPostPass(scene, camera, opts.width, opts.height);
    (n8aoPass.configuration as unknown as Record<string, unknown>).gammaCorrection = false; // Law 7: prevent double-gamma darkening!
    n8aoPass.configuration.halfRes = prof.n8aoHalfRes;
    n8aoPass.configuration.aoRadius = 1.35;
    n8aoPass.configuration.distanceFalloff = 0.85;
    n8aoPass.configuration.intensity = 2.35;
    n8aoPass.configuration.aoSamples = prof.n8aoSamples;
    n8aoPass.configuration.denoiseSamples = prof.n8aoDenoiseSamples;
    composer.addPass(n8aoPass);
  }

  // Pass A: Linear HDR Optics + Tone Mapping
  const linearEffects: Effect[] = [];
  const useDof = opts.enableDof ?? prof.enableDof;
  if (useDof) {
    linearEffects.push(
      new DepthOfFieldEffect(camera, {
        focusDistance: opts.focusDistance ?? 0.025,
        focalLength: opts.focalLength ?? 0.045,
        bokehScale: opts.bokehScale ?? 2.2,
      }),
    );
  }

  const safeBloomThreshold = Math.max(1.02, opts.bloomThreshold ?? lookProf?.bloomThreshold ?? prof.bloomThreshold);
  // Tight selective mipmap glare by default (0.48); cinema halation presets opt into radius up to 0.78!
  const safeBloomRadius = Math.max(0.25, Math.min(0.78, opts.bloomRadius ?? lookProf?.bloomRadius ?? prof.bloomRadius ?? 0.48));
  linearEffects.push(
    new BloomEffect({
      luminanceThreshold: safeBloomThreshold,
      luminanceSmoothing: 0.16,
      intensity: Math.min(0.42, opts.bloomIntensity ?? lookProf?.bloomIntensity ?? prof.bloomIntensity),
      mipmapBlur: true,
      radius: safeBloomRadius,
    }),
  );

  if (opts.enableLensDistortion) {
    linearEffects.push(
      new LensDistortionEffect({
        distortion: new THREE.Vector2(0.012, 0.012),
        principalPoint: new THREE.Vector2(0, 0),
        focalLength: new THREE.Vector2(1, 1),
        skew: 0,
      }),
    );
  }

  const caVal = Math.min(0.0011, Math.max(0, opts.chromaticAberration ?? prof.chromaticAberration));
  if (caVal > 0) {
    linearEffects.push(
      new ChromaticAberrationEffect({
        offset: new THREE.Vector2(caVal, caVal * 0.6),
        radialModulation: true,
        modulationOffset: 0.25,
      }),
    );
  }

  const tmMode =
    effectiveToneMapping === "aces_filmic"
      ? ToneMappingMode.ACES_FILMIC
      : effectiveToneMapping === "neutral"
        ? ToneMappingMode.NEUTRAL
        : ToneMappingMode.AGX;
  linearEffects.push(new ToneMappingEffect({ mode: tmMode }));
  composer.addPass(new EffectPass(camera, ...linearEffects));

  // Pass B: Display-referred Fused Genre-Adaptive Grain + cos^4 Vignette + TPDF Dither + SMAA Ultra
  const filmFinish = new FilmFinishEffect({
    grainStrength: Math.min(0.014, opts.filmGrain ?? lookProf?.filmGrain ?? prof.filmGrain),
    vignetteDarkness: Math.min(0.24, opts.vignetteDarkness ?? lookProf?.vignetteDarkness ?? prof.vignetteDarkness),
    frameSeed: opts.frameSeed ?? 0,
    punchyLook: effectiveToneMapping === "agx_punchy",
  });
  const displayEffects: Effect[] = [filmFinish];
  if (opts.enableSmaa ?? prof.enableSmaa) {
    displayEffects.push(new SMAAEffect({ preset: SMAAPreset.ULTRA }));
  }
  composer.addPass(new EffectPass(camera, ...displayEffects));

  return {
    composer,
    filmFinish,
    setFrameSeed: (seed: number) => filmFinish.setFrameSeed(seed),
    dispose: () => composer.dispose(),
  };
}

/** Backwards-compatible wrapper returning raw `EffectComposer`. */
export function createBlenderEeveeComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  opts: BlenderPostFxOptions,
): EffectComposer {
  return createBlenderEeveeComposerHandle(renderer, scene, camera, opts).composer;
}
