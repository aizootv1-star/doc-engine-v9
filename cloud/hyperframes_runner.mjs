#!/usr/bin/env node
/**
 * First-Class HyperFrames HTML/GSAP Engine Runner (`cloud/hyperframes_runner.mjs`).
 *
 * Bridges Apache-2.0 `heygen-com/hyperframes` (`hyperframes@0.10.71` CLI on Cloud x64 +
 * 29 curated vendored blocks in `vendor/hyperframes_motion/blocks/`) into `doc-engine-v9`:
 *   --probe                              Truthful check of CLI, Node >=22.19, Playwright/Chrome, blocks count
 *   --list-blocks                        List all vendored blocks + composition variables
 *   --scaffold <blockId> --out <file>    Copy a vendored block into episode engine_shots/ with injected vars
 *   --html <file> --out <mp4>            Render via official `hyperframes render` CLI (when --cli-mode or
 *                                        HYPERFRAMES_USE_CLI=1) OR deterministic Playwright `window.__timelines`
 *                                        frame-by-frame capture piped into FFmpeg (no silent fallback!).
 */

import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const BLOCKS_DIR = path.join(PROJECT_ROOT, "vendor", "hyperframes_motion", "blocks");
const PINNED_CLI = "hyperframes@0.10.71";

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const key = a.slice(2);
    const nxt = argv[i + 1];
    if (!nxt || nxt.startsWith("--")) {
      out[key] = true;
    } else {
      out[key] = nxt;
      i += 1;
    }
  }
  return out;
}

export function listVendoredBlocks(blocksDir = BLOCKS_DIR) {
  if (!fs.existsSync(blocksDir)) return [];
  const rows = [];
  for (const name of fs.readdirSync(blocksDir).sort()) {
    const dir = path.join(blocksDir, name);
    if (!fs.statSync(dir).isDirectory()) continue;
    const metaPath = path.join(dir, "registry-item.json");
    const htmls = fs.readdirSync(dir).filter((f) => f.endsWith(".html")).sort();
    let title = name;
    let description = "";
    if (fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"));
        title = meta.title || meta.name || name;
        description = String(meta.description || "").slice(0, 140);
      } catch {
        // Keep folder metadata
      }
    }
    rows.push({
      id: name,
      title,
      description,
      htmlPath: htmls.length ? path.join(dir, htmls[0]) : null,
    });
  }
  return rows;
}

export function injectVariablesIntoHtml(html, varsObj = {}, durationSec = null) {
  let out = html;
  if (durationSec != null && Number.isFinite(durationSec) && durationSec > 0) {
    out = out.replace(/data-duration="[^"]*"/, `data-duration="${Number(durationSec).toFixed(2)}"`);
  }
  if (varsObj && Object.keys(varsObj).length > 0) {
    const snippet = `<script>window.__hfVariables = Object.assign({}, window.__hfVariables || {}, ${JSON.stringify(varsObj)});</script>`;
    if (out.includes("<head>")) {
      out = out.replace("<head>", `<head>\n    ${snippet}`);
    } else {
      out = `${snippet}\n${out}`;
    }
  }
  return out;
}

function hasBinary(name) {
  const res = spawnSync("which", [name], { encoding: "utf-8" });
  return res.status === 0 && res.stdout.trim().length > 0;
}

function findChrome() {
  for (const cand of [
    process.env.CHROME_PATH,
    process.env.CHROME_BIN,
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/data/user/0/ai.antigem/files/usr/bin/chromium-browser",
  ]) {
    if (cand && fs.existsSync(cand)) return cand;
  }
  return null;
}

function probeHyperFrames() {
  const [maj, min] = process.versions.node.split(".").map(Number);
  const nodeOk = maj > 22 || (maj === 22 && min >= 19);
  const cliInPath = hasBinary("hyperframes");
  const ffmpegOk = hasBinary("ffmpeg");
  const chromePath = findChrome();
  const blocks = listVendoredBlocks();
  return {
    mode: "hyperframes-html-engine",
    pinnedCli: PINNED_CLI,
    nodeVersion: process.versions.node,
    nodeCliCompatible: nodeOk,
    cliInPath,
    ffmpegOk,
    chromiumFound: Boolean(chromePath),
    blocksCount: blocks.length,
    requiresCustomSource: true,
    available: cliInPath || (Boolean(chromePath) && ffmpegOk),
  };
}

function scaffoldBlock(blockId, outFile, varsObj, durationSec) {
  const blocks = listVendoredBlocks();
  const hit = blocks.find((b) => b.id === blockId);
  if (!hit || !hit.htmlPath) {
    throw new Error(`Unknown vendored HyperFrames block '${blockId}'. Run --list-blocks to see ${blocks.length} options.`);
  }
  const srcHtml = fs.readFileSync(hit.htmlPath, "utf-8");
  const patched = injectVariablesIntoHtml(srcHtml, varsObj, durationSec);
  const absOut = path.resolve(outFile);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  fs.writeFileSync(absOut, patched, "utf-8");
  return { ok: true, blockId, out: absOut, varsApplied: Object.keys(varsObj || {}) };
}

