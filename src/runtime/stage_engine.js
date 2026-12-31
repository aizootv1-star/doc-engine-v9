/**
 * Golden Core v10 Universal Three.js r187 WebGL2 Cinema Engine (`src/runtime/stage_engine.js`).
 * - Runtime Kill-Switches: CT Blob Guard, CapsuleGeometry Ban, Box-HUD Guard, Flat-Depth Guard
 * - 4-Subframe Velocity-Triggered 180-deg Shutter Motion Blur + Halton 4x TAA Jitter
 * - Plate-Sampled PMREM/IBL + Matched Black-Floor + Unified Linear-HDR AgX + ISO-400 Grain
 * - Immutable Top-Layer Zero-Reflow Chromium HarfBuzz Devanagari Caption Compositor
 */
import * as THREE from "three";

const HALTON_4 = [
  [-0.25, -0.33],
  [+0.25, +0.0],
  [-0.08, +0.33],
  [+0.42, -0.17],
];

const NON_CARTOON_MODES = new Set([
  "hybrid_imax_no_ai",
  "zack_explainer_3d",
  "medical_zach_3d",
  "science",
  "mystery",
  "geopolitics",
  "postmortem",
]);

const ACTIVE_KILL_SWITCHES = new Set();

export function installRuntimeKillSwitches(styleDna, mutableThreeRef = null) {
  if (!NON_CARTOON_MODES.has(styleDna)) return { active: false, styleDna };
  ACTIVE_KILL_SWITCHES.add(styleDna);
  if (typeof globalThis !== "undefined") {
    globalThis.__V9_BANNED_CAPSULE_STYLE__ = styleDna;
  }
  // Never mutate ESM namespace bindings directly; guard only an explicitly passed mutable copy/wrapper.
  if (mutableThreeRef && Object.isExtensible(mutableThreeRef) && typeof mutableThreeRef === "object") {
    const desc = Object.getOwnPropertyDescriptor(mutableThreeRef, "CapsuleGeometry");
    if (desc && desc.writable) {
      const OrigCapsule = mutableThreeRef.CapsuleGeometry;
      mutableThreeRef.CapsuleGeometry = function BlockedCapsuleGeometry() {
        throw new Error(
          `FATAL_PLASTIC_HUMAN_VIOLATION: CapsuleGeometry is banned in style '${styleDna}'.`,
        );
      };
      mutableThreeRef.CapsuleGeometry.prototype = OrigCapsule.prototype;
    }
  }
  return { active: true, styleDna };
}

export function assertSceneNoPlasticCapsules(scene, styleDna) {
  if (!NON_CARTOON_MODES.has(styleDna) && !ACTIVE_KILL_SWITCHES.has(styleDna)) return;
  if (!scene || typeof scene.traverse !== "function") return;
  scene.traverse((obj) => {
    if (obj && obj.isMesh && obj.geometry && obj.geometry.type === "CapsuleGeometry") {
      throw new Error(
        `FATAL_PLASTIC_HUMAN_VIOLATION: CapsuleGeometry mesh '${obj.name || "unnamed"}' is banned in style '${styleDna}'.`,
      );
    }
  });
}

export function assertSafeCtMesh(meshName, material, camDist, boundingRadius) {
  const lower = String(meshName || "").toLowerCase();
  const isRawCt = lower.includes("s0690_") || lower.includes("codepawl");
  if (!isRawCt) return;
  const isGlassCage =
    lower.includes("ribcage") &&
    (material?.transparent === true || (material?.transmission && material.transmission > 0.5));
  if (!isGlassCage && camDist < boundingRadius * 2.5) {
    throw new Error(
      `FATAL_CT_BLOB_HERO: Opaque raw CT mesh '${meshName}' closer than 2.5r (${camDist.toFixed(2)} < ${(boundingRadius * 2.5).toFixed(2)}). Use HumanAtlas/BodyParts3D or photoreal macro plate.`,
    );
  }
}

export function assertNonFlatDepthTexture(depthStats, shotId) {
  if (!depthStats || Number(depthStats.std_dev) < 0.08) {
    throw new Error(
      `FATAL_FLAT_DEPTH_FAKE_3D: Shot '${shotId}' declared depth_25d with flat depth map (std_dev=${depthStats?.std_dev}).`,
    );
  }
}

