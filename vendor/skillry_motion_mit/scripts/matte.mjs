#!/usr/bin/env node
// Cut the presenter out of their own footage, for templates that put a title or graphics behind the speaker.
//
//   node scripts/matte.mjs --media presenter.mp4 [--out presenter-matte.webm] [--seconds 8] [--engine auto|vision|onnx]
//
// Writes a VP9 WebM with an alpha channel (the person on a transparent background, same size and frame rate
// as the footage) and a PNG of its first frame. scripts/create.mjs runs this by itself when a template needs
// a cut-out and you pass --media, so you only run it by hand to check or reuse a cut-out.
//
// Engines (auto takes the first one that works):
//   vision  macOS 12 or later: Apple Vision person segmentation. Built into macOS, nothing to download.
//           Needs the Xcode Command Line Tools to compile a small helper once (xcode-select --install).
//   onnx    Windows, Linux or macOS: MODNet portrait matting (Apache-2.0) on onnxruntime-node. The first run
//           installs onnxruntime-node and downloads the model (about 25 MB) into the cache folder.
// Both need ffmpeg and ffprobe on PATH, which HyperFrames rendering needs anyway.
// Results are cached in ~/.cache/skillry-motion (set SKILLRY_MOTION_CACHE to move it), so a rebuild is instant.
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import fss from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MATTE_VERSION = 1;
const CACHE_DIR = process.env.SKILLRY_MOTION_CACHE || path.join(os.homedir(), '.cache', 'skillry-motion');
const ORT_VERSION = '1.23.2';
const MODNET_URL = 'https://huggingface.co/Xenova/modnet/resolve/main/onnx/model.onnx';
const MAX_SIDE = 3840; // largest output side
const VISION_SIDE = 1920; // Vision reads frames at up to this size; the mask is scaled back up
const IS_WIN = process.platform === 'win32';

const log = msg => process.stderr.write(`[matte] ${msg}\n`);

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20, shell: IS_WIN && /^(npm|npx)$/.test(cmd), ...opts });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${cmd} failed: ${String(r.stderr || r.stdout || '').trim().split('\n').slice(-3).join(' | ')}`);
  return r.stdout;
}

const even = n => Math.max(2, Math.round(n / 2) * 2);
const mult32 = n => Math.max(32, Math.round(n / 32) * 32);

export function probe(file) {
  const out = JSON.parse(run('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries',
    'stream=width,height,avg_frame_rate,r_frame_rate:stream_tags=rotate:stream_side_data=rotation:format=duration',
    '-of', 'json', file,
  ]));
  const s = out.streams?.[0];
  if (!s?.width) throw new Error(`no video stream in ${file}`);
  const ratio = v => { const [n, d] = String(v || '').split('/').map(Number); return n > 0 && d > 0 ? n / d : 0; };
  let fps = String(s.avg_frame_rate || '');
  if (!(ratio(fps) > 0 && ratio(fps) <= 120)) fps = ratio(s.r_frame_rate) > 0 && ratio(s.r_frame_rate) <= 120 ? s.r_frame_rate : '30';
  const rotation = Number(s.tags?.rotate ?? s.side_data_list?.find(d => d.rotation !== undefined)?.rotation ?? 0);
  const turned = Math.abs(rotation) % 180 === 90;
  return {
    width: turned ? s.height : s.width,
    height: turned ? s.width : s.height,
    fps,
    duration: Number(out.format?.duration) || 0,
  };
}

// ---------- engines ----------

function visionHelper() {
  if (process.platform !== 'darwin') return null;
  const src = path.join(HERE, 'matte-vision.swift');
  if (!fss.existsSync(src)) return null;
  const hash = crypto.createHash('sha1').update(fss.readFileSync(src)).digest('hex').slice(0, 12);
  const bin = path.join(CACHE_DIR, 'bin', `matte-vision-${hash}`);
  if (fss.existsSync(bin)) return bin;
  // xcode-select -p fails quietly when the Command Line Tools are missing; calling swiftc then would pop up an installer.
  if (spawnSync('xcode-select', ['-p'], { stdio: 'ignore' }).status !== 0) return null;
  log('compiling the Apple Vision helper (one time, a few seconds)');
  fss.mkdirSync(path.dirname(bin), { recursive: true });
  const tmp = `${bin}.${process.pid}.tmp`;
  const r = spawnSync('swiftc', ['-O', src, '-o', tmp], { encoding: 'utf8' });
  if (r.status !== 0 || !fss.existsSync(tmp)) {
    log(`could not compile the Vision helper: ${String(r.stderr || r.error || '').trim().split('\n').slice(-2).join(' | ')}`);
    return null;
  }
  fss.renameSync(tmp, bin);
  return bin;
}

async function loadOrt() {
  const dir = path.join(CACHE_DIR, 'onnxruntime-node', ORT_VERSION);
  const manifest = path.join(dir, 'package.json');
  if (!fss.existsSync(path.join(dir, 'node_modules', 'onnxruntime-node', 'package.json'))) {
    log(`installing onnxruntime-node ${ORT_VERSION} into ${dir} (one time)`);
    await fs.mkdir(dir, { recursive: true });
    if (!fss.existsSync(manifest)) await fs.writeFile(manifest, '{"private":true}\n');
    run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error', `onnxruntime-node@${ORT_VERSION}`], { cwd: dir });
  }
  return createRequire(manifest)('onnxruntime-node');
}

async function modnetModel() {
  const file = path.join(CACHE_DIR, 'models', 'modnet.onnx');
  if (fss.existsSync(file)) return file;
  log('downloading MODNet portrait matting model (Apache-2.0, about 25 MB, one time)');
  const res = await fetch(MODNET_URL, { redirect: 'follow' });
  if (!res.ok) throw new Error(`model download failed: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1_000_000) throw new Error('model download looks incomplete');
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(`${file}.tmp`, buf);
  await fs.rename(`${file}.tmp`, file);
  return file;
}

