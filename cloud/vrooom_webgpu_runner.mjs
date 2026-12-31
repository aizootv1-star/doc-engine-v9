#!/usr/bin/env node
/**
 * Opt-In Custom WebGPU / WGSL Shader Runner backed by `google/vrooom` (Vulkan 1.4 CPU ICD).
 *
 * Strictly for special-effect shader beats (fluid/honey caustics, ocean refraction, plasma,
 * magnetic fields, sci-fi particles) on GPU-less Cloud CPU runners where Chrome `swangle`
 * fails WebGPU (`OperationError`, proven in A/B Run 51727897818).
 *
 * Production Remotion multi-shard rendering stays on `--gl=swangle`.
 *
 * Custom WGSL contract (`--wgsl path/to/scene.wgsl`):
 *   - `@group(0) @binding(0) var<uniform> u: vec4f;`  // (timeSec, width, height, progress 0..1)
 *   - `@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f`
 *   - `@fragment fn fs(@builtin(position) frag: vec4f) -> @location(0) vec4f`
 *   - Optional: `@compute @workgroup_size(64) fn cs_main(...)` using `@group(0) @binding(1)`
 *     storage buffer (auto-detected if `fn cs_main` exists in WGSL source).
 *
 * Custom HTML contract (`--html path/to/scene.html`):
 *   - Sets `window.__VROOOM_READY = true` once initialized.
 *   - Defines `window.__RENDER_FRAME(timeSec, frameIdx, totalFrames)` (may be async); returns PNG
 *     dataURL OR draws onto the first `<canvas>` element.
 */

import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = args[i + 1];
  return v && !v.startsWith("--") ? v : true;
};

function findChrome() {
  const explicit = opt("chrome", process.env.CHROME_PATH || process.env.CHROME_BIN || null);
  if (explicit && fs.existsSync(String(explicit))) return String(explicit);
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    const r = spawnSync("which", [name], { encoding: "utf8" });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  return null;
}

function findFfmpeg() {
  const r = spawnSync("which", ["ffmpeg"], { encoding: "utf8" });
  return r.status === 0 && r.stdout.trim() ? r.stdout.trim() : null;
}

function findIcd() {
  const explicit = opt("icd", process.env.VROOOM_ICD || null);
  if (!explicit) return null;
  const abs = path.resolve(String(explicit));
  return fs.existsSync(abs) ? abs : null;
}

