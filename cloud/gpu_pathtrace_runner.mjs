#!/usr/bin/env node
/**
 * Tier-1 Cloud GPU Path-Tracer & Blender EEVEE-Next Runner (`cloud/gpu_pathtrace_runner.mjs`)
 *
 * For Colab T4 / Kaggle GPU (`--use-gl=egl` / WebGPU):
 *   - Uses real `three-gpu-pathtracer/webgpu` (`WebGPUPathTracer`) when a WebGPU adapter exists.
 *   - Otherwise uses Three.js r187 `HDRLoader` + `GLTFLoader` + `N8AOPostPass` + `Bloom` + `DoF` + `AgX`
 *     and truthfully reports `"mode": "webgl2-eevee-agx"`.
 *   - NEVER silently downgrades to `cpu_art_bridge.py`! Explicit `--allow-preview-fallback` is required.
 */

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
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
    process.env.CHROME_BIN,
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/data/user/0/ai.antigem/files/usr/bin/chromium-browser",
    "/data/user/0/ai.antigem/files/usr/lib/chromium/headless_shell",
  ].find((p) => p && fs.existsSync(p));
}

export async function probeGpuPathtracer() {
  const checks = {
    three: false,
    pathtracer: false,
    postprocessing: false,
    n8ao: false,
    pinata: false,
    rapier3d: false,
  };
  try { await import("three"); checks.three = true; } catch {}
  try { await import("three-gpu-pathtracer"); checks.pathtracer = true; } catch {}
  try { await import("postprocessing"); checks.postprocessing = true; } catch {}
  try { await import("n8ao"); checks.n8ao = true; } catch {}
  try { await import("@dgreenheck/three-pinata"); checks.pinata = true; } catch {}
  try { await import("@dimforge/rapier3d-compat"); checks.rapier3d = true; } catch {}

  const chromeBin = findChromeBin();
  return {
    available: checks.three && checks.postprocessing && checks.n8ao,
    checks,
    chromeFound: Boolean(chromeBin),
    chromePath: chromeBin || null,
    nodeVersion: process.version,
    pathtracerApi: "three-gpu-pathtracer/webgpu (WebGPUPathTracer)",
    mode: "tier1-agx-pathtrace-eevee",
  };
}