// Yields fixed-size frames from a raw video stream.
async function* rawFrames(stream, size) {
  let pending = Buffer.alloc(0);
  for await (const chunk of stream) {
    pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
    while (pending.length >= size) {
      yield pending.subarray(0, size);
      pending = pending.subarray(size);
    }
  }
}

const exited = (proc, name) => new Promise((resolve, reject) => {
  let err = '';
  proc.stderr?.on('data', d => { err = (err + d).slice(-2000); });
  proc.on('error', reject);
  proc.on('close', code => (code === 0 ? resolve() : reject(new Error(`${name} exited ${code}: ${err.trim().split('\n').slice(-3).join(' | ')}`))));
});

function decoder(media, seconds, fps, w, h, pixFmt) {
  return spawn('ffmpeg', [
    '-v', 'error', '-nostdin', '-t', String(seconds), '-i', media, '-an',
    '-vf', `fps=${fps},scale=${w}:${h}:flags=area`, '-pix_fmt', pixFmt, '-f', 'rawvideo', '-',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
}

// Feeds masks (gray8 at maskW x maskH) into ffmpeg, which merges them with the footage into a VP9 alpha WebM.
function encoder(media, seconds, fps, outW, outH, maskW, maskH, out) {
  const shrink = Math.max(1, Math.round(Math.min(maskW, maskH) / 540)); // ~2 px at 1080p: trims the background fringe
  const refine = `${Array(shrink).fill('erosion').join(',')},gblur=sigma=${(0.5 * shrink).toFixed(2)}`;
  return spawn('ffmpeg', [
    '-v', 'error', '-nostdin', '-y', '-t', String(seconds), '-i', media,
    '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${maskW}x${maskH}`, '-r', String(fps), '-i', 'pipe:0',
    '-filter_complex',
    `[0:v]fps=${fps},scale=${outW}:${outH}:flags=bicubic,format=yuv420p[c];` +
    `[1:v]format=gray,${refine},scale=${outW}:${outH}:flags=bicubic,format=gray[a];` +
    '[c][a]alphamerge,format=yuva420p[v]',
    '-map', '[v]', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-crf', '30', '-b:v', '0',
    '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4', '-an', '-f', 'webm', out,
  ], { stdio: ['pipe', 'ignore', 'pipe'] });
}

async function matteWithVision(job) {
  const bin = visionHelper();
  if (!bin) throw new Error('Apple Vision is not available here');
  const scale = Math.min(1, VISION_SIDE / Math.max(job.width, job.height));
  const aw = even(job.width * scale), ah = even(job.height * scale);
  const dec = decoder(job.media, job.seconds, job.fps, aw, ah, 'bgra');
  const seg = spawn(bin, [String(aw), String(ah), 'accurate'], { stdio: ['pipe', 'pipe', 'pipe'] });
  const enc = encoder(job.media, job.seconds, job.fps, job.outW, job.outH, aw, ah, job.tmp);
  dec.stdout.pipe(seg.stdin);
  seg.stdout.pipe(enc.stdin);
  seg.stdin.on('error', () => {});
  enc.stdin.on('error', () => {});
  await Promise.all([exited(dec, 'ffmpeg decode'), exited(seg, 'Vision helper'), exited(enc, 'ffmpeg encode')]);
}

async function matteWithOnnx(job) {
  const ort = await loadOrt();
  const session = await ort.InferenceSession.create(await modnetModel(), { executionProviders: ['cpu'], graphOptimizationLevel: 'all' });
  // MODNet reads 512 px on the short side, both sides a multiple of 32.
  const k = 512 / Math.min(job.width, job.height);
  const mw = mult32(job.width * k), mh = mult32(job.height * k);
  const plane = mw * mh;
  const input = new Float32Array(3 * plane);
  const mask = Buffer.alloc(plane);
  const dec = decoder(job.media, job.seconds, job.fps, mw, mh, 'rgb24');
  const enc = encoder(job.media, job.seconds, job.fps, job.outW, job.outH, mw, mh, job.tmp);
  const done = Promise.all([exited(dec, 'ffmpeg decode'), exited(enc, 'ffmpeg encode')]);
  enc.stdin.on('error', () => {});
  for await (const rgb of rawFrames(dec.stdout, plane * 3)) {
    for (let i = 0, j = 0; i < plane; i++, j += 3) {
      input[i] = rgb[j] / 127.5 - 1;
      input[plane + i] = rgb[j + 1] / 127.5 - 1;
      input[2 * plane + i] = rgb[j + 2] / 127.5 - 1;
    }
    const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, mh, mw]) });
    const alpha = out[session.outputNames[0]].data;
    for (let i = 0; i < plane; i++) mask[i] = Math.max(0, Math.min(255, Math.round(alpha[i] * 255)));
    if (!enc.stdin.write(Buffer.from(mask))) await once(enc.stdin, 'drain');
  }
  enc.stdin.end();
  await done;
}

