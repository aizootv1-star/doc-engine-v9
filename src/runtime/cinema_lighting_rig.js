/**
 * `src/runtime/cinema_lighting_rig.js` — Feature-Film Lighting & GI Transport Kit (v10.3).
 *
 * Pure ESM for Three.js r187 WebGL2 (`Colab T4 10_nvidia.json` EGL):
 *  - Procedural dark-studio HDR softbox PMREM + 2 black negative-fill flags (zero grey ambient!)
 *  - `RectAreaLight` LTC specular key + tight-frustum `PCFShadowMap` DirectionalLight (or 3-cascade CSM)
 *  - Grounded contact-shadow disc (`0.2 ms/f` radial quadratic falloff)
 *  - 9-band SH `LightProbeGenerator.fromCubeRenderTarget` fake bounce GI
 *  - `GroundedSkybox` (modern r187 replacement for deprecated GroundProjectedEnv!)
 *  - Scale-gated volumetric Tyndall light-shaft cards (disabled in vacuum/cleanroom/macro)
 */
import * as THREE from "three";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import { LightProbeGenerator } from "three/examples/jsm/lights/LightProbeGenerator.js";
import { GroundedSkybox } from "three/examples/jsm/objects/GroundedSkybox.js";
import { CSM } from "three/examples/jsm/csm/CSM.js";

const NO_FOG_OR_BEAM_ENVS = new Set(["vacuum_space", "cleanroom_iso1", "macro_tabletop"]);

export function kelvinToHex(kelvin = 5600) {
  const k = Math.max(1800, Math.min(10000, Number(kelvin)));
  if (k <= 2200) return 0xff8912;
  if (k <= 3000) return 0xffb46b;
  if (k <= 3600) return 0xffc68a;
  if (k <= 4500) return 0xffe0b8;
  if (k <= 6000) return 0xfff6e8;
  if (k <= 7000) return 0xdcebff;
  return 0x93c5fd;
}

/**
 * Build a dark-studio PMREM environment with HDR emissive softbox strips & black negative-fill flags.
 */
export function buildDarkStudioPmrem(renderer, opts = {}) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(opts.roomHex ?? 0x05080d);

  // Dark matte walls act as negative fill for real shadow contrast (DR 130-195)
  const negMat = new THREE.MeshBasicMaterial({ color: 0x010102 });
  const flagL = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), negMat);
  flagL.position.set(-5.5, 1.5, 0);
  flagL.lookAt(0, 1, 0);
  envScene.add(flagL);

  const makeCard = (hex, intensity, w, h, pos, target = [0, 0.5, 0]) => {
    const col = new THREE.Color(hex).multiplyScalar(intensity);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
    mesh.position.set(...pos);
    mesh.lookAt(...target);
    envScene.add(mesh);
  };

  makeCard(kelvinToHex(opts.keyKelvin ?? 5600), opts.keyIntensity ?? 12.0, 5.5, 2.2, [3.2, 4.5, 3.8]);
  makeCard(kelvinToHex(opts.rimKelvin ?? 7600), opts.rimIntensity ?? 9.5, 4.8, 1.2, [-3.0, 3.2, -4.2]);
  makeCard(opts.bounceHex ?? 0x1a2634, opts.bounceIntensity ?? 0.6, 8.0, 8.0, [0, -2.5, 0], [0, 1, 0]);

  const rt = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  envScene.traverse((o) => {
    if (o.isMesh) {
      o.geometry.dispose();
      o.material.dispose();
    }
  });
  return rt;
}

/**
 * Attach LTC RectAreaLight + tight-frustum PCFShadowMap DirectionalLight (hero-fitted shadow texels).
 */
