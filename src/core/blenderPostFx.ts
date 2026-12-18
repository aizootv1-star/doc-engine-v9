import * as THREE from "three";
import {
  BloomEffect,
  DepthOfFieldEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from "postprocessing";
import { N8AOPostPass } from "n8ao";

export interface BlenderPostFxOptions {
  width: number;
  height: number;
  enableN8ao?: boolean;
  enableDof?: boolean;
  focusDistance?: number;
  focalLength?: number;
  bokehScale?: number;
  bloomIntensity?: number;
  bloomThreshold?: number;
}

/**
 * Imperative Blender 4.x EEVEE-Next post-processing stack (`pmndrs/postprocessing` + `n8ao`):
 * Zero React 19 peer-dep conflicts and 100% deterministic frame rendering.
 */
export function createBlenderEeveeComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  opts: BlenderPostFxOptions,
): EffectComposer {
  const composer = new EffectComposer(renderer, {
    frameBufferType: THREE.HalfFloatType,
  });

  composer.addPass(new RenderPass(scene, camera));

  if (opts.enableN8ao !== false) {
    const n8aoPass = new N8AOPostPass(scene, camera, opts.width, opts.height);
    n8aoPass.configuration.aoRadius = 1.4;
    n8aoPass.configuration.distanceFalloff = 0.85;
    n8aoPass.configuration.intensity = 2.6;
    n8aoPass.configuration.aoSamples = 16;
    n8aoPass.configuration.denoiseSamples = 6;
    n8aoPass.configuration.halfRes = false;
    composer.addPass(n8aoPass);
  }

  const effects: Array<BloomEffect | DepthOfFieldEffect | ToneMappingEffect | VignetteEffect> = [];

  if (opts.enableDof) {
    effects.push(
      new DepthOfFieldEffect(camera, {
        focusDistance: opts.focusDistance ?? 0.02,
        focalLength: opts.focalLength ?? 0.045,
        bokehScale: opts.bokehScale ?? 2.4,
      }),
    );
  }

  effects.push(
    new BloomEffect({
      luminanceThreshold: opts.bloomThreshold ?? 0.88,
      luminanceSmoothing: 0.16,
      intensity: opts.bloomIntensity ?? 0.35,
      mipmapBlur: true,
    }),
  );

  effects.push(new VignetteEffect({ eskil: false, offset: 0.22, darkness: 0.42 }));
  effects.push(new ToneMappingEffect({ mode: ToneMappingMode.AGX }));

  composer.addPass(new EffectPass(camera, ...effects));
  return composer;
}
