#!/usr/bin/env node
/**
 * Isolated A/B Benchmark Runner: Chrome `swangle` (SwiftShader) vs `google/vrooom` (Vulkan 1.4 CPU ICD)
 * vs Mesa `lavapipe` (Vulkan CPU ICD).
 *
 * Tests:
 *   1. Real Three.js r187 WebGL2 stress render (1080x1920, 2048px PCF shadow map, physical amber-glass
 *      transmission + 216 instanced hex prisms + 600 particles, deterministic 60-frame camera orbit).
 *   2. Real WebGPU WGSL compute + render pipeline (1080x1920 animated Voronoi amber honeycomb caustics,
 *      30 frames, readback PNG) when `navigator.gpu` returns an adapter.
 *
 * Zero extra npm dependencies: uses Node built-in HTTP server + Chrome CDP `--remote-debugging-pipe`.
 * Logs exact GL_RENDERER / WebGPU adapter info and stderr/VK_LOADER_DEBUG so silent fallbacks cannot hide.
 */

import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const idx = args.indexOf(`--${name}`);
  if (idx < 0) return fallback;
  const val = args[idx + 1];
  return val && !val.startsWith("--") ? val : true;
};

const BACKEND = String(opt("backend", "swangle"));
const OUT_DIR = path.resolve(String(opt("out", `tmp/vrooom_ab/${BACKEND}`)));
const ICD_PATH = opt("icd", null) ? path.resolve(String(opt("icd"))) : null;
const WIDTH = Number(opt("width", 1080));
const HEIGHT = Number(opt("height", 1920));
const FRAMES = Number(opt("frames", 60));
const WEBGPU_FRAMES = Number(opt("webgpu-frames", 30));
const RUN_WEBGPU = String(opt("webgpu", "1")) !== "0";
const HEADLESS = Boolean(opt("headless", false));
const WAVE_WIDTH = opt("wave-width", null);
const THREADS = opt("threads", null);
const THREE_ROOT = path.resolve(String(opt("three-root", "node_modules/three")));

if (!["swangle", "vrooom", "lavapipe"].includes(BACKEND)) {
  console.error(`Invalid --backend '${BACKEND}' (expected swangle|vrooom|lavapipe)`);
  process.exit(2);
}
if ((BACKEND === "vrooom" || BACKEND === "lavapipe") && (!ICD_PATH || !fs.existsSync(ICD_PATH))) {
  console.error(`Backend '${BACKEND}' requires existing --icd <path> (got: ${ICD_PATH})`);
  process.exit(2);
}
if (!fs.existsSync(path.join(THREE_ROOT, "build", "three.module.js"))) {
  console.error(`three.module.js not found under ${THREE_ROOT}/build/three.module.js`);
  process.exit(2);
}

function findChrome() {
  const explicit = opt("chrome", null);
  if (explicit && fs.existsSync(String(explicit))) return String(explicit);
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    const res = spawnSync("which", [name], { encoding: "utf8" });
    if (res.status === 0 && res.stdout.trim()) return res.stdout.trim();
  }
  return null;
}

const CHROME_BIN = findChrome();
if (!CHROME_BIN) {
  console.error("No Chrome/Chromium binary found in PATH.");
  process.exit(1);
}

const CHROME_VERSION = (() => {
  const r = spawnSync(CHROME_BIN, ["--version"], { encoding: "utf8" });
  return (r.stdout || r.stderr || "unknown").trim();
})();

fs.mkdirSync(OUT_DIR, { recursive: true });

// ---------- Local HTML + Three.js r187 static server
const WEBGL_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body { margin: 0; padding: 0; overflow: hidden; background: #0d0a08; }
  canvas { display: block; width: ${WIDTH}px; height: ${HEIGHT}px; }
</style>
<script type="importmap">
{
  "imports": {
    "three": "/three/build/three.module.js",
    "three/addons/": "/three/examples/jsm/"
  }
}
</script>
</head>
<body>
<script type="module">
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const W = ${WIDTH}, H = ${HEIGHT}, TOTAL_FRAMES = ${FRAMES};
window.__BENCH_DONE = false;
window.__BENCH_ERROR = null;
window.__BENCH_RESULT = null;
window.__BENCH_IMAGES = {};

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function median(arr) {
  const a = [...arr].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) * 0.5;
}