export function attachCinemaKeyAndRimRig(scene, renderer, heroRadius = 2.0, opts = {}) {
  RectAreaLightUniformsLib.init();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // Banned PCFSoftShadowMap on Three r187

  const keyCol = kelvinToHex(opts.keyKelvin ?? 5600);
  const rimCol = kelvinToHex(opts.rimKelvin ?? 7600);
  const shadowSize = opts.shadowMapSize >= 4096 ? 4096 : 2048;

  const rectKey = new THREE.RectAreaLight(keyCol, opts.rectIntensity ?? 4.2, 3.8, 1.6);
  rectKey.position.set(heroRadius * 1.8, heroRadius * 2.1, heroRadius * 1.9);
  rectKey.lookAt(0, 0, 0);
  scene.add(rectKey);

  const dirKey = new THREE.DirectionalLight(keyCol, opts.dirIntensity ?? 2.4);
  dirKey.position.copy(rectKey.position);
  dirKey.castShadow = true;
  dirKey.shadow.mapSize.set(shadowSize, shadowSize);
  dirKey.shadow.radius = 3.5;
  dirKey.shadow.bias = -0.0005;
  dirKey.shadow.normalBias = 0.025;
  const f = Math.max(1.2, heroRadius * 1.25);
  dirKey.shadow.camera.left = -f;
  dirKey.shadow.camera.right = f;
  dirKey.shadow.camera.top = f;
  dirKey.shadow.camera.bottom = -f;
  dirKey.shadow.camera.near = 0.2;
  dirKey.shadow.camera.far = heroRadius * 8.0;
  scene.add(dirKey);

  const hemi = new THREE.HemisphereLight(rimCol, opts.bounceHex ?? 0x1e2430, Math.min(0.32, opts.hemiIntensity ?? 0.24));
  scene.add(hemi);

  scene.backgroundIntensity = opts.bgEnvScale ?? 0.28;
  return { rectKey, dirKey, hemi };
}

export function attachExteriorCsm(scene, camera, opts = {}) {
  const csm = new CSM({
    maxFar: opts.maxFar ?? 180,
    cascades: 3,
    mode: "practical",
    parent: scene,
    shadowMapSize: opts.shadowMapSize ?? 2048,
    lightDirection: new THREE.Vector3(-0.6, -1.0, -0.5).normalize(),
    camera,
  });
  return csm;
}

export function createGroundedSkybox(hdrEquirectTex, height = 15, radius = 120) {
  return new GroundedSkybox(hdrEquirectTex, height, radius);
}

export function bakeShLightProbe(renderer, scene, pos = new THREE.Vector3(0, 1, 0)) {
  const cubeRT = new THREE.WebGLCubeRenderTarget(16, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(0.1, 200, cubeRT);
  cubeCam.position.copy(pos);
  cubeCam.update(renderer, scene);
  const probe = LightProbeGenerator.fromCubeRenderTarget(renderer, cubeRT);
  cubeRT.dispose();
  return probe;
}

export function createContactShadowDisc(radius = 1.4, opacity = 0.55) {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uOpacity: { value: opacity } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uOpacity;
      void main() {
        float d = length((vUv - 0.5) * 2.0);
        float a = (1.0 - smoothstep(0.0, 1.0, d));
        gl_FragColor = vec4(0.0, 0.0, 0.0, a * a * uOpacity);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "contact_shadow_disc";
  mesh.position.y = 0.002;
  return mesh;
}

export function createTyndallBeamCard(environmentClass, opts = {}) {
  if (NO_FOG_OR_BEAM_ENVS.has(String(environmentClass || ""))) return null;
  const geo = new THREE.PlaneGeometry(opts.width ?? 3.5, opts.height ?? 7.5);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(opts.hex ?? 0x93c5fd) },
      uOpacity: { value: Math.min(0.22, opts.opacity ?? 0.11) },
      uTime: { value: 0.0 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform vec3 uColor; uniform float uOpacity; uniform float uTime;
      void main() {
        float topFade = smoothstep(0.0, 0.25, 1.0 - vUv.y);
        float sideFade = pow(max(0.0, 1.0 - abs(vUv.x - 0.5) * 2.0), 2.2);
        float dust = 0.85 + 0.15 * sin(vUv.y * 18.0 - uTime * 0.8 + sin(vUv.x * 12.0));
        gl_FragColor = vec4(uColor * dust, topFade * sideFade * uOpacity);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "tyndall_beam_card";
  return mesh;
}
