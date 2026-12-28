#!/usr/bin/env node
// Layout QA for built clips: finds text that leaves the canvas, gets truncated, hugs an edge
// or sits in the bottom caption band. Works on any folder made by create.mjs or broll.mjs build.
// Usage: node scripts/qa-layout.mjs --dirs clipA,clipB [--out report.json] [--concurrency 6]
//        node scripts/qa-layout.mjs --root builds [--style pitch-neon-lime] [--only slug,slug]   (folders laid out as <slug>/<style>/land|port)
// Needs playwright-core (set PLAYWRIGHT_CORE to its path if it is not installed here; CHROME_PATH picks the browser).
// Positions are checked in canvas pixels, so 4k and 1080p builds give the same result.
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';

import { createRequire } from 'node:module';
import { safeAreas } from './themes-16.mjs';

const require = createRequire(import.meta.url);
const PW = process.env.PLAYWRIGHT_CORE || 'playwright-core';
const { chromium } = require(PW);

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => {
  if (v.startsWith('--')) a.push([v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return a;
}, []));
// build.json (written by the builder) gives the aspect ratio and the output scale (4k = 2x the canvas).
function jobFor(dir, slug, orient = 'land') {
  let aspect = null, scale = 1;
  try {
    const b = JSON.parse(fss.readFileSync(path.join(dir, 'build.json'), 'utf8'));
    if ((b.designHeight || b.height) > (b.designWidth || b.width)) orient = 'port';
    aspect = safeAreas[b.aspect] ? b.aspect : null;
    if (b.width && b.designWidth) scale = b.width / b.designWidth;
  } catch {}
  aspect = aspect || (orient === 'port' ? '9:16' : '16:9');
  return { dir, slug, orient, aspect, scale };
}

let jobs = [];
if (args.dirs) {
  jobs = String(args.dirs).split(',').filter(Boolean).map(d => jobFor(path.resolve(d), path.basename(path.resolve(d))));
} else {
  const root = path.resolve(args.root || 'builds-v2');
  const style = args.style || 'pitch-neon-lime';
  const only = args.only ? new Set(String(args.only).split(',')) : null;
  for (const slug of (await fs.readdir(root)).sort()) {
    if (only && !only.has(slug)) continue;
    for (const orient of ['land', 'port']) {
      const dir = path.join(root, slug, style, orient);
      if (fss.existsSync(path.join(dir, 'index.html'))) jobs.push(jobFor(dir, slug, orient));
    }
  }
}

// Fulfill all page requests from this build directory. No listeners, cookies, or network.
const root = 'https://motion.invalid/';
const browser = await chromium.launch({ headless:true, executablePath:process.env.CHROME_PATH || undefined,
  args:['--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND','--no-first-run'] });
const results = [];
let next = 0;

