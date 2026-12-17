#!/usr/bin/env node
/**
 * doc-engine-v9 · pipeline/readcheck_v9.mjs
 * Dual-Aspect Pre-Render Visual & Layout QA Gate (`16:9` MasterV9 + `9:16` ShortsV9)
 * Inspired by `doorlessai/explainer-video` `readcheck.mjs`, adapted to Remotion CLI.
 *
 * Usage:
 *   node pipeline/readcheck_v9.mjs episodes/<slug>/episode.v9.json --aspect both
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

function getOpt(args, flag, def = null) {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : def;
}

function analyzeAspectFrames(framePaths, isPortrait) {
  const py = `
import json, sys
import numpy as np
from PIL import Image

paths = sys.argv[1:-1]
is_portrait = sys.argv[-1] == "1"
arrs = [np.asarray(Image.open(p).convert("RGB"), dtype=np.float32) for p in paths]
grays = [a.mean(axis=2) for a in arrs]
stds = [float(g.std()) for g in grays]
diffs = [float(np.abs(grays[i+1] - grays[i]).mean()) for i in range(len(grays) - 1)] if len(grays) > 1 else [10.0]

# Edge-border saturation/clip check & 9:16 bottom 260px safe-zone check
bottom_clear_ok = True
if is_portrait and arrs:
    for a in arrs:
        h, w, _ = a.shape
        # Bottom 260px of 1920px height (~13.5%) should mostly match background luminance (no crowded bright cards)
        zone = a[int(h * (1.0 - 260.0 / 1920.0)):, :, :]
        # High-contrast UI collisions inside Shorts bottom chrome zone show high edge-gradient std
        if float(zone.std()) > 52.0:
            bottom_clear_ok = False

print(json.dumps({
    "minPixelStd": round(min(stds) if stds else 0.0, 2),
    "maxMotionDiff": round(max(diffs) if diffs else 0.0, 2),
    "bottomClearOk": bottom_clear_ok,
}))
`;
  const out = execFileSync("python3", ["-c", py, ...framePaths, isPortrait ? "1" : "0"], {
    encoding: "utf-8",
  });
  return JSON.parse(out.trim());
}

function main() {
  const args = process.argv.slice(2);
  if (!args.length || args.includes("--help")) {
    console.log("Usage: node pipeline/readcheck_v9.mjs <episode.v9.json> [--aspect 16:9|9:16|both] [--out report.json]");
    process.exit(0);
  }

  const epPath = path.resolve(args[0]);
  if (!fs.existsSync(epPath)) {
    console.error(`Missing episode file: ${epPath}`);
    process.exit(1);
  }
  const ep = JSON.parse(fs.readFileSync(epPath, "utf-8"));
  const epDir = path.dirname(epPath);
  const rigPath = path.join(epDir, "audio", "vo_rig_track.json");
  const voRig = fs.existsSync(rigPath) ? JSON.parse(fs.readFileSync(rigPath, "utf-8")) : null;

  const aspectOpt = getOpt(args, "--aspect", "both");
  const outReport = getOpt(args, "--out", path.join(epDir, "readcheck_report.json"));
  const glFlag = process.env.V9_GL_RENDERER || "--gl=swangle";

  const fps = Number(ep.fps || 30);
  const totalFrames = Math.max(
    30,
    (ep.beats || []).reduce((acc, b) => acc + Math.max(15, Math.round(Number(b.durationSec || 2) * fps)), 0)
  );
  const sampleFrames = [
    Math.min(18, totalFrames - 1),
    Math.floor(totalFrames * 0.35),
    Math.floor(totalFrames * 0.68),
    Math.max(0, totalFrames - 12),
  ];

  const comps =
    aspectOpt === "9:16"
      ? [{ aspect: "9:16", compId: "ShortsV9-9x16", portrait: true }]
      : aspectOpt === "16:9"
        ? [{ aspect: "16:9", compId: "MasterV9-16x9", portrait: false }]
        : [
            { aspect: "16:9", compId: "MasterV9-16x9", portrait: false },
            { aspect: "9:16", compId: "ShortsV9-9x16", portrait: true },
          ];

  const tmpDir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "v9-readcheck-"));
  const propsPath = path.join(tmpDir, "props.json");
  fs.writeFileSync(propsPath, JSON.stringify({ episode: ep, voRig }));

  const report = { episode: ep.slug || path.basename(epDir), passed: true, aspects: {} };

  try {
    for (const c of comps) {
      const imgs = [];
      const issues = [];
      for (const f of sampleFrames) {
        const outPng = path.join(tmpDir, `${c.compId}_f${f}.png`);
        execFileSync(
          "npx",
          ["remotion", "still", "src/index.ts", c.compId, outPng, `--props=${propsPath}`, `--frame=${f}`, glFlag],
          { cwd: ROOT_DIR, stdio: "pipe" }
        );
        imgs.push(outPng);
      }
      const metrics = analyzeAspectFrames(imgs, c.portrait);
      if (metrics.minPixelStd < 4.5) {
        issues.push(`[${c.aspect}] Blank/uniform still detected (minPixelStd=${metrics.minPixelStd} < 4.5)`);
      }
      if (metrics.maxMotionDiff < 1.2) {
        issues.push(`[${c.aspect}] Frozen frames across samples (maxMotionDiff=${metrics.maxMotionDiff} < 1.2)`);
      }
      if (c.portrait && !metrics.bottomClearOk) {
        issues.push(`[${c.aspect}] Shorts bottom 260px safe-zone appears visually crowded`);
      }
      const ok = issues.length === 0;
      if (!ok) report.passed = false;
      report.aspects[c.aspect] = { compId: c.compId, passed: ok, ...metrics, issues };
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  fs.writeFileSync(outReport, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.passed ? 0 : 1);
}

main();
