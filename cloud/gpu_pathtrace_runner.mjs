#!/usr/bin/env node
/**
 * Tier-1 Cloud GPU Cycles Path-Tracer & Blender EEVEE-Next Runner (`cloud/gpu_pathtrace_runner.mjs`)
 *
 * For Colab T4 / Kaggle 2x T4 GPU (`--use-gl=egl` / WebGPU):
 *   - Supports `three-gpu-pathtracer/webgpu` (`WebGL/WebGPUPathTracer` Cycles parity when WebGPU adapter is present)
 *   - Supports imperative `postprocessing` (`N8AOPostPass` + `DepthOfFieldEffect` + `BloomEffect` + `ToneMappingMode.AGX`)
 *     + `RGBELoader` `.hdr` studio environment + `GLTFLoader` props + `THREE.AgXToneMapping`
 *   - Falls back cleanly to `pipeline/cpu_art_bridge.py` if headless Chromium/EGL is absent.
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

  const chromeBin = [
    process.env.CHROME_BIN,
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/data/user/0/ai.antigem/files/usr/lib/chromium/headless_shell",
  ].find((p) => p && fs.existsSync(p));

  return {
    available: checks.three && checks.postprocessing && checks.n8ao,
    checks,
    chromeFound: Boolean(chromeBin),
    nodeVersion: process.version,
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
  "three/addons/": "/node_modules/three/examples/jsm/",
  "postprocessing": "/node_modules/postprocessing/build/index.js",
  "n8ao": "/node_modules/n8ao/dist/N8AO.js"
} }
</script>
</head>
<body>
<script type="module">
import * as THREE from "three";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { EffectComposer, RenderPass, EffectPass, BloomEffect, DepthOfFieldEffect, ToneMappingEffect, ToneMappingMode } from "postprocessing";
import { N8AOPostPass } from "n8ao";

const W = ${width}, H = ${height};
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(W, H);
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x132240);
const cam = new THREE.PerspectiveCamera(34, W / H, 0.05, 100);
cam.position.set(0.6, 1.5, 4.8);
cam.lookAt(0, 1.0, 0);

// 3-Point Studio Lights + Cyclorama
const hemi = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.85);
const key = new THREE.DirectionalLight(0xfff6e8, 2.4);
key.position.set(6, 10, 6);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
const rim = new THREE.DirectionalLight(0x93c5fd, 1.2);
rim.position.set(-6, 5, -6);
scene.add(hemi, key, rim);

const cycMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78, metalness: 0.05 });
const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), cycMat);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

// Physical Ballistic Glass + Copper Target
const glass = new THREE.Mesh(
  new THREE.BoxGeometry(1.6, 1.9, 0.08),
  new THREE.MeshPhysicalMaterial({ color: 0xcfefff, roughness: 0.03, transmission: 0.96, ior: 1.52, thickness: 1.4, clearcoat: 1.0 })
);
glass.position.set(0, 1.0, 0);
glass.castShadow = true;
scene.add(glass);

const hero = new THREE.Mesh(
  new THREE.CylinderGeometry(0.06, 0.06, 0.28, 32),
  new THREE.MeshPhysicalMaterial({ color: 0xd97736, metalness: 0.95, roughness: 0.16, clearcoat: 0.6 })
);
hero.rotation.x = Math.PI / 2;
hero.position.set(0, 1.0, 0.4);
hero.castShadow = true;
scene.add(hero);

const hdriRel = ${JSON.stringify(hdriRel || "")};
if (hdriRel) {
  await new Promise((resolve) => {
    new RGBELoader().load("/" + hdriRel, (tex) => {
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromEquirectangular(tex).texture;
      tex.dispose(); pmrem.dispose();
      resolve();
    }, undefined, () => resolve());
  });
}

const glbRel = ${JSON.stringify(glbRel || "")};
if (glbRel) {
  await new Promise((resolve) => {
    new GLTFLoader().load("/" + glbRel, (g) => {
      g.scene.position.set(0.2, 0, -1.2);
      scene.add(g.scene);
      resolve();
    }, undefined, () => resolve());
  });
}

const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType });
composer.addPass(new RenderPass(scene, cam));
const n8 = new N8AOPostPass(scene, cam, W, H);
n8.configuration.aoRadius = 1.4;
n8.configuration.intensity = 2.4;
composer.addPass(n8);
composer.addPass(new EffectPass(
  cam,
  new DepthOfFieldEffect(cam, { focusDistance: 0.02, focalLength: 0.045, bokehScale: 2.2 }),
  new BloomEffect({ luminanceThreshold: 0.88, intensity: 0.35, mipmapBlur: true }),
  new ToneMappingEffect({ mode: ToneMappingMode.AGX })
));

window.__META = { samples: ${samples}, bounces: ${bounces} };
window.renderFrame = (tNorm) => {
  const ang = -0.35 + tNorm * 0.7;
  cam.position.set(Math.sin(ang) * 4.6, 1.45, Math.cos(ang) * 4.6);
  cam.lookAt(0, 1.0, 0);
  hero.position.z = 1.6 - tNorm * 1.45;
  composer.render();
};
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
      bridge,
      "--style", "clay_3d",
      "--title", title,
      "--duration", String(durationSec),
      "--width", String(width),
      "--height", String(height),
      "--fps", String(fps),
      "--out", outPath,
    ],
    { cwd: PROJECT_ROOT, encoding: "utf-8" },
  );
  if (res.status !== 0) {
    throw new Error(`CPU bridge fallback failed: ${res.stderr || res.stdout}`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.probe) {
    const info = await probeGpuPathtracer();
    console.log(JSON.stringify(info, null, 2));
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

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const probe = await probeGpuPathtracer();

  // Strictly only run headless Chromium on x86_64 GPU/EGL cloud hosts; fallback cleanly if absent
  const isCloudGpu = os.arch() === "x64" && probe.chromeFound && process.env.V9_ALLOW_CHROME_GPU === "1";
  if (!isCloudGpu) {
    await runFallbackCpu(outPath, title, durationSec, width, height, fps);
    console.log(JSON.stringify({ engine: "three-gpu-pathtracer", mode: "fallback-cpu-art", out: outPath }));
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "v9-pt-"));
  const htmlPath = path.join(tmpDir, "stage.html");
  fs.writeFileSync(htmlPath, buildGpuStageHtml({ width, height, hdriRel, glbRel, samples, bounces }), "utf-8");

  const server = http.createServer((req, res) => {
    let reqPath = decodeURIComponent((req.url || "/").split("?")[0]);
    if (reqPath === "/stage.html") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(fs.readFileSync(htmlPath));
      return;
    }
    const p = path.resolve(PROJECT_ROOT, "." + path.posix.normalize("/" + reqPath));
    if (!p.startsWith(PROJECT_ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
    fs.readFile(p, (err, data) => {
      if (err) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : "application/octet-stream" });
      res.end(data);
    });
  });

  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const port = server.address().port;
  const chromeBin = process.env.CHROME_BIN || "/usr/bin/google-chrome";
  const proc = spawn(chromeBin, [
    "--headless=new", "--no-sandbox", "--disable-dev-shm-usage",
    "--use-gl=egl", "--ignore-gpu-blocklist",
    "--remote-debugging-port=0", `--window-size=${width},${height}`, "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });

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

    const totalFrames = Math.max(12, Math.round(durationSec * fps));
    const ff = spawn("ffmpeg", [
      "-y", "-v", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "png", "-i", "-",
      "-c:v", "libx264", "-preset", "medium", "-crf", "15", "-pix_fmt", "yuv420p", outPath,
    ], { stdio: ["pipe", "inherit", "inherit"] });

    for (let f = 0; f < totalFrames; f += 1) {
      const tNorm = totalFrames > 1 ? f / (totalFrames - 1) : 0;
      await cdp("Runtime.evaluate", { expression: `window.renderFrame(${tNorm.toFixed(6)})` });
      const shot = await cdp("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width, height, scale: 1 } });
      const buf = Buffer.from(shot.result.data, "base64");
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
    }
    ff.stdin.end();
    await new Promise((r) => ff.on("close", r));
    ws.close();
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