function percentile(arr, p) {
  const a = [...arr].sort((x, y) => x - y);
  const i = Math.min(a.length - 1, Math.max(0, Math.ceil((p / 100) * a.length) - 1));
  return a[i];
}

try {
  const tInit0 = performance.now();
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  document.body.appendChild(renderer.domElement);

  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const glInfo = {
    vendor: gl.getParameter(gl.VENDOR),
    renderer: gl.getParameter(gl.RENDERER),
    version: gl.getParameter(gl.VERSION),
    shadingLanguageVersion: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
    unmaskedVendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : null,
    unmaskedRenderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
  };

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#140d07');
  scene.fog = new THREE.FogExp2('#140d07', 0.045);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  const camera = new THREE.PerspectiveCamera(42, W / H, 0.1, 100);

  // Lights: warm amber key + cool teal rim + soft ground bounce
  const key = new THREE.DirectionalLight('#ffd79a', 3.4);
  key.position.set(5.5, 8.5, 6.0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 25;
  key.shadow.camera.left = -6;
  key.shadow.camera.right = 6;
  key.shadow.camera.top = 7;
  key.shadow.camera.bottom = -6;
  key.shadow.bias = -0.0005;
  scene.add(key);

  const rim = new THREE.DirectionalLight('#4fd1e8', 1.8);
  rim.position.set(-6.0, 4.0, -5.0);
  scene.add(rim);

  const hemi = new THREE.HemisphereLight('#ffe5b4', '#1a120a', 0.55);
  scene.add(hemi);

  // Ground slate plane
  const floorGeo = new THREE.PlaneGeometry(36, 36);
  const floorMat = new THREE.MeshStandardMaterial({
    color: '#1b1410',
    roughness: 0.42,
    metalness: 0.18,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.2;
  floor.receiveShadow = true;
  scene.add(floor);

  // 216 Instanced honeycomb hexagonal prisms
  const hexGeo = new THREE.CylinderGeometry(0.29, 0.29, 0.52, 6, 1);
  const hexMat = new THREE.MeshPhysicalMaterial({
    color: '#d98a18',
    emissive: '#3d1c02',
    emissiveIntensity: 0.45,
    roughness: 0.18,
    metalness: 0.08,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
  const count = 216;
  const inst = new THREE.InstancedMesh(hexGeo, hexMat, count);
  inst.castShadow = true;
  inst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const rnd = seededRandom(20261225);
  const color = new THREE.Color();
  const baseHeights = [];
  let idx = 0;
  for (let gx = -9; gx < 9 && idx < count; gx++) {
    for (let gy = -6; gy < 6 && idx < count; gy++) {
      const r = Math.hypot(gx * 0.55, gy * 0.62);
      const x = gx * 0.54 + (gy % 2 === 0 ? 0 : 0.27);
      const z = gy * 0.47;
      const y = -1.6 + Math.max(0, 1.35 - r * 0.26) + (rnd() - 0.5) * 0.18;
      baseHeights.push({ x, y, z, phase: rnd() * Math.PI * 2, s: 0.85 + rnd() * 0.3 });
      dummy.position.set(x, y, z);
      dummy.scale.set(1, 0.6 + rnd() * 1.4, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      color.setHSL(0.085 + rnd() * 0.035, 0.92, 0.42 + rnd() * 0.14);
      inst.setColorAt(idx, color);
      idx++;
    }
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  scene.add(inst);

  // Hero glass/amber refraction lens + inner glowing honey sphere
  const coreGeo = new THREE.IcosahedronGeometry(0.95, 4);
  const coreMat = new THREE.MeshStandardMaterial({
    color: '#ffb020',
    emissive: '#ff7b00',
    emissiveIntensity: 0.85,
    roughness: 0.22,
    metalness: 0.12,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.set(0, 0.95, 0);
  core.castShadow = true;
  scene.add(core);

  const shellGeo = new THREE.SphereGeometry(1.55, 64, 48);
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: '#fff2cc',
    metalness: 0.0,
    roughness: 0.06,
    transmission: 0.92,
    ior: 1.52,
    thickness: 1.8,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    attenuationColor: new THREE.Color('#ff9b19'),
    attenuationDistance: 2.2,
  });
  const shell = new THREE.Mesh(shellGeo, shellMat);
  shell.position.set(0, 0.95, 0);
  scene.add(shell);

  // 3 orbiting brass rings
  const ringMat = new THREE.MeshStandardMaterial({
    color: '#e6b85c',
    roughness: 0.22,
    metalness: 0.95,
  });
  const rings = [];
  for (let i = 0; i < 3; i++) {
    const rg = new THREE.TorusGeometry(2.05 + i * 0.42, 0.045, 20, 96);
    const mesh = new THREE.Mesh(rg, ringMat);
    mesh.position.set(0, 0.95, 0);
    mesh.castShadow = true;
    scene.add(mesh);
    rings.push(mesh);
  }

  // 600 floating pollen/amber dust particles
  const pCount = 600;
  const pPos = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i++) {
    pPos[i * 3] = (rnd() - 0.5) * 9.0;
    pPos[i * 3 + 1] = -1.8 + rnd() * 7.2;
    pPos[i * 3 + 2] = (rnd() - 0.5) * 9.0;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    color: '#ffd67a',
    size: 0.06,
    transparent: true,
    opacity: 0.85,
  });
  const dust = new THREE.Points(pGeo, pMat);
  scene.add(dust);

  const initMs = performance.now() - tInit0;
  const frameTimes = [];

  for (let f = 0; f < TOTAL_FRAMES; f++) {
    const t = f / Math.max(1, TOTAL_FRAMES);
    const angle = -0.55 + t * 1.15;
    const radius = 8.4 - Math.sin(t * Math.PI) * 1.4;
    camera.position.set(Math.sin(angle) * radius, 2.35 + Math.sin(t * Math.PI * 2) * 0.55, Math.cos(angle) * radius);
    camera.lookAt(0, 0.55, 0);

    core.rotation.y = t * Math.PI * 2;
    core.rotation.x = Math.sin(t * Math.PI * 2) * 0.25;
    rings.forEach((rm, i) => {
      rm.rotation.x = 0.55 + i * 0.42 + t * Math.PI * (i % 2 ? -1 : 1);
      rm.rotation.y = i * 0.9 + t * Math.PI * 1.5;
    });
    dust.rotation.y = t * 0.6;

    for (let i = 0; i < count; i++) {
      const b = baseHeights[i];
      const wave = Math.sin(b.phase + t * Math.PI * 2) * 0.16;
      dummy.position.set(b.x, b.y + wave, b.z);
      dummy.scale.set(1, b.s + wave * 0.7, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;

    const tf0 = performance.now();
    renderer.render(scene, camera);
    gl.finish();
    const dt = performance.now() - tf0;
    frameTimes.push(Number(dt.toFixed(3)));

    if (f === 0 || f === Math.floor(TOTAL_FRAMES / 2)) {
      window.__BENCH_IMAGES[\`webgl_f\${String(f).padStart(3, '0')}.png\`] = renderer.domElement.toDataURL('image/png');
    }
  }

  const warm = frameTimes.slice(1);
  const totalRenderMs = frameTimes.reduce((s, v) => s + v, 0);
  const warmTotal = warm.reduce((s, v) => s + v, 0);
  window.__BENCH_RESULT = {
    ok: true,
    width: W,
    height: H,
    frames: TOTAL_FRAMES,
    glInfo,
    initMs: Number(initMs.toFixed(2)),
    coldFrameMs: frameTimes[0],
    medianFrameMs: Number(median(warm.length ? warm : frameTimes).toFixed(2)),
    p95FrameMs: Number(percentile(warm.length ? warm : frameTimes, 95).toFixed(2)),
    meanFrameMs: Number((warmTotal / Math.max(1, warm.length)).toFixed(2)),
    totalRenderMs: Number(totalRenderMs.toFixed(2)),
    fpsEquiv: Number((1000 / Math.max(0.01, warmTotal / Math.max(1, warm.length))).toFixed(2)),
    frameTimesMs: frameTimes,
  };
} catch (err) {
  window.__BENCH_ERROR = String(err?.stack || err);
  window.__BENCH_RESULT = { ok: false, error: window.__BENCH_ERROR };
} finally {
  window.__BENCH_DONE = true;
}
</script>
</body>
</html>`;

const WEBGPU_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>html, body { margin: 0; padding: 0; background: #000; } canvas { display: block; width: ${WIDTH}px; height: ${HEIGHT}px; }</style>
</head>
<body>
<canvas id="c" width="${WIDTH}" height="${HEIGHT}"></canvas>
<script type="module">
const W = ${WIDTH}, H = ${HEIGHT}, FRAMES = ${WEBGPU_FRAMES};
window.__BENCH_DONE = false;
window.__BENCH_ERROR = null;
window.__BENCH_RESULT = null;
window.__BENCH_IMAGES = {};

function median(arr) {
  const a = [...arr].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) * 0.5;
}

try {
  if (!navigator.gpu) {
    throw new Error('navigator.gpu is undefined');
  }
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) {
    throw new Error('navigator.gpu.requestAdapter() returned null');
  }
  const info = adapter.info ? {
    vendor: adapter.info.vendor || '',
    architecture: adapter.info.architecture || '',
    device: adapter.info.device || '',
    description: adapter.info.description || '',
    subgroupMinSize: adapter.info.subgroupMinSize ?? null,
    subgroupMaxSize: adapter.info.subgroupMaxSize ?? null,
  } : null;

  const device = await adapter.requestDevice();
  const format = navigator.gpu.getPreferredCanvasFormat();
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('webgpu');
  ctx.configure({ device, format, alphaMode: 'opaque', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });

  const uBuf = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const cBuf = device.createBuffer({ size: 256 * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });

  const computeShader = device.createShaderModule({
    code: \`
      @group(0) @binding(0) var<uniform> u: vec4f;
      @group(0) @binding(1) var<storage, read_write> outVals: array<f32>;
      @compute @workgroup_size(64)
      fn main(@builtin(global_invocation_id) id: vec3u) {
        let i = id.x;
        let x = f32(i) / 256.0;
        outVals[i] = 0.5 + 0.5 * sin(x * 18.84955 + u.x * 4.0);
      }
    \`
  });
  const cPipe = device.createComputePipeline({
    layout: 'auto',
    compute: { module: computeShader, entryPoint: 'main' },
  });
  const cBind = device.createBindGroup({
    layout: cPipe.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: uBuf } },
      { binding: 1, resource: { buffer: cBuf } },
    ],
  });

  const renderShader = device.createShaderModule({
    code: \`
      @group(0) @binding(0) var<uniform> u: vec4f;
      @vertex
      fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
        var pos = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
        return vec4f(pos[vi], 0.0, 1.0);
      }
      fn hexDist(pIn: vec2f) -> f32 {
        let p = abs(pIn);
        return max(dot(p, normalize(vec2f(1.0, 1.7320508))), p.x);
      }
      @fragment
      fn fs(@builtin(position) frag: vec4f) -> @location(0) vec4f {
        let res = vec2f(u.y, u.z);
        var uv = (frag.xy - 0.5 * res) / min(res.x, res.y);
        uv *= 6.0;
        let r = vec2f(1.0, 1.7320508);
        let h = r * 0.5;
        let a = ((uv % r) + r) % r - h;
        let b = (((uv - h) % r) + r) % r - h;
        let gv = select(b, a, dot(a, a) < dot(b, b));
        let d = 0.5 - hexDist(gv);
        let pulse = 0.5 + 0.5 * sin(length(uv) * 1.4 - u.x * 6.28318);
        let cell = smoothstep(0.02, 0.16, d);
        let amber = vec3f(0.95, 0.56, 0.06) * (0.45 + 0.55 * pulse);
        let rim = vec3f(1.0, 0.85, 0.35) * smoothstep(0.11, 0.0, abs(d - 0.07));
        let col = mix(vec3f(0.09, 0.04, 0.01), amber, cell) + rim * 0.65;
        return vec4f(col, 1.0);
      }
    \`
  });
  const rPipe = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: renderShader, entryPoint: 'vs' },
    fragment: { module: renderShader, entryPoint: 'fs', targets: [{ format }] },
    primitive: { topology: 'triangle-list' },
  });
  const rBind = device.createBindGroup({
    layout: rPipe.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: uBuf } }],
  });

  const frameTimes = [];
  for (let f = 0; f < FRAMES; f++) {
    const t = f / Math.max(1, FRAMES);
    device.queue.writeBuffer(uBuf, 0, new Float32Array([t, W, H, 0]));
    const tf0 = performance.now();
    const enc = device.createCommandEncoder();
    const cp = enc.beginComputePass();
    cp.setPipeline(cPipe);
    cp.setBindGroup(0, cBind);
    cp.dispatchWorkgroups(4);
    cp.end();
    const tex = ctx.getCurrentTexture();
    const rp = enc.beginRenderPass({
      colorAttachments: [{
        view: tex.createView(),
        clearValue: { r: 0.05, g: 0.02, b: 0.01, a: 1 },
        loadOp: 'clear',
        storeOp: 'store',
      }],
    });
    rp.setPipeline(rPipe);
    rp.setBindGroup(0, rBind);
    rp.draw(3);
    rp.end();
    device.queue.submit([enc.finish()]);
    await device.queue.onSubmittedWorkDone();
    frameTimes.push(Number((performance.now() - tf0).toFixed(3)));
    if (f === Math.floor(FRAMES / 2)) {
      window.__BENCH_IMAGES['webgpu_f15.png'] = canvas.toDataURL('image/png');
    }
  }

  // Verify compute output actually ran
  const readBuf = device.createBuffer({ size: 256 * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc2 = device.createCommandEncoder();
  enc2.copyBufferToBuffer(cBuf, 0, readBuf, 0, 256 * 4);
  device.queue.submit([enc2.finish()]);
  await readBuf.mapAsync(GPUMapMode.READ);
  const sample = Array.from(new Float32Array(readBuf.getMappedRange()).slice(0, 4)).map((v) => Number(v.toFixed(4)));
  readBuf.unmap();

  const warm = frameTimes.slice(1);
  const warmTotal = warm.reduce((s, v) => s + v, 0);
  window.__BENCH_RESULT = {
    ok: true,
    adapterInfo: info,
    isFallbackAdapter: adapter.isFallbackAdapter ?? null,
    preferredFormat: format,
    featuresCount: adapter.features ? adapter.features.size : 0,
    computeSample: sample,
    frames: FRAMES,
    coldFrameMs: frameTimes[0],
    medianFrameMs: Number(median(warm.length ? warm : frameTimes).toFixed(2)),
    meanFrameMs: Number((warmTotal / Math.max(1, warm.length)).toFixed(2)),
    fpsEquiv: Number((1000 / Math.max(0.01, warmTotal / Math.max(1, warm.length))).toFixed(2)),
    frameTimesMs: frameTimes,
  };
} catch (err) {
  window.__BENCH_ERROR = String(err?.stack || err);
  window.__BENCH_RESULT = { ok: false, error: window.__BENCH_ERROR };
} finally {
  window.__BENCH_DONE = true;
}
</script>
</body>
</html>`;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || "/").split("?")[0];
      if (urlPath === "/webgl-bench.html") {
        res.writeHead(200, { "Content-Type": MIME[".html"] });
        res.end(WEBGL_HTML);
        return;
      }
      if (urlPath === "/webgpu-bench.html") {
        res.writeHead(200, { "Content-Type": MIME[".html"] });
        res.end(WEBGPU_HTML);
        return;
      }
      if (urlPath.startsWith("/three/")) {
        const rel = urlPath.slice("/three/".length);
        const abs = path.resolve(THREE_ROOT, rel);
        if (!abs.startsWith(THREE_ROOT) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
          res.writeHead(404);
          res.end("not found");
          return;
        }
        const ext = path.extname(abs);
        res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
        fs.createReadStream(abs).pipe(res);
        return;
      }
      res.writeHead(404);
      res.end("not found");
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

function buildChromeFlags(profileDir) {
  const flags = [
    "--remote-debugging-pipe",
    `--user-data-dir=${profileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    "--mute-audio",
    "--force-color-profile=srgb",
    "--disable-dev-shm-usage",
    `--window-size=${WIDTH},${HEIGHT}`,
  ];
  if (HEADLESS) {
    flags.push("--headless=new");
  }
  if (BACKEND === "swangle") {
    flags.push(
      "--use-gl=angle",
      "--use-angle=swiftshader-webgl",
      "--enable-unsafe-swiftshader",
      "--enable-unsafe-webgpu",
      "--ignore-gpu-blocklist",
    );
  } else {
    // Matches verified google/vrooom/scripts/run_chrome_vk.sh flags (no VulkanFromANGLE — crashes Chrome 158)
    flags.push(
      "--ignore-gpu-blocklist",
      "--disable-gpu-driver-bug-workarounds",
      "--use-gl=angle",
      "--use-angle=vulkan",
      "--use-vulkan=native",
      "--enable-unsafe-webgpu",
      "--enable-features=Vulkan,DefaultANGLEVulkan",
      "--disable-gpu-sandbox",
      "--ozone-platform=x11",
    );
  }
  if (process.getuid?.() === 0) {
    flags.push("--no-sandbox");
  }
  flags.push("about:blank");
  return flags;
}

function buildEnv() {
  const env = { ...process.env };
  if (BACKEND === "vrooom" || BACKEND === "lavapipe") {
    env.VK_DRIVER_FILES = ICD_PATH;
    env.VK_ICD_FILENAMES = ICD_PATH;
    env.VK_LOADER_DEBUG = env.VK_LOADER_DEBUG || "driver,warn,error";
  }
  if (BACKEND === "vrooom") {
    env.VROOOM_STATS = "1";
    if (WAVE_WIDTH) env.VROOOM_WAVE_WIDTH = String(WAVE_WIDTH);
    if (THREADS) env.VROOOM_THREADS = String(THREADS);
  } else if (BACKEND === "lavapipe" && THREADS) {
    env.LP_NUM_THREADS = String(THREADS);
  }
  return env;
}

async function runPage(baseUrl, pagePath, label, stderrStream, timeoutMs = 240000) {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), `vrooom-ab-${BACKEND}-`));
  const flags = buildChromeFlags(profileDir);
  const env = buildEnv();
  const proc = spawn(CHROME_BIN, flags, {
    env,
    stdio: ["ignore", "pipe", "pipe", "pipe", "pipe"],
  });
  proc.stdout.on("data", (d) => stderrStream.write(d));
  proc.stderr.on("data", (d) => stderrStream.write(d));

  let id = 0;
  let buf = "";
  const pending = new Map();
  const consoleErrors = [];
  const dead = new Promise((_, rej) => {
    proc.on("exit", (code, sig) => rej(new Error(`Chrome exited early code=${code} sig=${sig}`)));
    proc.on("error", rej);
  });
  dead.catch(() => {});

  proc.stdio[4].setEncoding("utf8").on("data", (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf("\0")) >= 0) {
      const msg = JSON.parse(buf.slice(0, idx));
      buf = buf.slice(idx + 1);
      if (msg.id) {
        const w = pending.get(msg.id);
        pending.delete(msg.id);
        if (w) (msg.error ? w[1](new Error(msg.error.message)) : w[0](msg.result));
      } else if (msg.method === "Runtime.exceptionThrown") {
        consoleErrors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || "exception");
      } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
        consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
      }
    }
  });

  const send = (method, params = {}, sessionId) =>
    Promise.race([
      dead,
      new Promise((ok, no) => {
        const mid = ++id;
        pending.set(mid, [ok, no]);
        proc.stdio[3].write(JSON.stringify({ id: mid, method, params, sessionId }) + "\0");
      }),
    ]);

  const close = async () => {
    try {
      await Promise.race([send("Browser.close"), new Promise((r) => setTimeout(r, 2000))]);
    } catch {}
    proc.kill("SIGKILL");
    try {
      fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {}
  };

  try {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    await send("Runtime.enable", {}, sessionId);
    await send("Page.enable", {}, sessionId);
    const t0 = Date.now();
    await send("Page.navigate", { url: `${baseUrl}${pagePath}` }, sessionId);

    const ev = async (expr) => {
      const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) {
        throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      }
      return r.result.value;
    };

    while (true) {
      if (Date.now() - t0 > timeoutMs) {
        throw new Error(`${label} timed out after ${timeoutMs}ms`);
      }
      const done = await ev("Boolean(window.__BENCH_DONE)");
      if (done) break;
      await new Promise((r) => setTimeout(r, 200));
    }

    const result = await ev("window.__BENCH_RESULT");
    const images = await ev("window.__BENCH_IMAGES || {}");
    for (const [fname, dataUrl] of Object.entries(images)) {
      if (typeof dataUrl === "string" && dataUrl.startsWith("data:image/png;base64,")) {
        fs.writeFileSync(path.join(OUT_DIR, fname), Buffer.from(dataUrl.slice("data:image/png;base64,".length), "base64"));
      }
    }
    return { ...result, consoleErrors };
  } catch (err) {
    return { ok: false, error: String(err?.message || err), consoleErrors };
  } finally {
    await close();
  }
}

async function main() {
  const { server, port } = await startServer();
  const baseUrl = `http://127.0.0.1:${port}`;
  const stderrPath = path.join(OUT_DIR, `chrome_${BACKEND}.stderr.log`);
  const stderrStream = fs.createWriteStream(stderrPath, { flags: "w" });

  try {
    console.log(`[bench_vrooom_ab] backend=${BACKEND} chrome="${CHROME_VERSION}" headless=${HEADLESS} wave=${WAVE_WIDTH || "default"} ${WIDTH}x${HEIGHT} frames=${FRAMES}`);
    const webgl = await runPage(baseUrl, "/webgl-bench.html", "webgl", stderrStream);
    console.log(`[bench_vrooom_ab] WebGL ok=${webgl.ok} renderer=${webgl.glInfo?.unmaskedRenderer || webgl.glInfo?.renderer || webgl.error} median=${webgl.medianFrameMs ?? "n/a"}ms fps=${webgl.fpsEquiv ?? "n/a"}`);

    let webgpu = null;
    if (RUN_WEBGPU) {
      webgpu = await runPage(baseUrl, "/webgpu-bench.html", "webgpu", stderrStream, 120000);
      console.log(`[bench_vrooom_ab] WebGPU ok=${webgpu.ok} adapter=${webgpu.adapterInfo?.description || webgpu.adapterInfo?.vendor || webgpu.error} median=${webgpu.medianFrameMs ?? "n/a"}ms`);
    }

    stderrStream.end();
    await new Promise((r) => stderrStream.on("finish", r));

    const summary = {
      backend: BACKEND,
      chromeVersion: CHROME_VERSION,
      headless: HEADLESS,
      waveWidth: WAVE_WIDTH ? Number(WAVE_WIDTH) : null,
      threads: THREADS ? Number(THREADS) : null,
      icdPath: ICD_PATH,
      webgl,
      webgpu,
      stderrLog: path.basename(stderrPath),
    };
    const outJson = path.join(OUT_DIR, "result.json");
    fs.writeFileSync(outJson, JSON.stringify(summary, null, 2));
    console.log(`[bench_vrooom_ab] Wrote ${outJson}`);
  } finally {
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