function buildGpuStageHtml({ width, height, hdriRel, glbRel, samples, bounces }) {
  return `<!doctype html>
<html>
<head><meta charset="utf-8"><style>html,body{margin:0;overflow:hidden;background:#090d16;}</style>
<script type="importmap">
{ "imports": {
  "three": "/node_modules/three/build/three.module.js",
  "three/webgpu": "/node_modules/three/build/three.webgpu.js",
  "three/tsl": "/node_modules/three/build/three.tsl.js",
  "three/addons/": "/node_modules/three/examples/jsm/",
  "three-mesh-bvh": "/node_modules/three-mesh-bvh/build/index.module.js",
  "three-mesh-bvh/webgpu": "/node_modules/three-mesh-bvh/src/webgpu/index.js",
  "three-gpu-pathtracer/webgpu": "/node_modules/three-gpu-pathtracer/src/webgpu/index.js",
  "postprocessing": "/node_modules/postprocessing/build/index.js",
  "n8ao": "/node_modules/n8ao/dist/N8AO.js"
} }
</script>
</head>
<body>
<script type="module">
import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import {
  EffectComposer,
  RenderPass,
  EffectPass,
  BloomEffect,
  ChromaticAberrationEffect,
  DepthOfFieldEffect,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from "postprocessing";
import { N8AOPostPass } from "n8ao";

const W = ${width}, H = ${height}, SAMPLES = ${samples}, BOUNCES = ${bounces};
const hdriRel = ${JSON.stringify(hdriRel || "")};
const glbRel = ${JSON.stringify(glbRel || "")};

async function initWebGpuPathTracer() {
  if (!navigator.gpu) return null;
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) return null;
  const THREE_WGPU = await import("three/webgpu");
  const { WebGPUPathTracer } = await import("three-gpu-pathtracer/webgpu");
  // trackTimestamp: true required for three-gpu-pathtracer@0.0.31 adaptiveFrameBudget
  const renderer = new THREE_WGPU.WebGPURenderer({ antialias: true, trackTimestamp: true });
  await renderer.init();
  renderer.setSize(W, H);
  document.body.appendChild(renderer.domElement);

  const scene = new THREE_WGPU.Scene();
  scene.background = new THREE_WGPU.Color(0x0b1220);
  const cam = new THREE_WGPU.PerspectiveCamera(34, W / H, 0.05, 100);
  cam.position.set(0.6, 1.5, 4.8);
  cam.lookAt(0, 1.0, 0);

  if (hdriRel) {
    await new Promise((res) => new HDRLoader().load("/" + hdriRel, (t) => { scene.environment = t; scene.background = t; res(); }, undefined, () => res()));
  }
  if (glbRel) {
    const gltfLoader = new GLTFLoader();
    gltfLoader.setMeshoptDecoder(MeshoptDecoder);
    await new Promise((res) => gltfLoader.load("/" + glbRel, (g) => { scene.add(g.scene); res(); }, undefined, () => res()));
  } else {
    const floor = new THREE_WGPU.Mesh(new THREE_WGPU.PlaneGeometry(24, 24), new THREE_WGPU.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78 }));
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const orb = new THREE_WGPU.Mesh(new THREE_WGPU.SphereGeometry(0.65, 48, 36), new THREE_WGPU.MeshPhysicalMaterial({ color: 0xe0f2fe, roughness: 0.04, transmission: 0.94, ior: 1.52 }));
    orb.position.set(0, 1.0, 0);
    scene.add(orb);
  }
  const pt = new WebGPUPathTracer(renderer);
  pt.bounces = BOUNCES;
  pt.stableNoise = true;
  await pt.setScene(scene, cam);
  window.__MODE = "webgpu-pathtracer";
  window.__FALLBACK_REASON = "";
  window.renderFrame = async (tNorm) => {
    const ang = -0.35 + tNorm * 0.7;
    cam.position.set(Math.sin(ang) * 4.6, 1.45, Math.cos(ang) * 4.6);
    cam.lookAt(0, 1.0, 0);
    pt.updateCamera();
    const spp = Math.max(4, Math.min(SAMPLES, 64));
    pt.maxSamples = spp;
    for (let s = 0; s < spp; s++) {
      await Promise.resolve(pt.renderSample());
    }
  };
  return true;
}

let okWgpu = false;
let fallbackReason = "";
try {
  okWgpu = Boolean(await initWebGpuPathTracer());
  if (!okWgpu) fallbackReason = "no-webgpu-adapter-available-using-webgl2-eevee-agx-8law";
} catch (e) {
  fallbackReason = "webgpu-init-error:" + String(e && e.message || e);
  console.warn("WebGPU PT unavailable:", e);
}

if (!okWgpu) {
  RectAreaLightUniformsLib.init();
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true });
  renderer.setSize(W, H);
  // Law 1: Base renderer MUST use NoToneMapping when EffectComposer owns AgX/ACES output (zero double tone-mapping!)
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.localClippingEnabled = true;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080c14);
  // 4-Axis Law 3: zero fog on macro/studio showcase; opt-in linear fog behind hero only on vistas!
  scene.fog = null;
  const cam = new THREE.PerspectiveCamera(34, W / H, 0.05, 100);
  cam.position.set(0.6, 1.5, 4.8);
  cam.lookAt(0, 1.0, 0);

  const hemi = new THREE.HemisphereLight(0xdcebff, 0x1e1b4b, 0.75);
  const key = new THREE.DirectionalLight(0xfff6e8, 2.6);
  key.position.set(6, 10, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.025;
  const softbox = new THREE.RectAreaLight(0xffe7c8, 2.2, 6.0, 3.5);
  softbox.position.set(-4.5, 4.2, 5.2);
  softbox.lookAt(0, 1.0, 0);
  const rim = new THREE.DirectionalLight(0x93c5fd, 1.35); rim.position.set(-6, 5, -6);
  scene.add(hemi, key, softbox, rim);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshPhysicalMaterial({ color: 0x1e293b, roughness: 0.74, metalness: 0.0, clearcoat: 0.12, clearcoatRoughness: 0.25 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  let envLoaded = false;
  if (hdriRel) {
    await new Promise((resolve) => {
      new HDRLoader().load("/" + hdriRel, (tex) => {
        const pmrem = new THREE.PMREMGenerator(renderer);
        scene.environment = pmrem.fromEquirectangular(tex).texture;
        envLoaded = true;
        tex.dispose(); pmrem.dispose(); resolve();
      }, undefined, () => resolve());
    });
  }
  // Law 2 & Law 8: Procedural studio PMREM fallback (zero black reflections!)
  if (!envLoaded) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const p1 = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff1dc).multiplyScalar(4.5) }));
    p1.position.set(7, 6, 6); p1.lookAt(0, 0, 0); envScene.add(p1);
    const p2 = new THREE.Mesh(new THREE.PlaneGeometry(8, 3.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x93c5fd).multiplyScalar(3.0) }));
    p2.position.set(-8, 4, -5); p2.lookAt(0, 0, 0); envScene.add(p2);
    scene.environment = pmrem.fromScene(envScene, 0.035).texture;
    pmrem.dispose();
  }

  let heroObj = null;
  if (glbRel) {
    const gltfLoader = new GLTFLoader();
    gltfLoader.setMeshoptDecoder(MeshoptDecoder);
    await new Promise((resolve) => {
      gltfLoader.load("/" + glbRel, (g) => {
        heroObj = g.scene;
        const box = new THREE.Box3().setFromObject(heroObj);
        const sz = new THREE.Vector3(), c = new THREE.Vector3();
        box.getSize(sz); box.getCenter(c);
        const s = 1.9 / Math.max(sz.x, sz.y, sz.z, 0.01);
        heroObj.scale.setScalar(s);
        heroObj.position.set(-c.x * s, -box.min.y * s, -c.z * s);
        heroObj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        scene.add(heroObj); resolve();
      }, undefined, () => resolve());
    });
  }
  if (!heroObj) {
    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.62, 0.16, 64),
      new THREE.MeshPhysicalMaterial({ color: 0xcfefff, roughness: 0.03, metalness: 0.0, transmission: 0.94, ior: 1.52, thickness: 1.1, attenuationColor: 0x89d6f5, attenuationDistance: 2.2, clearcoat: 1.0 })
    );
    lens.rotation.x = Math.PI / 2; lens.position.set(0, 1.05, 0); lens.castShadow = true;
    scene.add(lens);
  }

  // Strict 2-pass Law 7 composer: Linear HDR -> AgX -> Display Grain/Vignette/SMAA Ultra
  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType });
  composer.addPass(new RenderPass(scene, cam));
  const n8 = new N8AOPostPass(scene, cam, W, H);
  n8.configuration.gammaCorrection = false;
  n8.configuration.aoRadius = 1.4; n8.configuration.intensity = 2.35;
  composer.addPass(n8);
  composer.addPass(new EffectPass(
    cam,
    new DepthOfFieldEffect(cam, { focusDistance: 0.02, focalLength: 0.045, bokehScale: 2.0 }),
    new BloomEffect({ luminanceThreshold: 1.15, luminanceSmoothing: 0.16, intensity: 0.26, mipmapBlur: true, radius: 0.48 }),
    new ChromaticAberrationEffect({ offset: new THREE.Vector2(0.0006, 0.00036), radialModulation: true, modulationOffset: 0.25 }),
    new ToneMappingEffect({ mode: ToneMappingMode.AGX })
  ));
  composer.addPass(new EffectPass(
    cam,
    new VignetteEffect({ eskil: false, offset: 0.28, darkness: 0.18 }),
    new SMAAEffect({ preset: SMAAPreset.ULTRA })
  ));
  window.__MODE = "webgl2-eevee-agx-punchy-8law";
  window.__FALLBACK_REASON = fallbackReason;
  window.renderFrame = (tNorm) => {
    const ang = -0.35 + tNorm * 0.7;
    cam.position.set(Math.sin(ang) * 4.6, 1.45, Math.cos(ang) * 4.6);
    cam.lookAt(0, 1.0, 0);
    composer.render();
  };
}
window.__META = { samples: SAMPLES, bounces: BOUNCES, mode: window.__MODE, fallbackReason: window.__FALLBACK_REASON || "" };
window.__READY = true;
</script>
</body>
</html>`;
}