const ENGINES = { vision: matteWithVision, onnx: matteWithOnnx };

/**
 * Cut the presenter out of `media`. Returns { video, poster, engine } with absolute paths to a VP9 WebM with
 * alpha (same frame size and rate as the footage, first `seconds` only) and a PNG of its first frame.
 */
export async function ensureMatte(media, { seconds, engine = 'auto', out } = {}) {
  const abs = path.resolve(media);
  const stat = await fs.stat(abs);
  const info = probe(abs);
  const secs = Math.max(0.5, Math.min(Number(seconds) || info.duration || 10, info.duration || Infinity));
  const scale = Math.min(1, MAX_SIDE / Math.max(info.width, info.height));
  const job = { media: abs, seconds: +secs.toFixed(3), fps: info.fps, width: info.width, height: info.height, outW: even(info.width * scale), outH: even(info.height * scale) };
  const order = engine === 'auto' ? (process.platform === 'darwin' ? ['vision', 'onnx'] : ['onnx']) : [engine];
  for (const name of order) if (!ENGINES[name]) throw new Error(`unknown --engine ${name}; use auto, vision or onnx`);

  const key = crypto.createHash('sha1')
    .update([abs, stat.size, Math.round(stat.mtimeMs), job.seconds, job.outW, job.outH, MATTE_VERSION, order.join('+')].join('|'))
    .digest('hex').slice(0, 16);
  const dir = path.join(CACHE_DIR, 'mattes');
  const base = path.join(dir, `${path.basename(abs, path.extname(abs)).replace(/[^\w.-]+/g, '-').slice(0, 40)}-${key}`);
  let video = `${base}.webm`, poster = `${base}.png`;
  let used = 'cache';

  if (!fss.existsSync(video) || !fss.existsSync(poster)) {
    await fs.mkdir(dir, { recursive: true });
    const errors = [];
    used = null;
    for (const name of order) {
      const tmp = `${base}.${process.pid}.tmp.webm`;
      const started = Date.now();
      log(`cutting the presenter out of ${path.basename(abs)} (${job.seconds}s, ${job.outW}x${job.outH}) with ${name}`);
      try {
        await ENGINES[name]({ ...job, tmp });
        await fs.rename(tmp, video);
        used = name;
        log(`done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
        break;
      } catch (e) {
        await fs.rm(tmp, { force: true });
        errors.push(`${name}: ${e.message}`);
        if (order.length > 1) log(`${name} failed (${e.message}); trying the next engine`);
      }
    }
    if (!used) throw new Error(errors.join('; '));
    run('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-c:v', 'libvpx-vp9', '-i', video, '-frames:v', '1', poster]);
  }

  if (out) {
    const target = path.resolve(out);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(video, target);
    const targetPoster = target.replace(/\.[^.\\/]+$/, '') + '.png';
    await fs.copyFile(poster, targetPoster);
    video = target;
    poster = targetPoster;
  }
  return { video, poster, engine: used };
}

/**
 * Use a cut-out the user made elsewhere (a WebM, MOV or MP4 with alpha). Returns { video, poster }: the VP9 alpha
 * WebM the templates play (converted into the cache when needed) and a PNG of its first frame.
 */
export async function normalizeMatte(file) {
  const abs = path.resolve(file);
  const stat = await fs.stat(abs);
  const key = crypto.createHash('sha1').update([abs, stat.size, Math.round(stat.mtimeMs), MATTE_VERSION].join('|')).digest('hex').slice(0, 16);
  const base = path.join(CACHE_DIR, 'mattes', `user-${key}`);
  await fs.mkdir(path.dirname(base), { recursive: true });
  let video = abs;
  if (!/\.webm$/i.test(abs)) {
    video = `${base}.webm`;
    if (!fss.existsSync(video)) {
      log(`converting ${path.basename(abs)} to a WebM with alpha`);
      run('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-i', abs, '-an', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-crf', '30', '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4', video]);
    }
  }
  const poster = `${base}.png`;
  if (!fss.existsSync(poster)) {
    const vp9 = run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', video]).trim();
    const decoder = vp9 === 'vp9' ? ['-c:v', 'libvpx-vp9'] : vp9 === 'vp8' ? ['-c:v', 'libvpx'] : [];
    run('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...decoder, '-i', video, '-frames:v', '1', poster]);
  }
  return { video, poster };
}

// ---------- CLI ----------
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const k = argv[i].slice(2), v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) args[k] = true;
    else { args[k] = v; i++; }
  }
  if (!args.media || args.help) {
    console.log('Usage: node scripts/matte.mjs --media presenter.mp4 [--out presenter-matte.webm] [--seconds 8] [--engine auto|vision|onnx]');
    process.exit(args.media ? 0 : 1);
  }
  ensureMatte(args.media, { seconds: args.seconds, engine: args.engine || 'auto', out: args.out })
    .then(r => console.log(JSON.stringify(r, null, 2)))
    .catch(e => { console.error(`matte failed: ${e.message}`); process.exit(1); });
}
