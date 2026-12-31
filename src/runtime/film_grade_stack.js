/**
 * `src/runtime/film_grade_stack.js` — 100% GLSL ES 3.00 (`THREE.GLSL3`) Film-Grade & Optical Emulsion Stack (v10.3).
 *
 * Strict physical order:
 *   Linear HDR (HalfFloatType, NoToneMapping) ->
 *     1. Dual-Kawase 1/2 -> 1/4 -> 1/8 -> 1/16 Pyramid (tight bloom + STRICT OPT-IN warm-red halation)
 *     2. DRT Switch: MIT `cgAgxPunchy` (outputs display ~2.2 sRGB directly, NO extra pow!)
 *                    OR Apache-2.0 `cgKhronosNeutral` (outputs linear -> IEC exact sRGB OETF!)
 *     3. Optional trilinear 3D `.cube` LUT (`LUTCubeLoader` Data3DTexture + 2x2x2 identity fallback!)
 *     4. Subtle radial lateral CA (<=0.0011) + cos^4 optical vignette (<=0.24)
 *     5. Luma-weighted 35mm dye-cloud organic grain (1.35px cluster) + Jorge Jimenez IGN/TPDF dither
 *
 * Three.js r187 GLSL3 rule: NEVER write the version pragma or redeclare `position`/`uv` inside ShaderMaterial!
 */
import * as THREE from "three";

export const HALATION_ALLOWED_PROFILES = new Set([
  "crime_noir_dossier",
  "history_archival_doc",
  "fire_space_cinema",
  "warm_food_craft",
  "aviation_industrial",
]);

export const HALATION_BANNED_PROFILES = new Set([
  "dark_liquid_glass",
  "light_glass_interrupt",
  "semiconductor_noir",
  "hardware_gallery_light",
  "clean_science_editorial",
  "medical_clinical_3d",
  "ocean_subsea_geo",
  "finance_saas_editorial",
  "stylized_cartoon_clay",
]);

export function resolveHalationConfig(cinemaSpec = {}) {
  const look = String(cinemaSpec.lookProfile || "");
  const req = cinemaSpec.halation || {};
  const enabled = req.enabled === true; // STRICT OPT-IN (default false)
  if (!enabled) {
    return { enabled: false, thresh: 1.15, strength: 0.0 };
  }
  if (HALATION_BANNED_PROFILES.has(look) && !cinemaSpec.halationOverrideReason) {
    return { enabled: false, thresh: 1.15, strength: 0.0, blockedReason: `banned_for_${look}` };
  }
  const thresh = Math.max(1.05, Number(req.thresh ?? 1.15));
  const strength = Math.max(0.0, Math.min(0.18, Number(req.strength ?? 0.10)));
  return { enabled: strength > 0.0, thresh, strength };
}

/**
 * Mandatory 2x2x2 identity `Data3DTexture` so WebGL2 `sampler3D` is always TEXTURE_3D-complete
 * even when no `.cube` LUT file is loaded (`uHasLut == 0`).
 */