export function buildWgslHarnessHtml(wgslCode, width, height, fps, totalFrames) {
  const hasCompute = /\bfn\s+cs_main\b/.test(wgslCode);
  const encodedWgsl = JSON.stringify(wgslCode);
  return `<!doctype html>
<html>
<head><meta charset="utf-8" /><style>html,body{margin:0;padding:0;background:#000;}canvas{display:block;}</style></head>
<body>
<canvas id="c" width="${width}" height="${height}"></canvas>
<script type="module">
const W = ${width}, H = ${height}, FPS = ${fps}, TOTAL = ${totalFrames};
const WGSL = ${encodedWgsl};
const HAS_COMPUTE = ${hasCompute ? "true" : "false"};
window.__VROOOM_READY = false;
window.__VROOOM_ERROR = null;
window.__VROOOM_META = null;

let device, ctx, uBuf, cPipe, cBind, rPipe, rBind, canvas;
try {
  if (!navigator.gpu) throw new Error("navigator.gpu is undefined");
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("navigator.gpu.requestAdapter() returned null");
  device = await adapter.requestDevice();
  const format = navigator.gpu.getPreferredCanvasFormat();
  canvas = document.getElementById("c");
  ctx = canvas.getContext("webgpu");
  ctx.configure({
    device,
    format,
    alphaMode: "opaque",
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
  });
  uBuf = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const mod = device.createShaderModule({ code: WGSL });
  const compInfo = await mod.getCompilationInfo();
  const wgslErrs = compInfo.messages.filter((m) => m.type === "error");
  if (wgslErrs.length) {
    throw new Error("WGSL compile error: " + wgslErrs.map((m) => \`L\${m.lineNum}: \${m.message}\`).join(" | "));
  }
  const bglEntries = [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE, buffer: { type: "uniform" } }];
  let cBuf = null;
  if (HAS_COMPUTE) {
    cBuf = device.createBuffer({ size: 256 * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    bglEntries.push({ binding: 1, visibility: GPUShaderStage.COMPUTE | GPUShaderStage.FRAGMENT, buffer: { type: "storage" } });
  }
  const bgl = device.createBindGroupLayout({ entries: bglEntries });
  const pl = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
  if (HAS_COMPUTE) {
    cPipe = device.createComputePipeline({ layout: pl, compute: { module: mod, entryPoint: "cs_main" } });
    cBind = device.createBindGroup({
      layout: bgl,
      entries: [
        { binding: 0, resource: { buffer: uBuf } },
        { binding: 1, resource: { buffer: cBuf } },
      ],
    });
  }
  rPipe = device.createRenderPipeline({
    layout: pl,
    vertex: { module: mod, entryPoint: "vs" },
    fragment: { module: mod, entryPoint: "fs", targets: [{ format }] },
    primitive: { topology: "triangle-list" },
  });
  rBind = device.createBindGroup({
    layout: bgl,
    entries: HAS_COMPUTE
      ? [{ binding: 0, resource: { buffer: uBuf } }, { binding: 1, resource: { buffer: cBuf } }]
      : [{ binding: 0, resource: { buffer: uBuf } }],
  });
  window.__VROOOM_META = {
    preferredFormat: format,
    hasCompute: HAS_COMPUTE,
    adapterInfo: adapter.info ? {
      vendor: adapter.info.vendor || "",
      architecture: adapter.info.architecture || "",
      device: adapter.info.device || "",
      description: adapter.info.description || "",
    } : null,
  };
  window.__RENDER_FRAME = async (timeSec, frameIdx, totalFrames) => {
    const progress = totalFrames > 1 ? frameIdx / (totalFrames - 1) : 0;
    device.queue.writeBuffer(uBuf, 0, new Float32Array([timeSec, W, H, progress]));
    const enc = device.createCommandEncoder();
    if (HAS_COMPUTE && cPipe) {
      const cp = enc.beginComputePass();
      cp.setPipeline(cPipe);
      cp.setBindGroup(0, cBind);
      cp.dispatchWorkgroups(4);
      cp.end();
    }
    const view = ctx.getCurrentTexture().createView();
    const rp = enc.beginRenderPass({
      colorAttachments: [{ view, clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: "clear", storeOp: "store" }],
    });
    rp.setPipeline(rPipe);
    rp.setBindGroup(0, rBind);
    rp.draw(3);
    rp.end();
    device.queue.submit([enc.finish()]);
    await device.queue.onSubmittedWorkDone();
    return canvas.toDataURL("image/png");
  };
  window.__VROOOM_READY = true;
} catch (err) {
  window.__VROOOM_ERROR = String(err?.stack || err);
}
</script>
</body>
</html>`;
}

function startStaticServer(htmlContent, baseDir) {
  const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".wgsl": "text/plain" };
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || "/").split("?")[0];
      if (urlPath === "/__vrooom_scene.html") {
        res.writeHead(200, { "Content-Type": mime[".html"] });
        res.end(htmlContent);
        return;
      }
      if (baseDir) {
        const rel = urlPath.replace(/^\/+/, "");
        const abs = path.resolve(baseDir, rel);
        if (abs.startsWith(baseDir) && fs.existsSync(abs) && !fs.statSync(abs).isDirectory()) {
          res.writeHead(200, { "Content-Type": mime[path.extname(abs)] || "application/octet-stream" });
          fs.createReadStream(abs).pipe(res);
          return;
        }
      }
      res.writeHead(404);
      res.end("not found");
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

