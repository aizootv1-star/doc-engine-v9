/**
 * `src/runtime/dof_optics_pass.js` — GLSL ES 3.00 (`THREE.GLSL3`) Thin-Lens Rack-Focus Bokeh DoF (v10.3).
 *
 * - Safe WebGL2 `DepthTexture` (`NearestFilter`, `samples: 0`, `UnsignedIntType`, `DepthFormat`).
 * - 16-tap Vogel golden-angle spiral gather with foreground edge-bleed suppression.
 * - Auto-bypasses cleanly when `!enabled || fStop >= 5.6` to save 8-12 ms/f on wide shots.
 * - Deterministic focus breathing (±2.5% FOV shift as focus pulls 0.4m -> 5.0m).
 */
import * as THREE from "three";

export function createSafeDepthTexture(width, height) {
  const depthTex = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
  depthTex.format = THREE.DepthFormat;
  depthTex.minFilter = THREE.NearestFilter; // Mandatory in WebGL2 (LinearFilter fails completeness!)
  depthTex.magFilter = THREE.NearestFilter;
  depthTex.generateMipmaps = false;
  return depthTex;
}

export function applyFocusBreathingFov(baseFovDeg, focusDistM) {
  const clamped = Math.max(0.0, Math.min(1.0, Number(focusDistM || 2.5) / 5.0));
  return baseFovDeg * (1.0 + 0.025 * (1.0 - clamped));
}

const DOF_VERT = /* glsl */ `
  out vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const DOF_FRAG = /* glsl */ `
  in vec2 vUv;
  uniform sampler2D uColor;
  uniform sampler2D uDepth;
  uniform vec2 uRes;
  uniform float uNear;
  uniform float uFar;
  uniform float uFocusDistM;
  uniform float uFocalMm;
  uniform float uApertureF;
  uniform float uSensorHeightMm;
  uniform float uMaxCocPx;
  out vec4 fragColor;

  float linearizeDepth(float d) {
    float zNdc = d * 2.0 - 1.0;
    return (2.0 * uNear * uFar) / max(1e-4, uFar + uNear - zNdc * (uFar - uNear));
  }

  float calcCocPx(float depthM) {
    float denom = max(uFocusDistM * 1000.0 - uFocalMm, 1.0);
    float cocMm = abs(depthM - uFocusDistM) / max(depthM, 0.05) * (uFocalMm * uFocalMm) / max(uApertureF * denom, 0.1);
    return clamp(cocMm * (uRes.y / max(uSensorHeightMm, 1.0)), 0.0, uMaxCocPx);
  }

  void main() {
    vec3 centerCol = texture(uColor, vUv).rgb;
    float centerDepth = linearizeDepth(texture(uDepth, vUv).x);
    float centerCoc = calcCocPx(centerDepth);
    if (centerCoc < 0.6) {
      fragColor = vec4(centerCol, 1.0);
      return;
    }

    vec3 acc = centerCol;
    float wSum = 1.0;
    const int TAPS = 16;
    for (int i = 0; i < TAPS; i++) {
      float r = centerCoc * sqrt((float(i) + 0.5) / float(TAPS));
      float theta = float(i) * 2.3999632; // golden angle
      vec2 uvS = clamp(vUv + vec2(cos(theta), sin(theta)) * r / max(uRes, vec2(1.0)), 0.0, 1.0);
      float sDepth = linearizeDepth(texture(uDepth, uvS).x);
      float sCoc = calcCocPx(sDepth);
      // Foreground edge-bleed suppression: distant blur cannot smear over sharp foreground silhouette
      float fgGuard = sDepth > centerDepth ? smoothstep(0.0, 0.35, sCoc / max(centerCoc, 0.1)) : 1.0;
      float w = fgGuard;
      acc += texture(uColor, uvS).rgb * w;
      wSum += w;
    }
    fragColor = vec4(acc / max(wSum, 1e-4), 1.0);
  }
`;

export class DofOpticsPass {
  constructor(renderer, width, height, opts = {}) {
    this.renderer = renderer;
    this.width = width;
    this.height = height;
    this.fStop = Number(opts.fStop ?? 2.8);
    this.focalMm = Number(opts.focalMm ?? 50);
    this.enabled = opts.enabled !== false && this.fStop < 5.6;

    this.outRT = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      samples: 0,
    });
    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: DOF_VERT,
      fragmentShader: DOF_FRAG,
      uniforms: {
        uColor: { value: null },
        uDepth: { value: null },
        uRes: { value: new THREE.Vector2(width, height) },
        uNear: { value: Number(opts.near ?? 0.1) },
        uFar: { value: Number(opts.far ?? 100.0) },
        uFocusDistM: { value: Number(opts.focusDistM ?? 2.4) },
        uFocalMm: { value: this.focalMm },
        uApertureF: { value: Math.max(1.2, this.fStop) },
        uSensorHeightMm: { value: Number(opts.sensorHeightMm ?? 24.0) },
        uMaxCocPx: { value: 14.0 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.quadScene = new THREE.Scene();
    this.quadScene.add(new THREE.Mesh(this.quadGeo, this.mat));
  }

  render(colorTex, depthTex, camera, focusDistM) {
    if (!this.enabled || !depthTex || this.fStop >= 5.6) {
      return colorTex;
    }
    this.mat.uniforms.uColor.value = colorTex;
    this.mat.uniforms.uDepth.value = depthTex;
    this.mat.uniforms.uNear.value = camera.near || 0.1;
    this.mat.uniforms.uFar.value = camera.far || 100.0;
    this.mat.uniforms.uFocusDistM.value = Math.max(0.15, focusDistM);
    this.renderer.setRenderTarget(this.outRT);
    this.renderer.render(this.quadScene, this.orthoCam);
    return this.outRT.texture;
  }

  dispose() {
    this.outRT.dispose();
    this.quadGeo.dispose();
    this.mat.dispose();
  }
}
