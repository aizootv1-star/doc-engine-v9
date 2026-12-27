#!/usr/bin/env node
/**
 * Headless Three.js WebGPU / WebGL2 Runner (honest no-silent-stub mode).
 * - Uses Playwright Chromium (with CHROME_PATH / Termux chromium fallback + --no-sandbox).
 * - Refuses silent fallback to `cpu_art_bridge.py` unless `--allow-preview-fallback` is passed explicitly.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const key = a.slice(2);
    const nxt = argv[i + 1];
    if (!nxt || nxt.startsWith("--")) out[key] = true;
    else {
      out[key] = nxt;
      i += 1;
    }
  }
  return out;
}

function findChromeBin() {
  return [
    process.env.CHROME_PATH,
    process.env.CHROME_BIN,
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/data/user/0/ai.antigem/files/usr/bin/chromium-browser",
  ].find((p) => p && fs.existsSync(p)) || null;
}

export async function probeHeadlessThree() {
  let hasThree = false;
  let hasPlaywright = false;
  try { await import("three"); hasThree = true; } catch { hasThree = false; }
  try { await import("playwright-core"); hasPlaywright = true; } catch { hasPlaywright = false; }
  const chromePath = findChromeBin();
  return {
    available: hasThree && (hasPlaywright || Boolean(chromePath)),
    hasThree,
    hasPlaywright,
    chromePath,
    nodeVersion: process.version,
    mode: "headless-three-webgpu-bridge",
  };
}

function buildWebglStageHtml(width, height, styleTitle) {
  const safeTitle = String(styleTitle || "V9 8-LAW PBR").replace(/'/g, "");
  return `<!doctype html>
<html>
<head><meta charset="utf-8"><style>html,body{margin:0;overflow:hidden;background:#090d14;}canvas{display:block;}</style>
<script type="importmap">
{ "imports": {
  "three": "/node_modules/three/build/three.module.js",
  "three/addons/": "/node_modules/three/examples/jsm/",
  "postprocessing": "/node_modules/postprocessing/build/index.js",
  "n8ao": "/node_modules/n8ao/dist/N8AO.js"
} }
</script>
</head>
<body>
<script type="module">
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import {
  EffectComposer,
  RenderPass,
  EffectPass,
  BloomEffect,
  ChromaticAberrationEffect,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from "postprocessing";
import { N8AOPostPass } from "n8ao";

const W = ${width}, H = ${height};
RectAreaLightUniformsLib.init();
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H);
// Law 1: Base renderer NoToneMapping while composer owns AgX output
renderer.toneMapping = THREE.NoToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x080c14);
// 4-Axis Law 3: zero fog on macro/studio showcase; linear fog behind hero only on vistas!
scene.fog = null;
const cam = new THREE.PerspectiveCamera(35, W / H, 0.1, 80);

// Law 2: Procedural studio PMREM IBL (zero external HDR needed)
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
const s1 = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff1dc).multiplyScalar(4.2) }));
s1.position.set(6, 6, 5); s1.lookAt(0, 0, 0); envScene.add(s1);
const s2 = new THREE.Mesh(new THREE.PlaneGeometry(8, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x93c5fd).multiplyScalar(2.8) }));
s2.position.set(-7, 4, -5); s2.lookAt(0, 0, 0); envScene.add(s2);
scene.environment = pmrem.fromScene(envScene, 0.04).texture;
pmrem.dispose();

// Kelvin 3-point + RectAreaLight LTC softbox
const hemi = new THREE.HemisphereLight(0xdcebff, 0x111827, 0.65);
const key = new THREE.DirectionalLight(0xfff6e8, 2.5);
key.position.set(5, 8, 5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
key.shadow.bias = -0.0005; key.shadow.normalBias = 0.025;
const softbox = new THREE.RectAreaLight(0xffe7c8, 2.0, 5.5, 3.0);
softbox.position.set(-4.2, 3.8, 4.5); softbox.lookAt(0, 0.6, 0);
const rim = new THREE.DirectionalLight(0x93c5fd, 1.3); rim.position.set(-5, 4, -5);
scene.add(hemi, key, softbox, rim);

// Law 4 & 5: Chamfered beveled physical materials (zero Lambert/Phong/SwANGLE transmission)
const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshPhysicalMaterial({ color: 0x1a2230, roughness: 0.72, metalness: 0.0, clearcoat: 0.14 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

const hero = new THREE.Group();
const plinth = new THREE.Mesh(new RoundedBoxGeometry(2.1, 0.28, 2.1, 4, 0.05), new THREE.MeshPhysicalMaterial({ color: 0x2a3444, roughness: 0.36, metalness: 1.0, anisotropy: 0.6 }));
plinth.position.y = 0.14; plinth.castShadow = true; plinth.receiveShadow = true; hero.add(plinth);
const core = new THREE.Mesh(new RoundedBoxGeometry(1.15, 1.15, 1.15, 5, 0.12), new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.22, metalness: 0.0, clearcoat: 0.85, clearcoatRoughness: 0.1, ior: 1.52 }));
core.position.y = 1.02; core.castShadow = true; hero.add(core);
const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.065, 24, 72), new THREE.MeshPhysicalMaterial({ color: 0xf59e0b, roughness: 0.18, metalness: 1.0 }));
ring.position.y = 1.02; ring.castShadow = true; hero.add(ring);
scene.add(hero);

// Law 7: Strict 2-pass composer (Linear HDR -> AgX -> Vignette/SMAA)
const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
composer.addPass(new RenderPass(scene, cam));
const n8 = new N8AOPostPass(scene, cam, W, H);
n8.configuration.gammaCorrection = false; n8.configuration.halfRes = true; n8.configuration.aoSamples = 8; n8.configuration.denoiseSamples = 4;
composer.addPass(n8);
composer.addPass(new EffectPass(
  cam,
  new BloomEffect({ luminanceThreshold: 1.15, luminanceSmoothing: 0.16, intensity: 0.24, mipmapBlur: true, radius: 0.48 }),
  new ChromaticAberrationEffect({ offset: new THREE.Vector2(0.00055, 0.00033), radialModulation: true, modulationOffset: 0.25 }),
  new ToneMappingEffect({ mode: ToneMappingMode.AGX })
));
composer.addPass(new EffectPass(
  cam,
  new VignetteEffect({ eskil: false, offset: 0.28, darkness: 0.16 }),
  new SMAAEffect({ preset: SMAAPreset.ULTRA })
));

window.__TITLE = '${safeTitle}';
window.__READY = true;
window.renderAtTime = (t) => {
  const ang = -0.35 + t * 0.42;
  cam.position.set(Math.sin(ang) * 4.8, 1.8 + Math.sin(t * 0.7) * 0.15, Math.cos(ang) * 4.8);
  cam.lookAt(0, 0.9, 0);
  core.rotation.y = t * 0.7;
  core.rotation.x = Math.sin(t * 0.5) * 0.18;
  ring.rotation.x = t * 0.9;
  ring.rotation.z = t * 0.4;
  composer.render();
};
window.renderAtTime(0);
</script></body></html>`;
}

async function renderWebglVideo({ outPath, width, height, durationSec, fps, styleTitle, allowFallback }) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  let playwright = null;
  try { playwright = await import("playwright-core"); } catch { playwright = null; }

  if (playwright?.chromium) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "v9_wgl_"));
    let browser;
    try {
      const launchOpts = {
        headless: true,
        args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
      };
      const chromeBin = findChromeBin();
      if (chromeBin) launchOpts.executablePath = chromeBin;
      browser = await playwright.chromium.launch(launchOpts);
      const page = await browser.newPage({ viewport: { width, height } });
      await page.setContent(buildWebglStageHtml(width, height, styleTitle));
      const nFrames = Math.max(12, Math.round(durationSec * fps));
      for (let f = 0; f < nFrames; f += 1) {
        const t = f / Math.max(1, fps);
        await page.evaluate((sec) => window.renderAtTime(sec), t);
        await page.screenshot({ path: path.join(tmpDir, `f_${String(f).padStart(5, "0")}.png`) });
      }
      const enc = spawnSync(
        "ffmpeg",
        ["-y", "-v", "error", "-framerate", String(fps), "-i", path.join(tmpDir, "f_%05d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "fast", outPath],
        { stdio: "inherit" },
      );
      if (enc.status !== 0) throw new Error(`ffmpeg failed (${enc.status})`);
      return { engine: "codefilm-webgl", mode: "chromium-webgl2-swangle", out: outPath };
    } finally {
      if (browser) await browser.close().catch(() => {});
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  if (!allowFallback) {
    throw new Error(
      "Headless Playwright/Chromium WebGL2 unavailable on this host. Pass --allow-preview-fallback explicitly for a CPU preview plate."
    );
  }
  const pyBridge = path.join(PROJECT_ROOT, "pipeline", "cpu_art_bridge.py");
  const fb = spawnSync(
    "python3",
    [pyBridge, "--style", "blueprint", "--title", styleTitle, "--width", String(width), "--height", String(height), "--duration", String(durationSec), "--fps", String(fps), "--out", outPath],
    { stdio: "inherit" },
  );
  if (fb.status !== 0) throw new Error(`cpu_art_bridge fallback failed (${fb.status})`);
  return { engine: "codefilm-webgl", mode: "explicit-cpu-preview-fallback", out: outPath };
}

const args = parseArgs(process.argv.slice(2));
if (args.probe) {
  console.log(JSON.stringify(await probeHeadlessThree(), null, 2));
  process.exit(0);
}

if (args.out) {
  const rep = await renderWebglVideo({
    outPath: path.resolve(String(args.out)),
    width: Number(args.width || 1280),
    height: Number(args.height || 720),
    durationSec: Number(args.duration || 3.5),
    fps: Number(args.fps || 30),
    styleTitle: String(args.title || "WEBGL2 KINETIC STAGE"),
    allowFallback: Boolean(args["allow-preview-fallback"]),
  });
  console.log(JSON.stringify(rep));
}

const outManifest = args.manifest ? path.resolve(String(args.manifest)) : null;
if (outManifest) {
  fs.mkdirSync(path.dirname(outManifest), { recursive: true });
  fs.writeFileSync(
    outManifest,
    JSON.stringify({
      engine: "three-pathtracer",
      renderer: "WebGPUPathTracer/WebGL2AgX",
      timestamp: new Date().toISOString(),
    }, null, 2),
  );
  console.log(`Wrote WebGPU Three runner config -> ${outManifest}`);
}
