/**
 * Golden Core v10 Universal Three.js r187 WebGL2 Cinema Engine (`src/runtime/stage_engine.js`).
 * - Runtime Kill-Switches: CT Blob Guard, CapsuleGeometry Ban, Box-HUD Guard, Flat-Depth Guard
 * - 4-Subframe Velocity-Triggered 180-deg Shutter Motion Blur + Halton 4x TAA Jitter
 * - Plate-Sampled PMREM/IBL + Matched Black-Floor + Unified Linear-HDR AgX + ISO-400 Grain
 * - Immutable Top-Layer Zero-Reflow Chromium HarfBuzz Devanagari Caption Compositor
 */
import * as THREE from "three";
import { FilmGradeStack, resolveHalationConfig } from "./film_grade_stack.js";
import { DofOpticsPass, applyFocusBreathingFov, createSafeDepthTexture } from "./dof_optics_pass.js";
import { buildDarkStudioPmrem, attachCinemaKeyAndRimRig, createContactShadowDisc, createTyndallBeamCard } from "./cinema_lighting_rig.js";
import { applyScaleGatedFog, applyMicroSurfaceBreakup, scatterGroundedBatchedProps, createSunSyncedSky } from "./world_realism_kit.js";
import { FOCAL_LADDER, verticalFovFromMm, criticallyDampedSpring, bakeRapierSimulation, bakeVerletChain, beatImpulseEnvelope } from "./physics_camera_kit.js";