async function audit(i) {
  const job = jobs[i];
  const page = await browser.newPage({ offline:true, serviceWorkers:'block' });
  const faults = [];
  page.on('pageerror',e=>faults.push(String(e.message||e).slice(0,220)));
  await page.route('**/*', async route => {
    const addr = new URL(route.request().url());
    const rel = decodeURIComponent(addr.pathname).replace(/^\/+/, '');
    if(addr.origin+'/' !== root || !/^(?:index\.html|(?:assets|vendor)\/[\w .\/-]+)$/i.test(rel) || rel.includes('..')){
      faults.push('Unexpected request for ' + rel);
      return route.abort();
    }
    const file = path.resolve(job.dir,rel);
    if(!fss.existsSync(file)||!fss.statSync(file).isFile()){
      faults.push('Missing project asset '+rel);
      return route.fulfill({status:404});
    }
    return route.fulfill({path:file});
  });
  try {
    await page.goto(root+'index.html', { waitUntil: 'load', timeout: 20000 });
    await page.evaluate(async () => { await document.fonts.ready; if (window.__bsReady) await window.__bsReady; if (window.__motionReady) await window.__motionReady; await document.fonts.ready; });
    const out = await page.evaluate(({ safe, scale }) => {
      const comp = document.querySelector('[data-composition-id]') || document.getElementById('composition');
      const stage = document.getElementById('cm-stage') || document.getElementById('motion-stage') || comp;
      if (!comp || !stage) return { error: 'no composition root' };
      const W = parseFloat(comp.dataset.width) / scale, H = parseFloat(comp.dataset.height) / scale;
      const dur = parseFloat(comp.dataset.duration) || 6;
      const tl = window.__timelines?.[comp.dataset.compositionId] || Object.values(window.__timelines || {}).at(-1);
      if (!tl) return { error: 'no timeline' };
      const sb = stage.getBoundingClientRect();
      const k = sb.width / W;
      const effOpacity = el => { let o = 1; for (let a = el; a && a !== document.body; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.display === 'none' || cs.visibility === 'hidden') return 0; o *= +cs.opacity; } return o; };
      const clipped = (el, q) => {
        for (let a = el.parentElement; a && a !== stage; a = a.parentElement) {
          const cs = getComputedStyle(a);
          if (cs.overflow !== 'visible' || cs.clipPath !== 'none') {
            const c = a.getBoundingClientRect();
            q = { l: Math.max(q.l, c.left), r: Math.min(q.r, c.right), t: Math.max(q.t, c.top), b: Math.min(q.b, c.bottom) };
          }
        }
        return q;
      };
      const issues = new Map();
      const add = (kind, el, extra) => {
        const txt = (el.innerText || el.textContent || '').trim().slice(0, 40);
        const key = kind + '|' + txt;
        if (!issues.has(key)) issues.set(key, { kind, text: txt, ...extra });
      };
      const times = [0.24, 0.46, 0.72, 0.92, 0.46].map(p => p * dur);
      for (const t of times) {
        if(window.__bsMotion?.seek)window.__bsMotion.seek(t);else tl.time(t,false);window.__motionShow?.(t);
        const walker = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
        const seen = new Set();
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (!n.textContent.trim()) continue;
          const el = n.parentElement;
          if (!el || seen.has(el) || el.closest('script, style, template, .motion-backdrop, #cm-backdrop, [aria-hidden=true]')) continue;
          seen.add(el);
          if (effOpacity(el) < 0.2) continue;
          const range = document.createRange(); range.selectNodeContents(n);
          const r = range.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) continue;
          let q = { l: r.left, r: r.right, t: r.top, b: r.bottom };
          const vis = clipped(el, q);
          // text partly hidden by an overflow:hidden ancestor (truncation)
          const hiddenFrac = 1 - Math.max(0, vis.r - vis.l) * Math.max(0, vis.b - vis.t) / (r.width * r.height);
          if (hiddenFrac > 0.12 && hiddenFrac < 0.98) add('truncated', el, { hidden: +hiddenFrac.toFixed(2), t: +t.toFixed(2) });
          if (hiddenFrac >= 0.98) continue; // fully masked on purpose
          const x0 = (vis.l - sb.left) / k, x1 = (vis.r - sb.left) / k, y0 = (vis.t - sb.top) / k, y1 = (vis.b - sb.top) / k;
          const over = Math.max(-x0, x1 - W, -y0, y1 - H);
          if (over > 6) add('offcanvas', el, { px: Math.round(over), t: +t.toFixed(2) });
          if (y1 > H - safe.bottom + 4 && y0 < H && t > dur * 0.6) add('subtitle-zone', el, { y: Math.round(y1), t: +t.toFixed(2) });
          const edge = Math.min(x0, W - x1);
          if (over <= 6 && edge < 20 && W > 1000) add('edge-hug', el, { px: Math.round(edge), t: +t.toFixed(2) });
          if (el.scrollWidth > el.clientWidth + 3 && getComputedStyle(el).textOverflow === 'ellipsis') add('ellipsis', el, { t: +t.toFixed(2) });
        }
      }
      tl.time(0, false);
      return { W, H, dur, probes:times.length, canvas:!!document.getElementById('motion-take'), issues: [...issues.values()] };
    }, { safe: safeAreas[job.aspect], scale: job.scale });
    results.push({ slug: job.slug, orient: job.orient, aspect: job.aspect, ...out,...(faults.length?{error:faults.join(' / ')}:{}) });
  } catch (e) {
    results.push({ slug: job.slug, orient: job.orient, error: String(e.message || e).slice(0, 200) });
  } finally {
    await page.close();
  }
}

if(!jobs.length){await browser.close();throw Error('No matching projects. Supply --dirs or a root with the requested style.')} 
const conc=Math.max(1,Math.min(8,Number(args.concurrency)||2));
await Promise.all(Array.from({ length: conc }, async () => {
  while (next < jobs.length) { const i = next++; await audit(i); if (i % 50 === 0) process.stderr.write(`${i}/${jobs.length}\n`); }
}));
await browser.close();

results.sort((a, b) => a.slug.localeCompare(b.slug) || a.orient.localeCompare(b.orient));
const outFile = path.resolve(args.out || 'qa-layout-report.json');
await fs.mkdir(path.dirname(outFile), { recursive: true });
await fs.writeFile(outFile, JSON.stringify(results, null, 2));
for (const r of results) for (const x of r.issues || []) console.log(`${r.slug} [${r.orient}] ${x.kind} "${String(x.text).slice(0, 30)}" at ${x.t ?? '?'}s`);
console.log(`report -> ${outFile}`);
const bad = results.filter(r => r.error || r.issues?.length);
console.log(`audited ${results.length}, with issues ${bad.length}`);
const tally = {};
for (const r of bad) for (const i of r.issues || [{ kind: 'error' }]) tally[i.kind] = (tally[i.kind] || 0) + 1;
console.log(tally);

if(results.some(r=>r.error)||(args.strict&&bad.length))process.exitCode=1;