export function createIdentityLut3D() {
  const size = 2;
  const data = new Uint8Array(size * size * size * 4);
  let ptr = 0;
  for (let b = 0; b < size; b += 1) {
    for (let g = 0; g < size; g += 1) {
      for (let r = 0; r < size; r += 1) {
        data[ptr++] = r * 255;
        data[ptr++] = g * 255;
        data[ptr++] = b * 255;
        data[ptr++] = 255;
      }
    }
  }
  const tex = new THREE.Data3DTexture(data, size, size, size);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.wrapR = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

const PASS_VERT = /* glsl */ `
  out vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const EXTRACT_FRAG = /* glsl */ `
  in vec2 vUv;
  uniform sampler2D uSrc;
  uniform float uBloomThresh;
  uniform float uHalThresh;
  uniform float uHalEnabled;
  out vec4 fragColor;

  vec3 softExtract(vec3 hdr, float thresh, float knee) {
    float peak = max(hdr.r, max(hdr.g, hdr.b));
    float soft = clamp(peak - thresh + knee, 0.0, 2.0 * knee);
    soft = (soft * soft) / (4.0 * knee + 1e-5);
    float w = max(soft, peak - thresh) / max(peak, 1e-5);
    return hdr * max(w, 0.0);
  }

  void main() {
    vec3 hdr = max(texture(uSrc, vUv).rgb, vec3(0.0));
    vec3 bloom = softExtract(hdr, uBloomThresh, 0.25);
    vec3 hal = vec3(0.0);
    if (uHalEnabled > 0.5) {
      float peak = max(hdr.r, max(hdr.g, hdr.b));
      // Warm-bias gate prevents cyan/teal UI highlights from turning muddy brownish-red.
      float warmBias = clamp((hdr.r - 0.15 * hdr.b) / max(peak, 1e-5), 0.0, 1.0);
      hal = softExtract(hdr, uHalThresh, 0.20) * warmBias * vec3(1.00, 0.24, 0.03);
    }
    fragColor = vec4(bloom + hal, 1.0);
  }
`;

const KAWASE_DOWN_FRAG = /* glsl */ `
  in vec2 vUv;
  uniform sampler2D uSrc;
  uniform vec2 uHalfPixel;
  out vec4 fragColor;

  void main() {
    vec3 sum = texture(uSrc, vUv).rgb * 4.0;
    sum += texture(uSrc, vUv - uHalfPixel).rgb;
    sum += texture(uSrc, vUv + uHalfPixel).rgb;
    sum += texture(uSrc, vUv + vec2(uHalfPixel.x, -uHalfPixel.y)).rgb;
    sum += texture(uSrc, vUv - vec2(uHalfPixel.x, -uHalfPixel.y)).rgb;
    fragColor = vec4(sum / 8.0, 1.0);
  }
`;

const COMPOSITE_FRAG = /* glsl */ `
  in vec2 vUv;
  uniform sampler2D uHdr;
  uniform sampler2D uMip2;
  uniform sampler2D uMip4;
  uniform sampler2D uMip8;
  uniform sampler2D uMip16;
  uniform sampler3D uLut3D;
  uniform float uHasLut;
  uniform float uLutSize;
  uniform float uLutStrength;
  uniform float uEv;
  uniform vec3 uBlackFloor;
  uniform float uBloomIntensity;
  uniform float uHalationStrength;
  uniform int uDrtMode;
  uniform float uCaStrength;
  uniform float uVignetteDarkness;
  uniform float uGrainStrength;
  uniform float uFrameSeed;
  out vec4 fragColor;

  vec3 cgAgxPunchy(vec3 col) {
    const mat3 agxIn = mat3(
      0.842479062253094, 0.0423282422610123, 0.0423756549057051,
      0.0784335999999992, 0.878468636469772, 0.0784336,
      0.0792237451477643, 0.0791661274605434, 0.879142973793104
    );
    const mat3 agxOut = mat3(
      1.19687900512017, -0.0528968517574562, -0.0529716355144438,
      -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
      -0.0990297440797205, -0.0989611768448433, 1.15107367264116
    );
    vec3 v = max(agxIn * max(col, vec3(0.0)), vec3(1e-6));
    v = clamp((log2(v) + 12.47393) / 16.5, 0.0, 1.0);
    vec3 v2 = v * v;
    vec3 v4 = v2 * v2;
    v = 15.5 * v4 * v2 - 40.14 * v4 * v + 31.96 * v4 - 6.868 * v2 * v + 0.4298 * v2 + 0.1191 * v - 0.00232;
    v = pow(max(v, vec3(0.0)), vec3(1.35));
    float grey = dot(v, vec3(0.2126, 0.7152, 0.0722));
    v = vec3(grey) + (v - vec3(grey)) * 1.4;
    return clamp(agxOut * max(v, vec3(0.0)), 0.0, 1.0);
  }

  vec3 cgKhronosNeutral(vec3 col) {
    const float startCompression = 0.76;
    const float desaturation = 0.15;
    vec3 c = max(col, vec3(0.0));
    float x = min(c.r, min(c.g, c.b));
    float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
    c -= vec3(offset);
    float peak = max(c.r, max(c.g, c.b));
    if (peak >= startCompression) {
      float d = 1.0 - startCompression;
      float newPeak = 1.0 - d * d / (peak + d - startCompression);
      c *= newPeak / max(peak, 1e-5);
      float g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
      c = mix(c, vec3(newPeak), g);
    }
    return clamp(c, 0.0, 1.0);
  }

  vec3 linearToSrgbExact(vec3 x) {
    vec3 lo = 12.92 * x;
    vec3 hi = 1.055 * pow(max(x, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), x));
  }

  float ign(vec2 px) {
    return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715))));
  }

  vec3 sampleHdrWithCa(vec2 uv) {
    if (uCaStrength <= 0.00001) return texture(uHdr, uv).rgb;
    vec2 dir = uv - 0.5;
    float rDist = dot(dir, dir);
    vec2 off = dir * rDist * uCaStrength * 2.5;
    float r = texture(uHdr, clamp(uv + off, 0.0, 1.0)).r;
    float g = texture(uHdr, uv).g;
    float b = texture(uHdr, clamp(uv - off, 0.0, 1.0)).b;
    return vec3(r, g, b);
  }

  void main() {
    vec3 hdr = max(sampleHdrWithCa(vUv), uBlackFloor);
    vec3 glow = (0.50 * texture(uMip2, vUv).rgb + 0.35 * texture(uMip4, vUv).rgb + 0.15 * texture(uMip8, vUv).rgb) * uBloomIntensity;
    vec3 hal = (0.50 * texture(uMip4, vUv).rgb + 0.35 * texture(uMip8, vUv).rgb + 0.15 * texture(uMip16, vUv).rgb) * uHalationStrength;
    hdr = (hdr + glow + hal) * exp2(uEv);

    // DRT switch: Mode 0 = cgAgxPunchy (already sRGB ~2.2 -> NO OETF), Mode 1 = Khronos Neutral (+ sRGB OETF)
    vec3 srgb = (uDrtMode == 0) ? cgAgxPunchy(hdr) : linearToSrgbExact(cgKhronosNeutral(hdr));

    // Optional trilinear 3D .cube LUT (display-referred)
    if (uHasLut > 0.5 && uLutStrength > 0.001) {
      float lutScale = (uLutSize - 1.0) / max(uLutSize, 2.0);
      float lutOffset = 0.5 / max(uLutSize, 2.0);
      vec3 lutCol = texture(uLut3D, clamp(srgb, 0.0, 1.0) * lutScale + lutOffset).rgb;
      srgb = mix(srgb, lutCol, clamp(uLutStrength, 0.0, 0.45));
    }

    // Physical cos^4 optical lens vignette (subtle <=0.24)
    vec2 q = (vUv - 0.5) * 1.45;
    float r2 = dot(q, q);
    float vig = 1.0 / ((1.0 + r2 * uVignetteDarkness * 1.25) * (1.0 + r2 * uVignetteDarkness * 1.25));
    srgb *= mix(1.0, clamp(vig, 0.42, 1.0), clamp(uVignetteDarkness * 3.0, 0.0, 0.85));

    // Luma-weighted 35mm dye-cloud organic grain (1.35px cluster avoids H.264 static sparkle)
    float Y = dot(srgb, vec3(0.2126, 0.7152, 0.0722));
    float grainMask = smoothstep(0.02, 0.22, Y) * (1.0 - smoothstep(0.62, 0.96, Y));
    vec2 gCoord = floor(gl_FragCoord.xy / 1.35) + vec2(uFrameSeed * 13.7, uFrameSeed * 29.3);
    float gLuma = ign(gCoord) + ign(gCoord + 17.3) - 1.0;
    vec3 gChroma = vec3(ign(gCoord + 5.1) - 0.5, ign(gCoord + 11.7) - 0.5, ign(gCoord + 23.9) - 0.5) * 0.25;
    srgb += (vec3(gLuma) + gChroma) * uGrainStrength * grainMask;

    // Jorge Jimenez IGN + TPDF anti-banding dither (+/-0.5/255 for 8-bit yuv420p)
    float tpdf = ign(gl_FragCoord.xy + uFrameSeed * 5.588238) + ign(gl_FragCoord.xy + uFrameSeed * 11.176476 + 13.0) - 1.0;
    fragColor = vec4(clamp(srgb + (tpdf / 255.0), 0.0, 1.0), 1.0);
  }
