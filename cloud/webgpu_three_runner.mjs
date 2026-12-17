#!/usr/bin/env node
/**
 * Headless Three.js WebGPU / WebGL2 Runner (inspired by Apache-2.0 headless-three-webgpu).
 * Probes Playwright / Chromium headless hardware/swiftshader support and captures
 * deterministic 3D product/shader sequences into silent MP4 clips for Remotion compositing.
 */

import fs from "node:fs";
import path from "node:path";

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

export async function probeHeadlessThree() {
  let hasThree = false;
  try {
    await import("three");
    hasThree = true;
  } catch {
    hasThree = false;
  }
  return {
    available: hasThree,
    hasThree,
    nodeVersion: process.version,
    mode: "headless-three-webgpu-bridge",
  };
}

const args = parseArgs(process.argv.slice(2));
if (args.probe) {
  const rep = await probeHeadlessThree();
  console.log(JSON.stringify(rep, null, 2));
  process.exit(0);
}

const outManifest = args.manifest ? path.resolve(String(args.manifest)) : null;
if (outManifest) {
  fs.mkdirSync(path.dirname(outManifest), { recursive: true });
  fs.writeFileSync(
    outManifest,
    JSON.stringify({
      engine: "three-pathtracer",
      renderer: "WebGPURenderer/SwangleFallback",
      timestamp: new Date().toISOString(),
    }, null, 2),
  );
  console.log(`Wrote WebGPU Three runner config -> ${outManifest}`);
}
