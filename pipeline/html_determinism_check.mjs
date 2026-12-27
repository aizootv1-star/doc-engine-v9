#!/usr/bin/env node
/**
 * Clean-room single-browser HTML scene determinism checker (L068).
 *
 * Uses ONE Playwright browser (low RAM, never 3 parallel Chrome instances) to verify
 * that seeking out of order yields byte-identical PNG output to jumping straight to `t`
 * on a fresh page load. Compatible with Cloud x64 / Colab where `playwright-core`
 * is installed; exits 2 (`SKIP_HOST_DEP`) when Playwright is absent (e.g. Termux).
 *
 * Contract: scene exposes `window.STUDIO = { width, height, fps, duration, ready, seek(t) }`
 * or pass custom `--ready-expr` / `--seek-expr` for Three.js beat HTMLs.
 *
 * Usage:
 *   node pipeline/html_determinism_check.mjs path/to/scene.html [--fractions 0.23,0.61,0.87]
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

function parseArgs(argv) {
  const opts = {
    scene: "",
    fractions: [0.23, 0.61, 0.87],
    readyExpr: "Boolean(window.STUDIO && window.STUDIO.ready)",
    metaExpr: "({ width: window.STUDIO.width, height: window.STUDIO.height, fps: window.STUDIO.fps, duration: window.STUDIO.duration })",
    seekFn: "t => window.STUDIO.seek(t)",
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--fractions" && argv[i + 1]) {
      opts.fractions = argv[++i].split(",").map(Number).filter((n) => Number.isFinite(n) && n >= 0 && n <= 1);
    } else if (a === "--ready-expr" && argv[i + 1]) {
      opts.readyExpr = argv[++i];
    } else if (a === "--meta-expr" && argv[i + 1]) {
      opts.metaExpr = argv[++i];
    } else if (a === "--seek-fn" && argv[i + 1]) {
      opts.seekFn = argv[++i];
    } else if (a === "--json") {
      opts.json = true;
    } else if (!a.startsWith("-") && !opts.scene) {
      opts.scene = a;
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.scene) {
    console.error("Usage: node pipeline/html_determinism_check.mjs <scene.html> [--fractions 0.23,0.61,0.87] [--json]");
    process.exit(1);
  }
  const absScene = path.resolve(opts.scene);
  if (!fs.existsSync(absScene)) {
    console.error(`Scene not found: ${absScene}`);
    process.exit(1);
  }

  let playwright;
  try {
    playwright = await import("playwright-core");
  } catch {
    const msg = { status: "SKIP_HOST_DEP", detail: "playwright-core not installed on this host (runs on Cloud x64 / Colab)" };
    console.log(opts.json ? JSON.stringify(msg) : `[SKIP_HOST_DEP] ${msg.detail}`);
    process.exit(2);
  }

  const sceneUrl = absScene.startsWith("http://") || absScene.startsWith("https://")
    ? absScene
    : pathToFileURL(absScene).href;

  const executablePath = process.env.CHROME || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await playwright.chromium.launch({
    headless: true,
    executablePath,
    args: ["--no-sandbox", "--allow-file-access-from-files", "--disable-dev-shm-usage"],
  });

  const mismatches = [];
  const checked = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1080, height: 1920 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);

    await page.goto(sceneUrl, { waitUntil: "load" });
    await page.waitForFunction(opts.readyExpr);
    const meta = await page.evaluate(opts.metaExpr);
    if (!meta || !meta.width || !meta.height || !meta.fps || !meta.duration) {
      throw new Error(`Invalid scene metadata: ${JSON.stringify(meta)}`);
    }
    await page.setViewportSize({ width: Math.round(meta.width), height: Math.round(meta.height) });

    // Pass 1: single page visits reverse/other timestamps before each target `t`.
    const seek = new Function("t", `return (${opts.seekFn})(t);`);
    const outOfOrder = new Map();
    for (const k of opts.fractions) {
      const t = Math.round(meta.duration * meta.fps * k) / meta.fps;
      const decoy = meta.duration * (1 - k);
      await page.evaluate(seek, decoy);
      await page.evaluate(seek, t);
      outOfOrder.set(t, await page.screenshot({ type: "png" }));
    }

    // Pass 2: fresh reload per target `t` (direct jump with clean state).
    for (const [t, refPng] of outOfOrder.entries()) {
      await page.goto("about:blank");
      await page.goto(sceneUrl, { waitUntil: "load" });
      await page.waitForFunction(opts.readyExpr);
      await page.setViewportSize({ width: Math.round(meta.width), height: Math.round(meta.height) });
      await page.evaluate(seek, t);
      const directPng = await page.screenshot({ type: "png" });
      const equal = refPng.equals(directPng);
      checked.push({ t, equal });
      if (!equal) mismatches.push(t);
    }

    const report = {
      gate: "HTML-DETERMINISM",
      scene: absScene,
      passed: mismatches.length === 0,
      checked,
      mismatches,
    };
    console.log(opts.json ? JSON.stringify(report, null, 2) : `${report.passed ? "PASS" : "FAIL"} HTML-DETERMINISM checked=${checked.length} mismatches=${mismatches.join(",") || "none"}`);
    if (!report.passed) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("HTML-DETERMINISM ERROR:", err?.message || err);
  process.exit(1);
});