async function runFallbackCpu(outPath, title, durationSec, width, height, fps) {
  const bridge = path.join(PROJECT_ROOT, "pipeline", "cpu_art_bridge.py");
  const res = spawnSync(
    "python3",
    [
      bridge, "--style", "clay_3d", "--title", title,
      "--duration", String(durationSec), "--width", String(width),
      "--height", String(height), "--fps", String(fps), "--out", outPath,
    ],
    { cwd: PROJECT_ROOT, encoding: "utf-8" },
  );
  if (res.status !== 0) throw new Error(`CPU preview fallback failed: ${res.stderr || res.stdout}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.probe) {
    console.log(JSON.stringify(await probeGpuPathtracer(), null, 2));
    process.exit(0);
  }

  const outPath = path.resolve(String(args.out || "pathtrace_shot.mp4"));
  const title = String(args.title || "Hero 3D Shot");
  const durationSec = Number(args.duration || 3.5);
  const width = Number(args.width || 1080);
  const height = Number(args.height || 1920);
  const fps = Number(args.fps || 30);
  const samples = Number(args.samples || 32);
  const bounces = Number(args.bounces || 5);
  const hdriRel = String(args.hdri || "assets/textures/hdri/studio_small_09_1k.hdr");
  const glbRel = String(args.glb || "");
  const allowFallback = Boolean(args["allow-preview-fallback"]);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const probe = await probeGpuPathtracer();
  const isCloudGpu = os.arch() === "x64" && probe.chromeFound && process.env.V9_ALLOW_CHROME_GPU === "1";

  if (!isCloudGpu) {
    if (!allowFallback) {
      throw new Error(
        `GPU Path-Tracer unavailable on host (arch=${os.arch()}, chromeFound=${probe.chromeFound}, V9_ALLOW_CHROME_GPU=${process.env.V9_ALLOW_CHROME_GPU || "0"}). ` +
        `Run on Colab T4 / x64 EGL host, or pass --allow-preview-fallback explicitly for a CPU preview plate.`
      );
    }
    await runFallbackCpu(outPath, title, durationSec, width, height, fps);
    console.log(JSON.stringify({ engine: "three-gpu-pathtracer", mode: "explicit-cpu-preview-fallback", out: outPath }));
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "v9-pt-"));
  const htmlPath = path.join(tmpDir, "stage.html");
  fs.writeFileSync(htmlPath, buildGpuStageHtml({ width, height, hdriRel, glbRel, samples, bounces }), "utf-8");

  const server = http.createServer((req, res) => {
    const reqPath = decodeURIComponent((req.url || "/").split("?")[0]);
    if (reqPath === "/stage.html") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(fs.readFileSync(htmlPath));
      return;
    }
    const p = path.resolve(PROJECT_ROOT, "." + path.posix.normalize("/" + reqPath));
    if (!p.startsWith(PROJECT_ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
    fs.readFile(p, (err, data) => {
      if (err) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { "content-type": p.endsWith(".js") || p.endsWith(".mjs") ? "text/javascript" : "application/octet-stream" });
      res.end(data);
    });
  });

  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const port = server.address().port;
  const chromeBin = probe.chromePath;
  const vrooomIcdRaw = args["vrooom-icd"] || process.env.VROOOM_ICD || "";
  const vrooomIcd = vrooomIcdRaw && fs.existsSync(path.resolve(String(vrooomIcdRaw))) ? path.resolve(String(vrooomIcdRaw)) : null;
  const nvidiaEglIcd = "/usr/share/glvnd/egl_vendor.d/10_nvidia.json";
  const hasNvidiaEgl = fs.existsSync(nvidiaEglIcd);
  const chromeEnv = vrooomIcd
    ? {
        ...process.env,
        VK_DRIVER_FILES: vrooomIcd,
        VK_ICD_FILENAMES: vrooomIcd,
        VK_LOADER_DEBUG: process.env.VK_LOADER_DEBUG || "driver,warn,error",
        VROOOM_WAVE_WIDTH: process.env.VROOOM_WAVE_WIDTH || "64",
        VROOOM_THREADS: process.env.VROOOM_THREADS || "2",
        VROOOM_STATS: "1",
      }
    : hasNvidiaEgl
      ? { ...process.env, __EGL_VENDOR_LIBRARY_FILENAMES: nvidiaEglIcd }
      : process.env;
  const chromeFlags = vrooomIcd
    ? [
        "--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu-sandbox",
        "--ignore-gpu-blocklist", "--disable-gpu-driver-bug-workarounds",
        "--disable-vulkan-fallback-to-gl-for-testing",
        "--use-gl=angle", "--use-angle=vulkan", "--use-vulkan=native",
        "--enable-unsafe-webgpu", "--enable-features=Vulkan,DefaultANGLEVulkan",
        "--ozone-platform=x11", "--remote-debugging-port=0",
        `--window-size=${width},${height}`, "about:blank",
      ]
    : hasNvidiaEgl
      ? [
          "--headless=new", "--no-sandbox", "--disable-dev-shm-usage",
          "--use-gl=angle", "--use-angle=gl-egl", "--enable-webgl",
          "--enable-unsafe-webgpu", "--ignore-gpu-blocklist",
          "--remote-debugging-port=0", `--window-size=${width},${height}`, "about:blank",
        ]
      : [
          "--headless=new", "--no-sandbox", "--disable-dev-shm-usage",
          "--use-gl=egl", "--enable-unsafe-webgpu", "--ignore-gpu-blocklist",
          "--remote-debugging-port=0", `--window-size=${width},${height}`, "about:blank",
        ];
  const proc = spawn(chromeBin, chromeFlags, { env: chromeEnv, stdio: ["ignore", "pipe", "pipe"] });

  try {
    const wsUrl = await new Promise((res, rej) => {
      let s = "";
      const t = setTimeout(() => rej(new Error("Chrome GPU timeout")), 15000);
      proc.stderr.on("data", (d) => {
        s += d.toString();
        const m = s.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) { clearTimeout(t); res(m[1]); }
      });
    });
    const pages = await (await fetch(wsUrl.replace("ws://", "http://").replace(/\/devtools\/browser.*/, "/json/list"))).json();
    const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
    await new Promise((ok) => { ws.onopen = ok; });
    let nid = 1;
    const pend = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
    const cdp = (method, params = {}) => new Promise((r) => { const id = nid++; pend.set(id, r); ws.send(JSON.stringify({ id, method, params })); });

    await cdp("Page.enable");
    await cdp("Runtime.enable");
    await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await cdp("Page.navigate", { url: `http://127.0.0.1:${port}/stage.html` });
    await cdp("Runtime.evaluate", {
      expression: "new Promise(r => { const f = () => window.__READY ? r(true) : setTimeout(f, 50); f(); })",
      awaitPromise: true,
    });
    const metaEval = await cdp("Runtime.evaluate", { expression: "window.__META", returnByValue: true });
    const metaObj = metaEval?.result?.result?.value || {};
    const modeUsed = metaObj.mode || "webgl2-eevee-agx";
    const fallbackUsedReason = metaObj.fallbackReason || "";

    const totalFrames = Math.max(12, Math.round(durationSec * fps));
    const ff = spawn("ffmpeg", [
      "-y", "-v", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "png", "-i", "-",
      "-c:v", "libx264", "-preset", "medium", "-crf", "15", "-pix_fmt", "yuv420p",
      "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
      "-x264-params", "colorprim=bt709:transfer=bt709:colormatrix=bt709:fullrange=off",
      "-movflags", "+faststart", outPath,
    ], { stdio: ["pipe", "inherit", "inherit"] });

    for (let f = 0; f < totalFrames; f += 1) {
      const tNorm = totalFrames > 1 ? f / (totalFrames - 1) : 0;
      await cdp("Runtime.evaluate", { expression: `Promise.resolve(window.renderFrame(${tNorm.toFixed(6)})).then(() => true)`, awaitPromise: true });
      const shot = await cdp("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width, height, scale: 1 } });
      const buf = Buffer.from(shot.result.data, "base64");
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
    }
    ff.stdin.end();
    await new Promise((r) => ff.on("close", r));
    ws.close();
    console.log(JSON.stringify({ engine: "three-gpu-pathtracer", mode: modeUsed, fallbackReason: fallbackUsedReason, usedNvidiaEgl: hasNvidiaEgl, usedVrooomIcd: Boolean(vrooomIcd), out: outPath }));
  } finally {
    proc.kill();
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