async function renderViaCli(htmlPath, outMp4, quality = "looks") {
  const absHtml = path.resolve(htmlPath);
  const absOut = path.resolve(outMp4);
  const projDir = path.dirname(absHtml);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });

  const idxPath = path.join(projDir, "index.html");
  let tempCreated = false;
  if (path.basename(absHtml) !== "index.html" && !fs.existsSync(idxPath)) {
    fs.copyFileSync(absHtml, idxPath);
    tempCreated = true;
  }
  const bin = hasBinary("hyperframes") ? "hyperframes" : "npx";
  const args = hasBinary("hyperframes")
    ? ["render", "--quality", quality, "-o", absOut]
    : ["--yes", PINNED_CLI, "render", "--quality", quality, "-o", absOut];
  try {
    const res = spawnSync(bin, args, { cwd: projDir, stdio: "inherit" });
    if (res.status !== 0) {
      throw new Error(`hyperframes CLI exited with code ${res.status}`);
    }
    if (!fs.existsSync(absOut) || fs.statSync(absOut).size === 0) {
      throw new Error(`hyperframes CLI produced empty output: ${absOut}`);
    }
    return { ok: true, mode: "cli", out: absOut };
  } finally {
    if (tempCreated && fs.existsSync(idxPath)) {
      fs.unlinkSync(idxPath);
    }
  }
}

async function renderViaPlaywrightTimelines(htmlPath, outMp4, { width, height, fps, durationSec, varsObj }) {
  let playwright;
  try {
    playwright = await import("playwright-core");
  } catch {
    throw new Error("playwright-core not installed and hyperframes CLI unavailable (zero silent fallback).");
  }
  const absHtml = path.resolve(htmlPath);
  const absOut = path.resolve(outMp4);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  const totalFrames = Math.max(1, Math.round(durationSec * fps));

  const launchOpts = { headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] };
  const chromePath = findChrome();
  if (chromePath) launchOpts.executablePath = chromePath;

  const browser = await playwright.chromium.launch(launchOpts);
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  if (varsObj && Object.keys(varsObj).length > 0) {
    await page.addInitScript((v) => {
      window.__hfVariables = Object.assign({}, window.__hfVariables || {}, v);
    }, varsObj);
  }
  await page.goto(pathToFileURL(absHtml).href, { waitUntil: "networkidle" });
  await page.evaluate(() => {
    const map = window.__timelines || {};
    Object.values(map).forEach((tl) => {
      if (tl && typeof tl.pause === "function") tl.pause(0);
    });
  });

  const ff = spawn(
    "ffmpeg",
    [
      "-y", "-v", "error",
      "-f", "image2pipe", "-vcodec", "png", "-r", String(fps), "-i", "-",
      "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "16",
      "-pix_fmt", "yuv420p", "-movflags", "+faststart",
      absOut,
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );

  try {
    for (let f = 0; f < totalFrames; f += 1) {
      const t = f / fps;
      await page.evaluate((sec) => {
        const map = window.__timelines || {};
        Object.values(map).forEach((tl) => {
          if (tl && typeof tl.seek === "function") tl.seek(sec, false);
        });
      }, t);
      const buf = await page.screenshot({ type: "png" });
      ff.stdin.write(buf);
    }
    ff.stdin.end();
    await new Promise((resolve, reject) => {
      ff.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
    });
    return { ok: true, mode: "playwright-timelines", frames: totalFrames, out: absOut };
  } finally {
    await browser.close();
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.probe) {
    console.log(JSON.stringify(probeHyperFrames(), null, 2));
    return;
  }
  if (args["list-blocks"]) {
    console.log(JSON.stringify(listVendoredBlocks(), null, 2));
    return;
  }
  const varsObj = args["vars-json"]
    ? JSON.parse(fs.existsSync(String(args["vars-json"])) ? fs.readFileSync(String(args["vars-json"]), "utf-8") : String(args["vars-json"]))
    : {};

  if (args.scaffold) {
    if (!args.out) throw new Error("--scaffold requires --out <path/to/shot.html>");
    const res = scaffoldBlock(String(args.scaffold), String(args.out), varsObj, args.duration ? Number(args.duration) : null);
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (!args.html || !args.out) {
    console.error("Usage: hyperframes_runner.mjs --probe | --list-blocks | --scaffold <id> --out <htmlPath> | --html <htmlPath> --out <mp4>");
    process.exit(2);
  }
  const htmlPath = String(args.html);
  if (!fs.existsSync(htmlPath)) {
    throw new Error(`HyperFrames HTML source_file missing: ${htmlPath} (zero silent fallback).`);
  }

  const useCli = Boolean(args["cli-mode"]) || process.env.HYPERFRAMES_USE_CLI === "1" || hasBinary("hyperframes");
  if (useCli) {
    const res = await renderViaCli(htmlPath, String(args.out), String(args.quality || "looks"));
    console.log(JSON.stringify(res));
    return;
  }
  const res = await renderViaPlaywrightTimelines(htmlPath, String(args.out), {
    width: Number(args.width || 1080),
    height: Number(args.height || 1920),
    fps: Number(args.fps || 30),
    durationSec: Number(args.duration || 4.0),
    varsObj,
  });
  console.log(JSON.stringify(res));
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
