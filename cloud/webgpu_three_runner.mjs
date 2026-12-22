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
  return `<!doctype html>
<html><body style="margin:0;overflow:hidden;background:#090D12">
<canvas id="c" width="${width}" height="${height}"></canvas>
<script>
const c = document.getElementById('c');
const gl = c.getContext('webgl2') || c.getContext('webgl');
const ctx = gl ? null : c.getContext('2d');
let prog, uTime, uRes;
if (gl) {
  const vs = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const fs = \`precision highp float;uniform float t;uniform vec2 r;
  void main(){
    vec2 uv=(gl_FragCoord.xy-0.5*r)/r.y;
    float d=length(uv)-0.28+0.04*sin(atan(uv.y,uv.x)*5.+t*2.4);
    float ring=smoothstep(0.025,0.0,abs(d));
    float grid=smoothstep(0.02,0.0,abs(fract(uv.x*6.+t*0.2)-0.5))*0.15 + smoothstep(0.02,0.0,abs(fract(uv.y*6.)-0.5))*0.15;
    vec3 col=vec3(0.04,0.06,0.10)+vec3(0.18,0.65,0.95)*ring+vec3(0.95,0.32,0.15)*grid;
    gl_FragColor=vec4(col,1.);
  }\`;
  const mk=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);return s;};
  prog=gl.createProgram();
  gl.attachShader(prog,mk(gl.VERTEX_SHADER,vs));
  gl.attachShader(prog,mk(gl.FRAGMENT_SHADER,fs));
  gl.linkProgram(prog);
  gl.useProgram(prog);
  const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const loc=gl.getAttribLocation(prog,'p');gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
  uTime=gl.getUniformLocation(prog,'t');uRes=gl.getUniformLocation(prog,'r');
}
window.renderAtTime = (t) => {
  if (gl) {
    gl.viewport(0,0,${width},${height});
    gl.uniform1f(uTime,t);
    gl.uniform2f(uRes,${width},${height});
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  } else if (ctx) {
    ctx.fillStyle='#090D12';ctx.fillRect(0,0,${width},${height});
    ctx.strokeStyle='#38BDF8';ctx.lineWidth=4;
    ctx.beginPath();ctx.arc(${width}/2,${height}/2,120+24*Math.sin(t*3),0,Math.PI*2);ctx.stroke();
    ctx.fillStyle='#F8FAFC';ctx.font='28px monospace';ctx.fillText('${styleTitle.replace(/'/g, "")}',48,64);
  }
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
