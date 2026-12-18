declare module "n8ao" {
  import type * as THREE from "three";
  import type { Pass } from "postprocessing";

  export enum DepthType {
    Auto = 0,
    DepthTexture = 1,
    DepthPass = 2,
  }

  export class N8AOPostPass extends Pass {
    configuration: {
      aoRadius: number;
      distanceFalloff: number;
      intensity: number;
      aoSamples: number;
      denoiseSamples: number;
      denoiseRadius: number;
      halfRes: boolean;
      color: THREE.Color;
    };
    constructor(scene: THREE.Scene, camera: THREE.Camera, width?: number, height?: number);
    setSize(width: number, height: number): void;
  }

  export class N8AOPass {
    constructor(scene: THREE.Scene, camera: THREE.Camera, width?: number, height?: number);
  }
}