export {
  FilmGradeStack,
  resolveHalationConfig,
  DofOpticsPass,
  applyFocusBreathingFov,
  createSafeDepthTexture,
  buildDarkStudioPmrem,
  attachCinemaKeyAndRimRig,
  createContactShadowDisc,
  createTyndallBeamCard,
  applyScaleGatedFog,
  applyMicroSurfaceBreakup,
  scatterGroundedBatchedProps,
  createSunSyncedSky,
  FOCAL_LADDER,
  verticalFovFromMm,
  criticallyDampedSpring,
  bakeRapierSimulation,
  bakeVerletChain,
  beatImpulseEnvelope,
};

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
  const vw = (typeof window !== "undefined" && window.innerWidth) || 1080;
  const vh = (typeof window !== "undefined" && window.innerHeight) || 1920;
  const exemptTags = new Set(["CANVAS", "VIDEO", "IMG", "SVG", "PATH", "CIRCLE", "RECT", "LINE", "POLYLINE", "POLYGON", "G", "DEFS"]);
  const parseAlpha = (cssColor) => {
    const s = String(cssColor || "").trim().toLowerCase();
    if (!s || s === "transparent") return 0;
    const rgba = s.match(/rgba?\(([^)]+)\)/);
    if (!rgba) return 1;
    const parts = rgba[1].split(/[\s,/]+/).filter(Boolean);
    return parts.length >= 4 ? parseFloat(parts[3]) : 1;
  };
  for (const el of rootEl.querySelectorAll("*")) {
    if (exemptTags.has(el.tagName) || el.id === "root" || el.dataset?.allowBox === "true") continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 4 || r.height <= 4) continue; // Ignore thin hairlines/rules/empty nodes
    if (r.width >= vw * 0.95 && r.height >= vh * 0.95) continue; // Ignore full-bleed backdrop wrappers
    const cs = getComputedStyle(el);
    const bgAlpha = parseAlpha(cs.backgroundColor);
    const has4SideBorder =
      parseFloat(cs.borderTopWidth || "0") >= 1 &&
      parseFloat(cs.borderRightWidth || "0") >= 1 &&
      parseFloat(cs.borderBottomWidth || "0") >= 1 &&
      parseFloat(cs.borderLeftWidth || "0") >= 1 &&
      parseAlpha(cs.borderTopColor) >= 0.12;
    if (bgAlpha >= 0.08 || has4SideBorder) {
      const insideBezel = allowedDiegeticRects.some(
        (b) =>
          r.left >= b.left + 48 &&
          r.right <= b.right - 48 &&
          r.top >= b.top + 48 &&
          r.bottom <= b.bottom - 48,
      );
      if (!insideBezel) {
        throw new Error(
          `FATAL_BOX_HUD_VIOLATION: Boxed/bordered <${el.tagName}> (bgAlpha=${bgAlpha.toFixed(2)}, border=${has4SideBorder}) outside real monitor bezel (>=48px padding).`,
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
    if (typeof document.createElement === "function" && /devanagari/i.test(this.fontFamily)) {
      const probe = document.createElement("canvas");
      probe.width = 320;
      probe.height = 96;
      const pctx = probe.getContext("2d");
      if (pctx && typeof pctx.getImageData === "function") {
        const renderSample = (txt) => {
          pctx.clearRect(0, 0, probe.width, probe.height);
          pctx.font = `700 52px "${this.fontFamily}"`;
          pctx.letterSpacing = "0px";
          pctx.fillStyle = "#FFFFFF";
          pctx.textBaseline = "middle";
          pctx.fillText(txt, 12, 48);
          return pctx.getImageData(0, 0, probe.width, probe.height).data;
        };
        const dev = renderSample("धड़कन");
        const tofu = renderSample("\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD");
        let inkAlpha = 0;
        let l1Diff = 0;
        for (let i = 3; i < dev.length; i += 4) {
          inkAlpha += dev[i];
          l1Diff += Math.abs(dev[i] - tofu[i]);
        }
        if (inkAlpha < 5000 || l1Diff < 1200) {
          throw new Error(
            `FATAL_FONT_TOFU: Font '${this.fontFamily}' failed Devanagari glyph check (ink=${inkAlpha}, tofuDiff=${l1Diff}).`,
          );
        }
      }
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
    this.renderer.toneMapping = THREE.NoToneMapping; // Single-pass AgX Punchy owned by finalMat (no double-tonemap)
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

        /** AgX Punchy look (Benjamin Wrensch Minimal AgX, MIT; verbatim cgAgxPunchy from cleanGlslLib.ts).
         *  Output is already display-referred ~2.2-gamma sRGB — NEVER apply pow(c, 1/2.2) afterward! */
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

        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031 + uFrameSeed * 0.0173);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        void main() {
          vec3 hdr = max(texture2D(uHdr, vUv).rgb, uBlackFloor);
          vec3 srgb = cgAgxPunchy(hdr);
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

/**
 * Opt-in v10.3 5-pass Cinema Pipeline (`enableV103` defaults strictly to `false` for zero legacy regression).
 * Wires `samples: 0` + `NearestFilter` DepthTexture -> 16-tap Vogel Bokeh DoF -> Dual-Kawase bloom / gated halation
 * -> `cgAgxPunchy` / `cgKhronosNeutral` DRT + 3D LUT + CA + cos^4 vignette + dye-cloud grain + IGN/TPDF.
 */
export function buildStageAuditSnapshot(info = {}) {
  return {
    ok: info.boxedHudViolations === 0 && info.capsuleViolations === 0 && info.ctBlobViolations === 0 && info.subRtSamples === 0,
    v103Active: Boolean(info.v103Active),
    drtMode: info.drtMode || "agx_punchy",
    rendererToneMapping: info.rendererToneMapping || "NoToneMapping",
    subRtSamples: Number(info.subRtSamples ?? 0),
    depthTextureNearest: info.depthTextureNearest !== false,
    halationEnabled: Boolean(info.halationEnabled),
    lutLoaded: info.lutLoaded || "none",
    dofEnabled: Boolean(info.dofEnabled),
    drawCalls: Number(info.drawCalls ?? 0),
    batchedMeshCount: Number(info.batchedMeshCount ?? 0),
    boxedHudViolations: Number(info.boxedHudViolations ?? 0),
    capsuleViolations: Number(info.capsuleViolations ?? 0),
    ctBlobViolations: Number(info.ctBlobViolations ?? 0),
    devanagariInkPx: Number(info.devanagariInkPx ?? 0),
  };
}

export function createCinemaPipeline(renderer, scene, camera, width, height, opts = {}) {
  const spec = opts.cinemaSpec || {};
  const enableV103 = Boolean(opts.enableV103 || opts.cinemaProfile || opts.cinemaSpec);
  if (!enableV103) {
    return {
      v103Active: false,
      legacyRenderer: new TemporalMotionBlurRenderer(renderer, width, height),
      audit: () => buildStageAuditSnapshot({ v103Active: false }),
      dispose: () => {},
    };
  }

  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const depthTex = createSafeDepthTexture(width, height);
  const subRT = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    samples: 0, // Mandatory with DepthTexture on WebGL2 ANGLE/EGL
    depthBuffer: true,
    depthTexture: depthTex,
  });

  const focalMm = Number(spec.focalMm ?? 50);
  const fStop = Number(spec.fStop ?? 2.8);
  const dofPass = new DofOpticsPass(renderer, width, height, {
    enabled: fStop < 5.6,
    focalMm,
    fStop,
    focusDistM: Number(spec.focusDistM ?? 2.4),
    near: camera.near,
    far: camera.far,
  });
  const filmStack = new FilmGradeStack(renderer, width, height, spec);
  const baseFov = camera.fov || verticalFovFromMm(focalMm);

  return {
    v103Active: true,
    subRT,
    depthTex,
    dofPass,
    filmStack,
    renderFrame(frameIdx, focusDistM = Number(spec.focusDistM ?? 2.4), blackFloorRgb = null) {
      if (camera.isPerspectiveCamera) {
        camera.fov = applyFocusBreathingFov(baseFov, focusDistM);
        camera.updateProjectionMatrix();
      }
      renderer.setRenderTarget(subRT);
      renderer.clear();
      renderer.render(scene, camera);
      const afterDof = dofPass.render(subRT.texture, depthTex, camera, focusDistM);
      filmStack.render(afterDof, frameIdx, blackFloorRgb);
    },
    audit(extra = {}) {
      let batchedCount = 0;
      if (scene && typeof scene.traverse === "function") {
        scene.traverse((obj) => {
          if (obj && obj.isBatchedMesh) batchedCount += 1;
        });
      }
      return buildStageAuditSnapshot({
        v103Active: true,
        drtMode: filmStack.drtMode,
        rendererToneMapping: renderer.toneMapping === THREE.NoToneMapping ? "NoToneMapping" : String(renderer.toneMapping),
        subRtSamples: subRT.samples || 0,
        depthTextureNearest: depthTex.minFilter === THREE.NearestFilter && depthTex.magFilter === THREE.NearestFilter,
        halationEnabled: filmStack.halationCfg.enabled,
        lutLoaded: filmStack.lutLoaded,
        dofEnabled: dofPass.enabled,
        drawCalls: renderer.info?.render?.calls ?? 0,
        batchedMeshCount: batchedCount,
        ...extra,
      });
    },
    dispose() {
      subRT.dispose();
      depthTex.dispose();
      dofPass.dispose();
      filmStack.dispose();
    },
  };
}