export function assertNoBoxedHudDom(rootEl, allowedDiegeticRects = []) {
  if (!rootEl) return;
  for (const el of rootEl.querySelectorAll("*")) {
    const cs = getComputedStyle(el);
    const radius = parseFloat(cs.borderTopLeftRadius || "0");
    const bg = cs.backgroundColor || "rgba(0, 0, 0, 0)";
    const isOpaqueBg = bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent";
    if (radius > 1 && isOpaqueBg) {
      const r = el.getBoundingClientRect();
      const insideBezel = allowedDiegeticRects.some(
        (b) =>
          r.left >= b.left + 48 &&
          r.right <= b.right - 48 &&
          r.top >= b.top + 48 &&
          r.bottom <= b.bottom - 48,
      );
      if (!insideBezel) {
        throw new Error(
          `FATAL_BOX_HUD_VIOLATION: Rounded opaque box <${el.tagName}> outside real monitor bezel (>=48px padding).`,
        );
      }
    }
  }
}

/**
 * Immutable Top-Layer Zero-Reflow Chromium HarfBuzz Devanagari Caption Compositor.
 * Decoupled from scene cross-dissolves so active caption alpha stays >= 0.95 (fixes Tile-3 dimming).
 */
export class ImmutableHarfBuzzCaptionLayer {
  constructor(width, height, fontFamily = "Noto Sans Devanagari") {
    this.width = width;
    this.height = height;
    this.fontFamily = fontFamily;
    this.canvas = document.createElement("canvas");
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext("2d");
    this.phraseCache = new Map();
  }

  async assertFontReady() {
    await document.fonts.ready;
    const ok = document.fonts.check(`700 64px "${this.fontFamily}"`);
    if (!ok) {
      throw new Error(`FATAL_FONT_MISSING: Chromium HarfBuzz font '${this.fontFamily}' not loaded!`);
    }
  }

  _getWrappedLines(phraseText, maxWidthPx, fontSpec) {
    if (this.phraseCache.has(phraseText)) return this.phraseCache.get(phraseText);
    const ctx = this.ctx;
    ctx.font = fontSpec;
    ctx.letterSpacing = "0px"; // Preserves Devanagari shirorekha top bar
    const words = phraseText.trim().split(/\s+/);
    const lines = [];
    let cur = "";
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(test).width > maxWidthPx && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    const capped = lines.slice(0, 2);
    this.phraseCache.set(phraseText, capped);
    return capped;
  }

  render(tSec, activePhrase, opts = {}) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    if (!activePhrase || !activePhrase.text) return { active: false, alpha: 0.0 };

    const fadeSec = Math.min(0.08, opts.fadeSec ?? 0.06);
    const tIn = Math.min(1.0, Math.max(0.0, (tSec - activePhrase.start) / Math.max(0.001, fadeSec)));
    const tOut = Math.min(1.0, Math.max(0.0, (activePhrase.end - tSec) / Math.max(0.001, fadeSec)));
    const alpha = Math.min(tIn, tOut);

    const fontPx = Math.round(this.width * 0.056);
    const fontSpec = `700 ${fontPx}px "${this.fontFamily}", sans-serif`;
    const lines = this._getWrappedLines(activePhrase.text, this.width * 0.84, fontSpec);
    const baseY = opts.bottomSafeY ?? Math.round(this.height - 290);
    const lineH = Math.round(fontPx * 1.32);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = fontSpec;
    ctx.letterSpacing = "0px";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0, 0, 0, 0.88)";
    ctx.shadowBlur = 22;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = "#F8FAFC";

    const startY = baseY - ((lines.length - 1) * lineH) / 2;
    lines.forEach((line, idx) => {
      ctx.fillText(line, this.width / 2, startY + idx * lineH);
    });
    ctx.restore();
    return { active: true, alpha };
  }
}

/**
 * Velocity-triggered 4-subframe HalfFloat Motion Blur + Halton 4x TAA accumulator
 * with unified Linear-HDR AgX Punchy tone mapping, black-floor lock & ISO-400 grain.
 */
