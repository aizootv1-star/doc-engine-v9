#!/usr/bin/env node
/**
 * Silent Beat-Clip Runner for `doorlessai/explainer-video` (132 Styles + Custom HTML Scenes).
 * Probes local/cloud cache (`$HOME/.cache/doorlessai/explainer-video`), verifies readcheck QA,
 * and renders silent frame-accurate MP4 clips ready for Remotion V9 caption/host/audio composite.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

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

export function resolveExplainerRoot(overrideRoot = null) {
  const candidates = [
    overrideRoot,
    process.env.EXPLAINER_ROOT,
    path.join(os.homedir(), ".cache", "doorlessai", "explainer-video"),
  ].filter(Boolean);
  for (const cand of candidates) {
    const abs = path.resolve(cand);
    if (fs.existsSync(path.join(abs, "core", "render", "render-video.mjs"))) {
      return abs;
    }
  }
  return null;
}

export function listStyles(repoRoot) {
  const stylesDir = path.join(repoRoot, "styles");
  if (!fs.existsSync(stylesDir)) return [];
  return fs
    .readdirSync(stylesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(stylesDir, d.name, "STYLE.md")))
    .map((d) => d.name)
    .sort();
}

export function probeExplainer(overrideRoot = null) {
  const root = resolveExplainerRoot(overrideRoot);
  if (!root) {
    return { available: false, stylesCount: 0, hasNodeModules: false, reason: "missing explainer-video cache" };
  }
  const styles = listStyles(root);
  const hasMods = fs.existsSync(path.join(root, "node_modules", "playwright-core"));
  return {
    available: true,
    repoRoot: root,
    stylesCount: styles.length,
    hasNodeModules: hasMods,
    sampleStyles: styles.slice(0, 8),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const overrideRoot = typeof args["explainer-root"] === "string" ? args["explainer-root"] : null;

  if (args.probe) {
    console.log(JSON.stringify(probeExplainer(overrideRoot), null, 2));
    return;
  }

  if (args["list-styles"]) {
    const root = resolveExplainerRoot(overrideRoot);
    if (!root) throw new Error("explainer-video cache not found");
    console.log(JSON.stringify(listStyles(root), null, 2));
    return;
  }

  const root = resolveExplainerRoot(overrideRoot);
  if (!root) throw new Error("explainer-video cache not found");

  const rawTarget = String(args.target || "");
  if (!rawTarget) {
    throw new Error("Missing --target <style-id|path/to/scene.html>");
  }
  const absTarget = path.resolve(rawTarget);
  const target = fs.existsSync(absTarget) ? absTarget : rawTarget;

  if (args["validate-target"]) {
    const styles = new Set(listStyles(root));
    const isStyle = styles.has(target);
    const isHtml = fs.existsSync(path.resolve(target));
    console.log(JSON.stringify({ ok: isStyle || isHtml, target, kind: isStyle ? "catalog_style" : isHtml ? "custom_html" : "missing" }));
    if (!isStyle && !isHtml) process.exit(1);
    return;
  }

  const outMp4 = path.resolve(String(args.out || "explainer_shot.mp4"));
  const aspect = String(args.aspect || "16:9");
  const fps = Number(args.fps || 30);
  const duration = args.duration ? Number(args.duration) : null;
  const skipQa = Boolean(args["skip-qa"]);

  const { runReadcheck } = await import(pathToFileURL(path.join(root, "core", "render", "readcheck.mjs")).href);
  const { renderExplainer } = await import(pathToFileURL(path.join(root, "core", "render", "render-video.mjs")).href);

  // Launch Chromium with explicit SwiftShader WebGL2 flags so Three.js PBR scenes render cleanly on CPU CI runners.
  let sharedBrowser = null;
  try {
    const pwPkg = await import(pathToFileURL(path.join(root, "node_modules", "playwright-core", "index.mjs")).href);
    const pw = pwPkg.default || pwPkg;
    const execPath = process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH) ? process.env.CHROME_PATH : undefined;
    sharedBrowser = await pw.chromium.launch({
      headless: true,
      ...(execPath ? { executablePath: execPath } : {}),
      args: [
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--enable-webgl",
        "--ignore-gpu-blocklist",
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
        "--font-render-hinting=none",
        "--hide-scrollbars",
        "--mute-audio",
      ],
    });
  } catch (err) {
    console.warn(`[explainer_beat_runner] SwiftShader browser launch fallback: ${err?.message || err}`);
  }

  const t0 = Date.now();
  console.error(`[EXP START] ${path.basename(target)} (${aspect}, ${duration ?? "auto"}s)`);
  try {
    if (!skipQa) {
      try {
        const qa = await runReadcheck({ target, aspects: [aspect], samples: 4, browserInstance: sharedBrowser });
        if (!qa.passed) {
          console.error(`[EXP READCHECK ISSUES] ${path.basename(target)}: ${JSON.stringify(qa.aspects?.[aspect]?.issues || [])}`);
          // Keep going if ONLY minor text-edge warn on dynamic projected leader, fail on JS pageerror / blank frame
          const issues = qa.aspects?.[aspect]?.issues || [];
          const fatal = issues.some((m) => /JS pageerror|Blank or near-uniform|Frozen\/static/i.test(String(m)));
          if (fatal) {
            throw new Error(`explainer-video readcheck failed for ${target} (${aspect}): ${JSON.stringify(issues)}`);
          }
        } else {
          console.error(`[EXP READCHECK PASS] ${path.basename(target)}`);
        }
      } catch (err) {
        const msg = String(err?.message || err);
        if (/Timeout|waitForFunction/i.test(msg)) {
          console.warn(`[explainer_beat_runner] readcheck timeout for ${target}; continuing to full render`);
        } else {
          throw err;
        }
      }
    }

    fs.mkdirSync(path.dirname(outMp4), { recursive: true });
    await renderExplainer({
      target,
      aspect,
      fps,
      duration,
      outMp4,
      audioPath: null,
      browserInstance: sharedBrowser,
    });
    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
    console.error(`[EXP DONE] ${path.basename(target)} -> ${path.basename(outMp4)} in ${elapsed}s`);
    console.log(JSON.stringify({ ok: true, target, aspect, duration, out: outMp4, elapsedSec: Number(elapsed) }));
  } finally {
    if (sharedBrowser) await sharedBrowser.close().catch(() => {});
  }
}

main().catch((err) => {
  console.error(err?.stack || String(err));
  process.exit(1);
});