async function main() {
  if (opt("probe", false)) {
    const chrome = findChrome();
    const ffmpeg = findFfmpeg();
    const icd = findIcd();
    console.log(JSON.stringify({
      available: Boolean(chrome && ffmpeg && icd),
      chromePath: chrome,
      ffmpegPath: ffmpeg,
      icdPath: icd,
      mode: "google-vrooom-vulkan-webgpu",
      requiresCustomSource: true,
    }, null, 2));
    return;
  }

  const wgslPath = opt("wgsl", null) ? path.resolve(String(opt("wgsl"))) : null;
  const htmlPath = opt("html", null) ? path.resolve(String(opt("html"))) : null;
  const outMp4 = path.resolve(String(opt("out", "vrooom_shader.mp4")));
  const width = Number(opt("width", 1080));
  const height = Number(opt("height", 1920));
  const fps = Number(opt("fps", 30));
  const duration = Number(opt("duration", 4.0));
  const waveWidth = String(opt("wave-width", "64"));
  const threads = String(opt("threads", "2"));
  const strictVrooom = !opt("allow-non-vrooom", false);
  const totalFrames = Math.max(1, Math.round(duration * fps));

  if (!wgslPath && !htmlPath) {
    throw new Error("Missing custom source: pass --wgsl <scene.wgsl> or --html <scene.html> (zero raw template demos allowed).");
  }
  if (wgslPath && !fs.existsSync(wgslPath)) throw new Error(`WGSL source not found: ${wgslPath}`);
  if (htmlPath && !fs.existsSync(htmlPath)) throw new Error(`HTML source not found: ${htmlPath}`);

  const chrome = findChrome();
  const ffmpeg = findFfmpeg();
  const icd = findIcd();
  if (!chrome) throw new Error("Chrome/Chromium binary not found (set CHROME_PATH or install google-chrome).");
  if (!ffmpeg) throw new Error("ffmpeg binary not found in PATH.");
  if (!icd) throw new Error("VROOOM ICD manifest not found (pass --icd <vrooom_icd_release.json> or set VROOOM_ICD).");

  const realismWgslPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "headers", "v9_realism.wgsl");
  const useRealismLib = Boolean(opt("with-realism-lib", false)) && fs.existsSync(realismWgslPath);
  const rawWgsl = wgslPath
    ? (useRealismLib ? `${fs.readFileSync(realismWgslPath, "utf8")}\n\n` : "") + fs.readFileSync(wgslPath, "utf8")
    : "";
  const htmlContent = wgslPath
    ? buildWgslHarnessHtml(rawWgsl, width, height, fps, totalFrames)
    : fs.readFileSync(htmlPath, "utf8");
  const baseDir = htmlPath ? path.dirname(htmlPath) : path.dirname(wgslPath);

  fs.mkdirSync(path.dirname(outMp4), { recursive: true });
  const { server, port } = await startStaticServer(htmlContent, baseDir);
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "vrooom-webgpu-"));
  const stderrChunks = [];

  const env = {
    ...process.env,
    VK_DRIVER_FILES: icd,
    VK_ICD_FILENAMES: icd,
    VK_LOADER_DEBUG: process.env.VK_LOADER_DEBUG || "driver,warn,error",
    VROOOM_WAVE_WIDTH: waveWidth,
    VROOOM_THREADS: threads,
    VROOOM_STATS: "1",
  };
  const flags = [
    "--remote-debugging-pipe",
    `--user-data-dir=${profileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    "--mute-audio",
    "--force-color-profile=srgb",
    "--disable-dev-shm-usage",
    `--window-size=${width},${height}`,
    "--ignore-gpu-blocklist",
    "--disable-gpu-driver-bug-workarounds",
    "--disable-vulkan-fallback-to-gl-for-testing",
    "--use-gl=angle",
    "--use-angle=vulkan",
    "--use-vulkan=native",
    "--enable-unsafe-webgpu",
    "--enable-features=Vulkan,DefaultANGLEVulkan",
    "--disable-gpu-sandbox",
    "--ozone-platform=x11",
    ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []),
    "about:blank",
  ];

  const proc = spawn(chrome, flags, { env, stdio: ["ignore", "pipe", "pipe", "pipe", "pipe"] });
  proc.stdout.on("data", (d) => stderrChunks.push(d.toString("utf8")));
  proc.stderr.on("data", (d) => stderrChunks.push(d.toString("utf8")));

  let id = 0, buf = "";
  const pending = new Map();
  const dead = new Promise((_, rej) => {
    proc.on("exit", (c, s) => rej(new Error(`Chrome exited early code=${c} sig=${s}`)));
    proc.on("error", rej);
  });
  dead.catch(() => {});

  proc.stdio[4].setEncoding("utf8").on("data", (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf("\0")) >= 0) {
      const m = JSON.parse(buf.slice(0, idx));
      buf = buf.slice(idx + 1);
      if (m.id) {
        const w = pending.get(m.id);
        pending.delete(m.id);
        if (w) {
          if (m.error) w[1](new Error(m.error.message));
          else w[0](m.result);
        }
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

  const ff = spawn(ffmpeg, [
    "-y", "-v", "error",
    "-f", "image2pipe", "-vcodec", "png", "-r", String(fps), "-i", "-",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "14", "-preset", "medium",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
    "-x264-params", "colorprim=bt709:transfer=bt709:colormatrix=bt709:fullrange=off",
    "-movflags", "+faststart",
    outMp4,
  ], { stdio: ["pipe", "inherit", "pipe"] });
  let ffErr = "";
  ff.stderr.on("data", (d) => { ffErr += d.toString("utf8"); });

  try {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    await send("Runtime.enable", {}, sessionId);
    await send("Page.enable", {}, sessionId);
    await send("Page.navigate", { url: `http://127.0.0.1:${port}/__vrooom_scene.html` }, sessionId);

    const ev = async (expr) => {
      const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };

    const t0 = Date.now();
    while (true) {
      if (Date.now() - t0 > 120000) throw new Error("VROOOM WebGPU scene timed out during init");
      const err = await ev("window.__VROOOM_ERROR || ''");
      if (err) throw new Error(err);
      if (await ev("Boolean(window.__VROOOM_READY)")) break;
      await new Promise((r) => setTimeout(r, 150));
    }

    const meta = await ev("window.__VROOOM_META || {}");
    for (let f = 0; f < totalFrames; f += 1) {
      const t = f / fps;
      const dataUrl = await ev(`(async () => {
        const res = await window.__RENDER_FRAME(${t.toFixed(6)}, ${f}, ${totalFrames});
        if (typeof res === "string" && res.startsWith("data:image/png;base64,")) return res;
        const cv = document.querySelector("canvas");
        if (!cv) throw new Error("No canvas found after __RENDER_FRAME");
        return cv.toDataURL("image/png");
      })()`);
      const png = Buffer.from(dataUrl.slice("data:image/png;base64,".length), "base64");
      if (!ff.stdin.write(png)) {
        await new Promise((r) => ff.stdin.once("drain", r));
      }
    }
    ff.stdin.end();
    const ffCode = await new Promise((r) => ff.on("close", r));
    if (ffCode !== 0) throw new Error(`ffmpeg exited ${ffCode}: ${ffErr}`);

    const stderrText = stderrChunks.join("");
    const sawVrooom = /\[vrooom-stats\b|VROOOM \(Vulkan Rust/i.test(stderrText);
    const statsLine = (stderrText.match(/\[vrooom-stats[^\n]*/g) || []).slice(-1)[0] || "";
    if (strictVrooom && !sawVrooom) {
      throw new Error(`Strict VROOOM check failed: stderr showed no active VROOOM execution/stats (adapter=${JSON.stringify(meta.adapterInfo)}).`);
    }
    console.log(JSON.stringify({
      ok: true,
      out: outMp4,
      frames: totalFrames,
      width,
      height,
      fps,
      meta,
      sawVrooom,
      statsTail: statsLine,
    }, null, 2));
  } finally {
    try { await Promise.race([send("Browser.close"), new Promise((r) => setTimeout(r, 1500))]); } catch {}
    proc.kill("SIGKILL");
    server.close();
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  main().catch((err) => {
    console.error(`[vrooom_webgpu_runner] ERROR: ${err?.message || err}`);
    process.exit(1);
  });
}
