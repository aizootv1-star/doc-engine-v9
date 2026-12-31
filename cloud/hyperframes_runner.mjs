#!/usr/bin/env node
/**
 * First-Class HyperFrames HTML/GSAP Engine Runner (`cloud/hyperframes_runner.mjs`).
 *
 * Bridges Apache-2.0 `heygen-com/hyperframes` (`hyperframes@0.10.74` CLI on Cloud x64 +
 * 29 curated vendored blocks in `vendor/hyperframes_motion/blocks/`) into `doc-engine-v9`
 * for BOTH `shorts_9x16` (1080x1920) AND `long_16x9` (1920x1080) cohesive hybrid films:
 *   --probe                                Truthful check of CLI, Node >=22.19, Chrome, local GSAP, ready blocks
 *   --list-blocks [--ready-only]           List all blocks with honest `ready`, `hasTimeline`, `missingAssets`, `slot`
 *   --scaffold <blockId> --out <htmlPath>  Copy block -> episode engine_shots/, rewrite local GSAP, inject vars + theme
 *   --html <htmlPath> --out <mp4>          Render via `hyperframes@0.10.74` CLI or deterministic Playwright
 *                                          `window.__timelines` capture -> strict Rec.709 `bt709 tv` + `SAR 1:1` MP4!
 *   --verify-mp4 <mp4>                     Verify width/height/fps/pix_fmt/colorspace/SAR via ffprobe
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const HF_VENDOR = path.join(PROJECT_ROOT, "vendor", "hyperframes_motion");
const BLOCKS_DIR = path.join(HF_VENDOR, "blocks");
const LOCAL_GSAP = path.join(HF_VENDOR, "lib", "gsap-3.14.2.min.js");
const SKILLRY_VENDOR = path.join(PROJECT_ROOT, "vendor", "skillry_motion_mit");
const SKILLRY_CREATE_MJS = path.join(SKILLRY_VENDOR, "scripts", "create.mjs");
const SKILLRY_CATALOG_JSON = path.join(SKILLRY_VENDOR, "references", "catalog-20.json");
const DEPT_CFG_PATH = path.join(PROJECT_ROOT, "config", "ENGINE_DEPARTMENTS.json");
const PINNED_CLI = "hyperframes@0.10.74";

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

function loadDepartments() {
  if (!fs.existsSync(DEPT_CFG_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(DEPT_CFG_PATH, "utf-8"));
  } catch {
    return {};
  }
}

function buildBlockToSlotMap(deptCfg) {
  const map = {};
  const catalog = deptCfg?.departments?.hyperframes?.slotCatalog || {};
  for (const [slot, info] of Object.entries(catalog)) {
    for (const bid of info.blocks || []) map[bid] = slot;
  }
  return map;
}

function inspectBlockAssets(dir, htmlText, hasLocalGsap) {
  const refs = [];
  const patterns = [
    /(?:src|href)="((?!https?:\/\/|data:|#|file:\/\/)[^"]+)"/g,
    /url\(["']?((?!https?:\/\/|data:|#|file:\/\/)[^"')]+)["']?\)/g,
    /(?:loader\.load|assetUrl)\(["']((?!https?:\/\/|data:|#|file:\/\/)[^"']+)["']/g,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(htmlText)) !== null) {
      const rel = m[1].split("?")[0].trim();
      if (!rel || rel.includes("${") || rel.includes("+")) continue;
      refs.push(rel);
    }
  }
  const frostBase = htmlText.match(/window\.__frostAssetBase\s*\|\|\s*"([^"]+)"/);
  if (frostBase) {
    refs.push(`${frostBase[1]}fonts/Geist-Bold.ttf`);
  }
  const missing = [];
  for (const rel of refs) {
    const base = path.basename(rel);
    if (base === "gsap-3.14.2.min.js" && hasLocalGsap) continue;
    if (!fs.existsSync(path.resolve(dir, rel))) missing.push(rel);
  }
  return [...new Set(missing)];
}

export function listVendoredBlocks(blocksDir = BLOCKS_DIR) {
  if (!fs.existsSync(blocksDir)) return [];
  const deptCfg = loadDepartments();
  const slotMap = buildBlockToSlotMap(deptCfg);
  const hasLocalGsap = fs.existsSync(LOCAL_GSAP);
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
        // keep folder metadata
      }
    }
    const htmlPath = htmls.length ? path.join(dir, htmls[0]) : null;
    const htmlText = htmlPath ? fs.readFileSync(htmlPath, "utf-8") : "";
    const hasTimeline = htmlText.includes("__timelines");
    const requiresWebGpu = /\bdata-requires-webgpu\b/.test(htmlText);
    const noTimeline = /\bdata-no-timeline\b/.test(htmlText);
    const usesWebGpuShader = requiresWebGpu && noTimeline && /\bdata-shader=/.test(htmlText);
    const missingAssets = htmlPath ? inspectBlockAssets(dir, htmlText, hasLocalGsap) : ["missing html"];
    rows.push({
      id: name,
      title,
      source: "hyperframes-apache2",
      slot: slotMap[name] || "general",
      hasTimeline,
      requiresWebGpu,
      noTimeline,
      usesWebGpuShader,
      missingAssets,
      ready: Boolean(htmlPath) && (hasTimeline || usesWebGpuShader) && missingAssets.length === 0,
      formatSupport: ["shorts_9x16", "long_16x9"],
      description,
      htmlPath,
    });
  }
  return rows;
}

export function listSkillryBlocks() {
  if (!fs.existsSync(SKILLRY_CATALOG_JSON) || !fs.existsSync(SKILLRY_CREATE_MJS)) return [];
  const deptCfg = loadDepartments();
  const slotMap = buildBlockToSlotMap(deptCfg);
  const raw = JSON.parse(fs.readFileSync(SKILLRY_CATALOG_JSON, "utf-8"));
  const rows = [];
  for (const entry of Array.isArray(raw) ? raw : []) {
    const it = (entry.items || [])[0];
    if (!it || !it.slug) continue;
    const shape = it.shape || {};
    const needsPresenter = Boolean(it.needs_presenter);
    const requiredImages = Array.isArray(shape.requiredImages) ? shape.requiredImages : [];
    const standaloneReady = !needsPresenter && requiredImages.length === 0;
    const effectFile = path.join(SKILLRY_VENDOR, "scripts", "effects", `${it.slug}.mjs`);
    rows.push({
      id: it.slug,
      title: it.name || it.slug,
      source: "skillry-mit",
      slot: slotMap[it.slug] || it.cat || "general",
      hasTimeline: true,
      requiresWebGpu: false,
      noTimeline: false,
      usesWebGpuShader: false,
      needsPresenter,
      requiredImages,
      manualOnly: !standaloneReady,
      requiresCustomData: true,
      missingAssets: fs.existsSync(effectFile) ? [] : [`scripts/effects/${it.slug}.mjs`],
      ready: fs.existsSync(effectFile) && standaloneReady,
      formatSupport: ["shorts_9x16", "long_16x9"],
      description: String(it.desc || "").slice(0, 140),
      defaultStyle: it.default_style || "pitch-neon-lime",
      beats: it.beats || [],
      requires: shape.requires || [],
    });
  }
  return rows.sort((a, b) => a.id.localeCompare(b.id));
}

export function buildThemeStyleTag(themeObj = {}) {
  const bg = themeObj.carbonBg || themeObj.bg || "#080A0E";
  const sheet = themeObj.sheet || "#111215";
  const accent = themeObj.accent || "#FACC15";
  const danger = themeObj.danger || "#C8321A";
  const ink = themeObj.ink || "#F8FAFC";
  const safeTop = Number(themeObj.safeTopPx ?? 164);
  const safeBottom = Number(themeObj.safeBottomPx ?? 260);
  const fontDisp = themeObj.fontDisplay || "Anton, 'Noto Sans Devanagari', sans-serif";
  const fontBody = themeObj.fontBody || "'Noto Sans Devanagari', Inter, system-ui, sans-serif";
  const cardRadius = Number(themeObj.prismaBevelRadiusPx ?? 14);
  const rimBorder = themeObj.prismaRimBorderDark || "1px solid rgba(255, 255, 255, 0.14)";
  const rimShadow =
    themeObj.prismaRimShadow ||
    "0 1px 2px rgba(0,0,0,0.28), 0 8px 20px rgba(0,0,0,0.26), 0 22px 48px rgba(0,0,0,0.30)";
  const prismaTone = themeObj.prismaToneCurve || "agx_punchy";
  const prismaGlare = Number(themeObj.prismaGlareStrength ?? 0.06);
  return `<style id="v9-shared-theme">
  :root {
    --hf-bg: ${bg};
    --hf-sheet: ${sheet};
    --hf-accent: ${accent};
    --hf-danger: ${danger};
    --hf-ink: ${ink};
    --hf-safe-top: ${safeTop}px;
    --hf-safe-bottom: ${safeBottom}px;
    --hf-font-display: ${fontDisp};
    --hf-font-body: ${fontBody};
    /* L061+L063 Prisma Realism Tokens: beveled inner specular rim + 3-layer directional shadow, zero milky veil */
    --v9-card-radius: ${cardRadius}px;
    --v9-rim-border: ${rimBorder};
    --v9-shadow-key: ${rimShadow}, inset 0 1px 0 rgba(255, 255, 255, 0.22);
    --v9-prisma-tone-curve: ${prismaTone};
    --v9-prisma-glare: ${prismaGlare};
    --v9-paper-grain-opacity: 0.015;
    --v9-ease-cinema: cubic-bezier(0.16, 1, 0.3, 1);
  }
  html, body, #root { background-color: var(--hf-bg); margin: 0; }
  :lang(hi), .devanagari { letter-spacing: 0 !important; text-transform: none !important; line-height: 1.38; }