`;

function _makeMipRT(w, h) {
  return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    samples: 0,
  });
}

export class FilmGradeStack {
  constructor(renderer, width, height, cinemaSpec = {}) {
    this.renderer = renderer;
    this.width = width;
    this.height = height;
    this.halationCfg = resolveHalationConfig(cinemaSpec);
    this.drtMode = cinemaSpec.drtMode === "pbr_neutral" ? "pbr_neutral" : "agx_punchy";
    this.lutLoaded = "none";

    // Dual-Kawase 1/2 -> 1/4 -> 1/8 -> 1/16 pyramid
    this.mip2 = _makeMipRT(Math.floor(width / 2), Math.floor(height / 2));
    this.mip4 = _makeMipRT(Math.floor(width / 4), Math.floor(height / 4));
    this.mip8 = _makeMipRT(Math.floor(width / 8), Math.floor(height / 8));
    this.mip16 = _makeMipRT(Math.floor(width / 16), Math.floor(height / 16));
    this.dummyLut = createIdentityLut3D();

    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadGeo = new THREE.PlaneGeometry(2, 2);

    this.extractMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: PASS_VERT,
      fragmentShader: EXTRACT_FRAG,
      uniforms: {
        uSrc: { value: null },
        uBloomThresh: { value: Math.max(1.02, Number(cinemaSpec.bloomThreshold ?? 1.12)) },
        uHalThresh: { value: this.halationCfg.thresh },
        uHalEnabled: { value: this.halationCfg.enabled ? 1.0 : 0.0 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.downMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: PASS_VERT,
      fragmentShader: KAWASE_DOWN_FRAG,
      uniforms: {
        uSrc: { value: null },
        uHalfPixel: { value: new THREE.Vector2(0.5 / width, 0.5 / height) },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: PASS_VERT,
      fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        uHdr: { value: null },
        uMip2: { value: this.mip2.texture },
        uMip4: { value: this.mip4.texture },
        uMip8: { value: this.mip8.texture },
        uMip16: { value: this.mip16.texture },
        uLut3D: { value: this.dummyLut },
        uHasLut: { value: 0.0 },
        uLutSize: { value: 2.0 },
        uLutStrength: { value: Math.max(0.0, Math.min(0.45, Number(cinemaSpec.lutStrength ?? 0.0))) },
        uEv: { value: Number(cinemaSpec.exposureEv ?? 0.0) },
        uBlackFloor: { value: new THREE.Vector3(0.006, 0.008, 0.010) },
        uBloomIntensity: { value: Math.min(0.42, Number(cinemaSpec.bloomIntensity ?? 0.22)) },
        uHalationStrength: { value: this.halationCfg.strength },
        uDrtMode: { value: this.drtMode === "pbr_neutral" ? 1 : 0 },
        uCaStrength: { value: Math.min(0.0011, Math.max(0.0, Number(cinemaSpec.chromaticAberration ?? 0.0005))) },
        uVignetteDarkness: { value: Math.min(0.24, Math.max(0.0, Number(cinemaSpec.vignetteDarkness ?? 0.14))) },
        uGrainStrength: { value: Math.min(0.014, Math.max(0.0, Number(cinemaSpec.grainStrength ?? 0.004))) },
        uFrameSeed: { value: 0.0 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.quadMesh = new THREE.Mesh(this.quadGeo, this.extractMat);
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.quadMesh);
  }

  setLut3D(tex3D, label = "custom.cube", strength = 0.25) {
    if (!tex3D || !tex3D.image) return;
    this.compositeMat.uniforms.uLut3D.value = tex3D;
    this.compositeMat.uniforms.uHasLut.value = 1.0;
    this.compositeMat.uniforms.uLutSize.value = Number(tex3D.image.width || 33);
    this.compositeMat.uniforms.uLutStrength.value = Math.max(0.0, Math.min(0.45, strength));
    this.lutLoaded = label;
  }

  render(hdrTexture, frameSeed, blackFloorRgb = null) {
    // 1. Extract bright specular + gated warm-red halation -> mip2
    this.extractMat.uniforms.uSrc.value = hdrTexture;
    this.quadMesh.material = this.extractMat;
    this.renderer.setRenderTarget(this.mip2);
    this.renderer.render(this.quadScene, this.orthoCam);

    // 2. Dual-Kawase downsample chain (mip2 -> mip4 -> mip8 -> mip16)
    this.quadMesh.material = this.downMat;
    const steps = [
      [this.mip2, this.mip4],
      [this.mip4, this.mip8],
      [this.mip8, this.mip16],
    ];
    for (const [src, dst] of steps) {
      this.downMat.uniforms.uSrc.value = src.texture;
      this.downMat.uniforms.uHalfPixel.value.set(0.5 / src.width, 0.5 / src.height);
      this.renderer.setRenderTarget(dst);
      this.renderer.render(this.quadScene, this.orthoCam);
    }

    // 3. Final Display-Referred Composite -> canvas
    this.compositeMat.uniforms.uHdr.value = hdrTexture;
    this.compositeMat.uniforms.uFrameSeed.value = frameSeed;
    if (blackFloorRgb) {
      this.compositeMat.uniforms.uBlackFloor.value.set(...blackFloorRgb);
    }
    this.quadMesh.material = this.compositeMat;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.orthoCam);
  }

  dispose() {
    this.mip2.dispose();
    this.mip4.dispose();
    this.mip8.dispose();
    this.mip16.dispose();
    this.dummyLut.dispose();
    this.quadGeo.dispose();
    this.extractMat.dispose();
    this.downMat.dispose();
    this.compositeMat.dispose();
  }
}