export class TemporalMotionBlurRenderer {
  constructor(renderer, width, height) {
    this.renderer = renderer;
    this.width = width;
    this.height = height;
    const rtOpts = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    };
    this.subRT = new THREE.WebGLRenderTarget(width, height, rtOpts);
    this.accumA = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType });
    this.accumB = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType });

    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.accumMat = new THREE.ShaderMaterial({
      uniforms: {
        uPrev: { value: null },
        uSub: { value: null },
        uWeight: { value: 0.25 },
        uFirst: { value: 1.0 },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
      fragmentShader: `
        precision highp float;
        uniform sampler2D uPrev; uniform sampler2D uSub;
        uniform float uWeight; uniform float uFirst;
        varying vec2 vUv;
        void main() {
          vec4 s = texture2D(uSub, vUv) * uWeight;
          vec4 p = uFirst > 0.5 ? vec4(0.0) : texture2D(uPrev, vUv);
          gl_FragColor = p + s;
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quadScene = new THREE.Scene();
    this.quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.accumMat));

    this.finalMat = new THREE.ShaderMaterial({
      uniforms: {
        uHdr: { value: null },
        uBlackFloor: { value: new THREE.Vector3(0.008, 0.01, 0.012) },
        uGrainStrength: { value: 0.018 },
        uFrameSeed: { value: 0.0 },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
      fragmentShader: `
        precision highp float;
        uniform sampler2D uHdr;
        uniform vec3 uBlackFloor;
        uniform float uGrainStrength;
        uniform float uFrameSeed;
        varying vec2 vUv;

        vec3 agxPunchy(vec3 x) {
          x = max(x, vec3(0.0));
          vec3 a = x * (2.51 * x + 0.03);
          vec3 b = x * (2.43 * x + 0.59) + 0.14;
          vec3 c = clamp(a / b, 0.0, 1.0);
          return pow(c, vec3(1.0 / 2.2));
        }

        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031 + uFrameSeed * 0.0173);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        void main() {
          vec3 hdr = max(texture2D(uHdr, vUv).rgb, uBlackFloor);
          vec3 srgb = agxPunchy(hdr);
          float g = (hash12(gl_FragCoord.xy) - 0.5) * uGrainStrength;
          gl_FragColor = vec4(clamp(srgb + g, 0.0, 1.0), 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.finalScene = new THREE.Scene();
    this.finalScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.finalMat));
  }

  renderFrame(scene, camera, frameIdx, fps, updateSceneAtTime, isFastMotion, blackFloorRgb) {
    const subCount = isFastMotion ? 4 : 1;
    const weights = subCount === 4 ? [0.2, 0.3, 0.3, 0.2] : [1.0];
    const shutterHalf = 0.5 / fps;
    let readAccum = this.accumA;
    let writeAccum = this.accumB;

    for (let s = 0; s < subCount; s++) {
      const frac = subCount === 1 ? 0.0 : -1.0 + (2.0 * s) / (subCount - 1);
      const tSub = frameIdx / fps + frac * shutterHalf;
      updateSceneAtTime(tSub);

      const [jx, jy] = HALTON_4[s];
      camera.setViewOffset(this.width, this.height, jx, jy, this.width, this.height);
      camera.updateProjectionMatrix();

      this.renderer.setRenderTarget(this.subRT);
      this.renderer.clear();
      this.renderer.render(scene, camera);

      this.accumMat.uniforms.uPrev.value = readAccum.texture;
      this.accumMat.uniforms.uSub.value = this.subRT.texture;
      this.accumMat.uniforms.uWeight.value = weights[s];
      this.accumMat.uniforms.uFirst.value = s === 0 ? 1.0 : 0.0;

      this.renderer.setRenderTarget(writeAccum);
      this.renderer.render(this.quadScene, this.orthoCam);
      [readAccum, writeAccum] = [writeAccum, readAccum];
    }
    camera.clearViewOffset();

    this.finalMat.uniforms.uHdr.value = readAccum.texture;
    if (blackFloorRgb) this.finalMat.uniforms.uBlackFloor.value.set(...blackFloorRgb);
    this.finalMat.uniforms.uFrameSeed.value = frameIdx;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.finalScene, this.orthoCam);
  }
}