</style>`;
}

function rebaseOneRef(rawRef, srcDir, outDir, trailingSlash = false) {
  if (!rawRef || /^(?:https?:\/\/|data:|#|file:\/\/)/.test(rawRef) || rawRef.includes("${") || rawRef.includes("+")) {
    return null;
  }
  const qIdx = rawRef.indexOf("?");
  const cleanRef = qIdx >= 0 ? rawRef.slice(0, qIdx) : rawRef;
  const suffix = qIdx >= 0 ? rawRef.slice(qIdx) : "";
  const absTarget = path.resolve(srcDir, cleanRef);
  if (!fs.existsSync(absTarget)) return null;
  let rel = path.relative(outDir, absTarget).split(path.sep).join("/");
  if (trailingSlash && !rel.endsWith("/")) rel += "/";
  return `${rel}${suffix}`;
}

function rebaseRelativeAssetRefs(html, srcDir, outHtmlPath) {
  if (!srcDir || !outHtmlPath) return { html, count: 0 };
  const outDir = path.dirname(path.resolve(outHtmlPath));
  let count = 0;
  let out = html;
  const bump = (re, replacer) => {
    out = out.replace(re, (...args) => {
      const next = replacer(...args);
      if (next !== args[0]) count += 1;
      return next;
    });
  };
  bump(/((?:src|href)=")((?!https?:\/\/|data:|#|file:\/\/)[^"]+)(")/g, (full, pfx, ref, sfx) => {
    const next = rebaseOneRef(ref, srcDir, outDir);
    return next ? `${pfx}${next}${sfx}` : full;
  });
  bump(/(url\(["']?)((?!https?:\/\/|data:|#|file:\/\/)[^"')]+)(["']?\))/g, (full, pfx, ref, sfx) => {
    const next = rebaseOneRef(ref, srcDir, outDir);
    return next ? `${pfx}${next}${sfx}` : full;
  });
  bump(/((?:loader\.load|assetUrl)\(["'])((?!https?:\/\/|data:|#|file:\/\/)[^"']+)(["'])/g, (full, pfx, ref, sfx) => {
    const next = rebaseOneRef(ref, srcDir, outDir);
    return next ? `${pfx}${next}${sfx}` : full;
  });
  bump(/(window\.__frostAssetBase\s*\|\|\s*")([^"]+)(")/g, (full, pfx, ref, sfx) => {
    const next = rebaseOneRef(ref, srcDir, outDir, true);
    return next ? `${pfx}${next}${sfx}` : full;
  });
  return { html: out, count };
}

export function injectVariablesIntoHtml(
  html,
  varsObj = {},
  durationSec = null,
  themeObj = null,
  outHtmlPath = null,
  srcDir = null,
) {
  let out = html;
  if (durationSec != null && Number.isFinite(durationSec) && durationSec > 0) {
    out = out.replace(/data-duration="[^"]*"/, `data-duration="${Number(durationSec).toFixed(2)}"`);
  }
  // Rebase ALL existing local block assets (scripts, GLBs, fonts, HDR, matcap, icons, audio_mit) relative to outHtmlPath
  if (srcDir && outHtmlPath) {
    out = rebaseRelativeAssetRefs(out, srcDir, outHtmlPath).html;
  }
  // Rewrite local or CDN gsap-3.14.2.min.js to shared offline vendor copy when available!
  if (fs.existsSync(LOCAL_GSAP)) {
    const gsapRef = outHtmlPath
      ? path.relative(path.dirname(path.resolve(outHtmlPath)), LOCAL_GSAP).split(path.sep).join("/")
      : pathToFileURL(LOCAL_GSAP).href;
    out = out.replace(
      /(?:src="assets\/gsap-3\.14\.2\.min\.js"|src="https:\/\/cdn\.jsdelivr\.net\/npm\/gsap@3\.14\.2\/dist\/gsap\.min\.js")/g,
      `src="${gsapRef}"`,
    );
  }
  const headInjects = [];
  if (themeObj && Object.keys(themeObj).length > 0) {
    headInjects.push(buildThemeStyleTag(themeObj));
  }
  if (varsObj && Object.keys(varsObj).length > 0) {
    headInjects.push(
      `<script>window.__hfVariables = Object.assign({}, window.__hfVariables || {}, ${JSON.stringify(varsObj)});</script>`,
    );
  }
  if (headInjects.length > 0) {
    const block = `\n    ${headInjects.join("\n    ")}`;
    out = out.includes("<head>") ? out.replace("<head>", `<head>${block}`) : `${block}\n${out}`;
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
  const readyBlocks = blocks.filter((b) => b.ready);
  const webGpuBlocks = blocks.filter((b) => b.requiresWebGpu);
  const skillryBlocks = listSkillryBlocks();
  const skillryStandalone = skillryBlocks.filter((b) => b.ready);
  const skillryPresenter = skillryBlocks.filter((b) => b.needsPresenter);
  const skillryImageReq = skillryBlocks.filter((b) => !b.needsPresenter && b.requiredImages.length > 0);
  const cpuHfReady = readyBlocks.filter((b) => !b.requiresWebGpu).length;
  return {
    mode: "hyperframes-html-engine",
    pinnedCli: PINNED_CLI,
    nodeVersion: process.versions.node,
    nodeCliCompatible: nodeOk,
    cliInPath,
    ffmpegOk,
    chromiumFound: Boolean(chromePath),
    localGsapAvailable: fs.existsSync(LOCAL_GSAP),
    blocksCount: blocks.length,
    readyBlocksCount: readyBlocks.length,
    incompleteBlocksCount: blocks.length - readyBlocks.length,
    webGpuBlocksCount: webGpuBlocks.length,
    webGpuBlocks: webGpuBlocks.map((b) => b.id),
    skillryShotsCount: skillryBlocks.length,
    skillryStandaloneReadyCount: skillryStandalone.length,
    skillryPresenterCount: skillryPresenter.length,
    skillryImageRequiredCount: skillryImageReq.length,
    totalCatalogBlocks: blocks.length + skillryBlocks.length,
    totalAutoRoutableBlocks: cpuHfReady + skillryStandalone.length,
    formatSupport: ["shorts_9x16", "long_16x9"],
    requiresCustomSource: true,
    available: cliInPath || (Boolean(chromePath) && ffmpegOk),
  };
}

function scaffoldSkillryBlock(blockId, outFile, varsObj, durationSec, themeObj, opts = {}) {
  const skillry = listSkillryBlocks();
  const hit = skillry.find((b) => b.id === blockId);
  if (!hit) return null;
  if (hit.needsPresenter && !opts.media) {
    throw new Error(`Skillry block '${blockId}' requires presenter footage (--media <speaker.mp4>). Zero silent blank presenter fallback.`);
  }
  if (hit.requiredImages.length > 0 && !opts.imagesJson) {
    throw new Error(`Skillry block '${blockId}' requires image slots (${hit.requiredImages.join(", ")}) via --images-json <file.json>. Zero silent missing image fallback.`);
  }
  const absOutFile = path.resolve(outFile);
  const outDir = absOutFile.endsWith(".html") ? path.dirname(absOutFile) : absOutFile;
  const targetHtml = absOutFile.endsWith(".html") ? absOutFile : path.join(outDir, "index.html");
  const w = Number(themeObj?.width || 1080);
  const h = Number(themeObj?.height || 1920);
  const aspect = opts.aspect || (w >= h ? "16:9" : "9:16");
  const resolution = opts.resolution || (Math.max(w, h) >= 2560 ? "4k" : "1080p");
  const style = opts.style || hit.defaultStyle || "pitch-neon-lime";

  const cliArgs = [
    SKILLRY_CREATE_MJS,
    "--skill", blockId,
    "--out", outDir,
    "--aspect", aspect,
    "--resolution", resolution,
    "--style", style,
  ];
  if (durationSec != null && Number.isFinite(durationSec) && durationSec > 0) {
    cliArgs.push("--duration", String(Number(durationSec).toFixed(2)));
  }
  let tmpDataPath = null;
  try {
    const hasCustomData = Boolean(opts.dataJson) || Boolean(varsObj && Object.keys(varsObj).length > 0);
    if (opts.dataJson) {
      if (fs.existsSync(String(opts.dataJson))) {
        cliArgs.push("--data", path.resolve(String(opts.dataJson)));
      } else {
        tmpDataPath = path.join(os.tmpdir(), `sk_data_${process.pid}_${Date.now()}.json`);
        fs.writeFileSync(tmpDataPath, String(opts.dataJson), "utf-8");
        cliArgs.push("--data", tmpDataPath);
      }
    } else if (varsObj && Object.keys(varsObj).length > 0) {
      tmpDataPath = path.join(os.tmpdir(), `sk_vars_${process.pid}_${Date.now()}.json`);
      fs.writeFileSync(tmpDataPath, JSON.stringify(varsObj), "utf-8");
      cliArgs.push("--data", tmpDataPath);
    }
    if (opts.imagesJson) cliArgs.push("--images", path.resolve(String(opts.imagesJson)));
    if (opts.media) cliArgs.push("--media", path.resolve(String(opts.media)));
    if (opts.authored) cliArgs.push("--authored");
    const res = spawnSync("node", cliArgs, { encoding: "utf-8" });
    if (res.status !== 0) {
      throw new Error(`Skillry scaffold failed for '${blockId}': ${(res.stderr || res.stdout || "").trim()}`);
    }
    const builtHtml = path.join(outDir, "index.html");
    if (!fs.existsSync(builtHtml)) {
      throw new Error(`Skillry scaffold did not produce ${builtHtml}`);
    }
    let html = fs.readFileSync(builtHtml, "utf-8");
    const headInjects = [];
    if (themeObj && Object.keys(themeObj).length > 0) {
      headInjects.push(buildThemeStyleTag(themeObj));
    }
    if (headInjects.length > 0 && !html.includes('id="v9-shared-theme"')) {
      html = html.includes("</head>") ? html.replace("</head>", `${headInjects.join("\n")}\n</head>`) : `${headInjects.join("\n")}\n${html}`;
    }
    fs.writeFileSync(targetHtml, html, "utf-8");
    const safety = scanHtmlSafety(html);
    return {
      ok: true,
      blockId,
      source: "skillry-mit",
      slot: hit.slot,
      out: targetHtml,
      aspect,
      resolution,
      style,
      localGsapLinked: fs.existsSync(path.join(outDir, "assets", "gsap.min.js")),
      requiresWebGpu: false,
      usesWebGpuShader: false,
      needsPresenter: hit.needsPresenter,
      demoDataWarning: !hasCustomData,
      requiredFields: hit.requires,
      varsApplied: Object.keys(varsObj || {}),
      themeApplied: Boolean(themeObj && Object.keys(themeObj).length > 0),
      externalCdnUrls: safety.externalCdnUrls,
      rawMathRandomHits: safety.rawMathRandomHits,
    };
  } finally {
    if (tmpDataPath && fs.existsSync(tmpDataPath)) fs.unlinkSync(tmpDataPath);
  }
}

function scaffoldBlock(blockId, outFile, varsObj, durationSec, themeObj, opts = {}) {
  if (String(blockId).startsWith("bs-")) {
    const skRes = scaffoldSkillryBlock(blockId, outFile, varsObj, durationSec, themeObj, opts);
    if (skRes) return skRes;
  }
  const blocks = listVendoredBlocks();
  const hit = blocks.find((b) => b.id === blockId);
  if (!hit || !hit.htmlPath) {
    throw new Error(`Unknown vendored HyperFrames block '${blockId}'. Run --list-blocks --include-skillry to see ${blocks.length + listSkillryBlocks().length} options.`);
  }
  if (!hit.ready) {
    throw new Error(`HyperFrames block '${blockId}' is incomplete (hasTimeline=${hit.hasTimeline}, usesWebGpuShader=${hit.usesWebGpuShader}, missing=${hit.missingAssets.join(", ")}). Use --list-blocks --ready-only.`);
  }
  const absOut = path.resolve(outFile);
  const srcDir = path.dirname(hit.htmlPath);
  const srcHtml = fs.readFileSync(hit.htmlPath, "utf-8");
  const patched = injectVariablesIntoHtml(srcHtml, varsObj, durationSec, themeObj, absOut, srcDir);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  fs.writeFileSync(absOut, patched, "utf-8");
  const safety = scanHtmlSafety(patched);
  return {
    ok: true,
    blockId,
    slot: hit.slot,
    out: absOut,
    localGsapLinked: fs.existsSync(LOCAL_GSAP),
    requiresWebGpu: hit.requiresWebGpu,
    usesWebGpuShader: hit.usesWebGpuShader,
    varsApplied: Object.keys(varsObj || {}),
    themeApplied: Boolean(themeObj && Object.keys(themeObj).length > 0),
    externalCdnUrls: safety.externalCdnUrls,
    rawMathRandomHits: safety.rawMathRandomHits,
  };
}

export function scanHtmlSafety(htmlText) {
  const txt = String(htmlText || "");
  const cdnRe = /https?:\/\/(?:cdn\.jsdelivr\.net|unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com)[^\s"'<>]*/gi;
  const externalCdnUrls = [...new Set(txt.match(cdnRe) || [])].sort();
  const rawMathRandomHits = (txt.match(/\bMath\.random\s*\(/g) || []).length;
  return {
    ok: externalCdnUrls.length === 0,
    externalCdnUrls,
    rawMathRandomHits,
  };
}

export function buildConformFfmpegArgs(inMp4, outMp4, width, height, fps) {
  const vf = `scale=${width}:${height}:flags=lanczos:in_range=full:out_color_matrix=bt709:out_range=tv,setsar=1,format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv`;
  return [
    "-y", "-v", "error", "-i", inMp4,
    "-vf", vf, "-fps_mode", "cfr", "-r", String(fps), "-an",
    "-c:v", "libx264", "-preset", "medium", "-crf", "16",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
    "-x264-params", "colorprim=bt709:transfer=bt709:colormatrix=bt709:fullrange=off",
    "-movflags", "+faststart", outMp4,
  ];
}

function conformRec709Bt709(inMp4, outMp4, width, height, fps) {
  const res = spawnSync("ffmpeg", buildConformFfmpegArgs(inMp4, outMp4, width, height, fps), { stdio: "inherit" });
  if (res.status !== 0) throw new Error(`Rec.709 conform failed (${res.status})`);
}

function verifyMp4(mp4Path) {
  const abs = path.resolve(mp4Path);
  const res = spawnSync(
    "ffprobe",
    [
      "-v", "error", "-select_streams", "v:0",
      "-show_entries", "stream=width,height,r_frame_rate,pix_fmt,sample_aspect_ratio,color_space,color_primaries,color_transfer,color_range,duration",
      "-of", "json", abs,
    ],
    { encoding: "utf-8" },
  );
  if (res.status !== 0) throw new Error(`ffprobe failed: ${res.stderr}`);
  const st = (JSON.parse(res.stdout).streams || [])[0] || {};
  const ok = st.pix_fmt === "yuv420p" && st.color_transfer === "bt709" && (st.sample_aspect_ratio === "1:1" || !st.sample_aspect_ratio);
  return { ok, stream: st };
}

function stageSelfContainedBundle(absHtml) {
  const srcDir = path.dirname(absHtml);
  const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), "hf_stage_"));
  const assetsDir = path.join(stageDir, "_hf_assets");
  fs.mkdirSync(assetsDir, { recursive: true });
  const copied = new Map();
  let seq = 0;

  const copyRef = (rawRef, trailingSlash = false) => {
    if (!rawRef || /^(?:https?:\/\/|data:|#|file:\/\/)/.test(rawRef) || rawRef.includes("${") || rawRef.includes("+")) {
      return null;
    }
    const qIdx = rawRef.indexOf("?");
    const cleanRef = qIdx >= 0 ? rawRef.slice(0, qIdx) : rawRef;
    const suffix = qIdx >= 0 ? rawRef.slice(qIdx) : "";
    const absTarget = path.resolve(srcDir, cleanRef);
    if (!fs.existsSync(absTarget)) return null;
    let mapped = copied.get(absTarget);
    if (!mapped) {
      seq += 1;
      const safeName = `${seq}_${path.basename(absTarget)}`;
      const dest = path.join(assetsDir, safeName);
      if (fs.statSync(absTarget).isDirectory()) {
        fs.cpSync(absTarget, dest, { recursive: true });
      } else {
        fs.copyFileSync(absTarget, dest);
      }
      mapped = `_hf_assets/${safeName}`;
      copied.set(absTarget, mapped);
    }
    if (trailingSlash && !mapped.endsWith("/")) mapped += "/";
    return `${mapped}${suffix}`;
  };

  let html = fs.readFileSync(absHtml, "utf-8");
  html = html.replace(/((?:src|href)=")((?!https?:\/\/|data:|#|file:\/\/)[^"]+)(")/g, (full, pfx, ref, sfx) => {
    const next = copyRef(ref);
    return next ? `${pfx}${next}${sfx}` : full;
  });
  html = html.replace(/(url\(["']?)((?!https?:\/\/|data:|#|file:\/\/)[^"')]+)(["']?\))/g, (full, pfx, ref, sfx) => {
    const next = copyRef(ref);
    return next ? `${pfx}${next}${sfx}` : full;
  });
  html = html.replace(/((?:loader\.load|assetUrl)\(["'])((?!https?:\/\/|data:|#|file:\/\/)[^"']+)(["'])/g, (full, pfx, ref, sfx) => {
    const next = copyRef(ref);
    return next ? `${pfx}${next}${sfx}` : full;
  });
  html = html.replace(/(window\.__frostAssetBase\s*\|\|\s*")([^"]+)(")/g, (full, pfx, ref, sfx) => {
    const next = copyRef(ref, true);
    return next ? `${pfx}${next}${sfx}` : full;
  });
  fs.writeFileSync(path.join(stageDir, "index.html"), html, "utf-8");
  return stageDir;
}

const RENDER_ENV_ALLOWLIST = new Set([
  "PATH", "HOME", "TMPDIR", "TEMP", "TMP", "PREFIX", "LD_LIBRARY_PATH",
  "NODE_ENV", "CONTAINER", "NODE_OPTIONS", "NODE_DISABLE_COMPILE_CACHE",
  "HYPERFRAMES_NO_TELEMETRY", "HYPERFRAMES_NO_UPDATE_CHECK", "HYPERFRAMES_NO_AUTO_INSTALL",
  "HYPERFRAMES_GSAP_WRITER", "HYPERFRAMES_GSAP_BASE_URL", "HYPERFRAMES_PREVIEW_HOST",
  "HYPERFRAMES_RENDER_DETACHED", "HYPERFRAMES_FONT_CACHE_DIR", "HYPERFRAMES_CACHE_DIR",
  "HYPERFRAMES_CONFIG_DIR", "HYPERFRAMES_BROWSER_PATH", "PRODUCER_HEADLESS_SHELL_PATH",
  "HYPERFRAMES_FFMPEG_PATH", "HYPERFRAMES_FFPROBE_PATH",
  "CHROME_PATH", "CHROME_BIN", "DISPLAY", "FONTCONFIG_PATH", "XDG_RUNTIME_DIR", "TZ", "LANG",
]);

const FORBIDDEN_RENDER_ENV_PATTERNS = [
  /^DATABASE_URL$/i, /^PG/i, /^REDIS_/i, /^S3_/i, /^AWS_/i, /^R2_/i,
  /^OPENDESIGN_/i, /^OIDC_/i, /^SESSION_SECRET$/i, /^DEV_PAT$/i, /^DEV_AUTH_TOKEN$/i,
  /^MCP_/i, /^JWT_/i, /^OPENAI_/i, /^GEMINI_/i, /^GOOGLE_/i, /^ANTHROPIC_/i,
  /^HEYGEN_/i, /^ELEVENLABS_/i, /^MINIMAX_/i, /^FAL_/i, /^GITHUB_/i, /^GH_TOKEN$/i,
  /^KAGGLE_/i, /(SECRET|TOKEN|PASSWORD|API_KEY|ACCESS_KEY|PRIVATE_KEY|CREDENTIAL)/i,
];

/**
 * Strict allowlist env sanitizer for untrusted HTML/JS spawned in headless Chromium.
 * Ported from Apache-2.0 nexu-io/openmotion `src/workers/render-env.ts` (L066).
 */
export function buildIsolatedRenderEnv(sourceEnv = process.env) {
  const env = {
    HYPERFRAMES_NO_TELEMETRY: "1",
    HYPERFRAMES_NO_UPDATE_CHECK: "1",
    HYPERFRAMES_NO_AUTO_INSTALL: "1",
    LANG: sourceEnv.LANG || "C.UTF-8",
    TZ: sourceEnv.TZ || "UTC",
  };
  for (const key of Object.keys(sourceEnv || {})) {
    if (!RENDER_ENV_ALLOWLIST.has(key)) continue;
    if (FORBIDDEN_RENDER_ENV_PATTERNS.some((re) => re.test(key))) continue;
    const val = sourceEnv[key];
    if (typeof val === "string" && val.length > 0) env[key] = val;
  }
  if (!env.PATH) env.PATH = "/usr/local/bin:/usr/bin:/bin";
  return env;
}

async function renderViaCli(htmlPath, outMp4, { quality = "looks", width = 1080, height = 1920, fps = 30 }) {
  const absHtml = path.resolve(htmlPath);
  const absOut = path.resolve(outMp4);
  const rawTmp = `${absOut}.hf_raw.mp4`;
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  const stageDir = stageSelfContainedBundle(absHtml);
  const bin = hasBinary("hyperframes") ? "hyperframes" : "npx";
  const args = hasBinary("hyperframes")
    ? ["render", "--quality", quality, "-o", rawTmp]
    : ["--yes", PINNED_CLI, "render", "--quality", quality, "-o", rawTmp];
  try {
    const res = spawnSync(bin, args, {
      cwd: stageDir,
      env: buildIsolatedRenderEnv(process.env),
      stdio: "inherit",
      timeout: 150000,
    });
    if (res.error) throw new Error(`hyperframes CLI error: ${res.error.message}`);
    if (res.status !== 0) throw new Error(`hyperframes CLI exited with code ${res.status}`);
    if (!fs.existsSync(rawTmp) || fs.statSync(rawTmp).size === 0) throw new Error(`hyperframes CLI empty output: ${rawTmp}`);
    conformRec709Bt709(rawTmp, absOut, width, height, fps);
    return { ok: true, mode: "cli+bt709", out: absOut, verify: verifyMp4(absOut) };
  } finally {
    fs.rmSync(stageDir, { recursive: true, force: true });
    if (fs.existsSync(rawTmp)) fs.unlinkSync(rawTmp);
  }
}

async function renderViaPlaywrightTimelines(htmlPath, outMp4, { width, height, fps, durationSec, varsObj, themeObj }) {
  const absHtml = path.resolve(htmlPath);
  const htmlText = fs.readFileSync(absHtml, "utf-8");
  if (/\bdata-requires-webgpu\b/.test(htmlText) && /\bdata-no-timeline\b/.test(htmlText)) {
    throw new Error(
      `HyperFrames block requires WebGPU shader runtime (data-requires-webgpu + data-no-timeline): ${absHtml}. Render with --cli-mode (${PINNED_CLI} + WebGPU ICD) or google/vrooom instead of empty Playwright __timelines.`,
    );
  }
  let playwright;
  try {
    playwright = await import("playwright-core");
  } catch {
    throw new Error("playwright-core not installed and hyperframes CLI unavailable (zero silent fallback).");
  }
  const absOut = path.resolve(outMp4);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  const totalFrames = Math.max(1, Math.round(durationSec * fps));

  const launchOpts = {
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
    env: buildIsolatedRenderEnv(process.env),
  };
  const chromePath = findChrome();
  if (chromePath) launchOpts.executablePath = chromePath;

  const browser = await playwright.chromium.launch(launchOpts);
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.addInitScript(
    ({ v, t, seed }) => {
      // Deterministic mulberry32 PRNG + virtual frame clock so parallel/seek captures match bit-for-bit (L068/L116)
      let s = (Number(seed) >>> 0) || 1337;
      Math.random = function () {
        s = (s + 0x6d2b79f5) >>> 0;
        let x = Math.imul(s ^ (s >>> 15), 1 | s);
        x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
      };
      window.__hfVirtualNowMs = 0;
      Date.now = function () { return 1700000000000 + window.__hfVirtualNowMs; };
      if (typeof performance !== "undefined" && typeof performance.now === "function") {
        performance.now = function () { return window.__hfVirtualNowMs; };
      }
      if (v && Object.keys(v).length > 0) window.__hfVariables = Object.assign({}, window.__hfVariables || {}, v);
      if (t && t.css) {
        window.addEventListener("DOMContentLoaded", () => {
          const st = document.createElement("style");
          st.textContent = t.css;
          document.head.appendChild(st);
        });
      }
    },
    { v: varsObj, t: themeObj ? { css: buildThemeStyleTag(themeObj).replace(/<\/?style[^>]*>/g, "") } : null, seed: 1337 },
  );
  await page.goto(pathToFileURL(absHtml).href, { waitUntil: "networkidle" });
  await page.evaluate(() => {
    Object.values(window.__timelines || {}).forEach((tl) => {
      if (tl && typeof tl.pause === "function") tl.pause(0);
    });
  });

  const ff = spawn(
    "ffmpeg",
    [
      "-y", "-v", "error",
      "-f", "image2pipe", "-vcodec", "png", "-r", String(fps), "-i", "-",
      "-fps_mode", "cfr", "-r", String(fps),
      "-vf", `scale=${width}:${height}:flags=lanczos:in_range=full:out_color_matrix=bt709:out_range=tv,setsar=1,format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv`,
      "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "16",
      "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
      "-x264-params", "colorprim=bt709:transfer=bt709:colormatrix=bt709:fullrange=off",
      "-movflags", "+faststart",
      absOut,
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );

  try {
    for (let f = 0; f < totalFrames; f += 1) {
      const t = f / fps;
      await page.evaluate((sec) => {
        window.__hfVirtualNowMs = sec * 1000;
        Object.values(window.__timelines || {}).forEach((tl) => {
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
    return { ok: true, mode: "playwright-timelines+bt709", frames: totalFrames, out: absOut, verify: verifyMp4(absOut) };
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
    const blocks = args["include-skillry"] ? [...listVendoredBlocks(), ...listSkillryBlocks()] : listVendoredBlocks();
    console.log(JSON.stringify(args["ready-only"] ? blocks.filter((b) => b.ready) : blocks, null, 2));
    return;
  }
  if (args["verify-mp4"]) {
    const v = verifyMp4(String(args["verify-mp4"]));
    console.log(JSON.stringify(v, null, 2));
    process.exit(v.ok ? 0 : 1);
  }
  const loadJsonArg = (val) =>
    !val ? null : JSON.parse(fs.existsSync(String(val)) ? fs.readFileSync(String(val), "utf-8") : String(val));
  const varsObj = loadJsonArg(args["vars-json"]) || {};
  const themeObj = loadJsonArg(args["theme-json"]);

  if (args.scaffold) {
    if (!args.out) throw new Error("--scaffold requires --out <path/to/shot.html>");
    const res = scaffoldBlock(
      String(args.scaffold),
      String(args.out),
      varsObj,
      args.duration ? Number(args.duration) : null,
      themeObj,
      {
        aspect: args.aspect ? String(args.aspect) : null,
        resolution: args.resolution ? String(args.resolution) : null,
        style: args.style ? String(args.style) : null,
        dataJson: args["data-json"] ? String(args["data-json"]) : null,
        imagesJson: args["images-json"] ? String(args["images-json"]) : null,
        media: args.media ? String(args.media) : null,
        authored: Boolean(args.authored),
      },
    );
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (!args.html || !args.out) {
    console.error("Usage: hyperframes_runner.mjs --probe | --list-blocks [--ready-only] | --scaffold <id> --out <htmlPath> | --html <htmlPath> --out <mp4> | --verify-mp4 <mp4>");
    process.exit(2);
  }
  const htmlPath = String(args.html);
  if (!fs.existsSync(htmlPath)) throw new Error(`HyperFrames HTML source_file missing: ${htmlPath} (zero silent fallback).`);

  const width = Number(args.width || 1080);
  const height = Number(args.height || 1920);
  const fps = Number(args.fps || 30);
  const useCli = Boolean(args["cli-mode"]) || process.env.HYPERFRAMES_USE_CLI === "1" || hasBinary("hyperframes");
  const res = useCli
    ? await renderViaCli(htmlPath, String(args.out), { quality: String(args.quality || "looks"), width, height, fps })
    : await renderViaPlaywrightTimelines(htmlPath, String(args.out), {
        width,
        height,
        fps,
        durationSec: Number(args.duration || 4.0),
        varsObj,
        themeObj,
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
