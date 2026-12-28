// Edit-suite kit for shots with people in them.
// One clock drives every layer from plain keyframes, the way a compositing timeline does:
//   - eased keyframes per channel, with a second additive channel for recoil and drift
//   - motion blur measured from the distance a layer really travels while the shutter is open
//   - slanted wipes and plates cut at the same 8 degrees as Smiley Sans
//   - type sized from the font's own advance widths, so a line fills its space and never overflows
// The whole pose is a function of time. Seeking backwards or rendering frames out of order gives the same picture.
import { esc, slotMedia, isVideo } from './_visual-kit.mjs';
export { esc, slotMedia, isVideo };

export const SLANT = 8;
export const TAN = Math.tan(SLANT * Math.PI / 180);

// Smiley Sans advance widths, U+0020 to U+007E, in thousandths of an em. Full-width glyphs are 0.8 em.
const ADV = '190 322 343 493 450 690 549 203 283 313 439 471 239 295 239 394 490 286 416 432 444 432 475 389 469 475 240 237 418 495 418 447 612 497 482 472 514 429 424 519 513 211 216 460 408 657 555 527 487 547 487 472 440 498 466 703 435 408 383 300 291 330 450 600 600 455 459 414 456 449 272 455 438 198 188 401 198 675 436 460 460 455 292 379 295 415 413 667 391 413 367 366 286 371 486'.split(' ').map(Number);
const FULL = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60\u{1f000}-\u{1faff}]/u;
export const widthOf = s => Array.from(String(s ?? '')).reduce((n, c) => {
  const code = c.codePointAt(0);
  return n + (code >= 32 && code <= 126 ? ADV[code - 32] / 1000 : FULL.test(c) ? .8 : .5);
}, 0);

// Words for spaced scripts, dictionary words for Chinese and Japanese. Punctuation, units after a number and a noun after
// its measure word stay with what comes before them, so a line never starts with a comma or splits a quantity.
const spaced = s => /\s/.test(s) && !FULL.test(s) || !FULL.test(s);
const HOLD = /[\d.]$|[\u4e2a\u7fa4\u4f4d\u540d\u53ea\u6761\u4ef6\u5f20\u5bb6\u79cd\u6b21\u90e8\u53f0\u8f86\u672c\u4efd\u7b2c\u6bcf]$/u, TIGHT = /^[\p{P}\p{S}]|^\s+$/u;
const pieces = s => {
  if (spaced(s)) return s.split(/\s+/).filter(Boolean);
  let raw;
  try { raw = Array.from(new Intl.Segmenter('zh', { granularity: 'word' }).segment(s), x => x.segment); } catch { raw = Array.from(s); }
  const out = [];
  for (const w of raw) {
    const last = out[out.length - 1];
    if (last !== undefined && (TIGHT.test(w) || /\s$/.test(last) && /[\d.]\s$/.test(last) || HOLD.test(last) && Array.from(w).length <= 2)) out[out.length - 1] += w;
    else out.push(w);
  }
  return out;
};
const joiner = s => (spaced(s) ? ' ' : '');

// Break a line into at most `lines` balanced rows and return the largest size that fits width and height.
export function setType(text, { w, h = Infinity, max = 160, min = 26, lines = 2, lh = 1.04 } = {}) {
  const s = String(text ?? '').trim();
  if (!s) return { size: max, rows: [] };
  const parts = pieces(s), j = joiner(s);
  let best = null;
  for (let n = 1; n <= Math.min(lines, parts.length); n++) {
    const memo = new Map();
    const cut = (from, left) => {
      const key = from + ':' + left;
      if (memo.has(key)) return memo.get(key);
      let out;
      if (left === 1) { const row = parts.slice(from).join(j); out = { wide: widthOf(row), rows: [row] }; }
      else for (let k = from + 1; k <= parts.length - left + 1; k++) {
        const row = parts.slice(from, k).join(j), rest = cut(k, left - 1), wide = Math.max(widthOf(row), rest.wide);
        if (!out || wide < out.wide) out = { wide, rows: [row, ...rest.rows] };
      }
      memo.set(key, out);
      return out;
    };
    const plan = cut(0, n);
    const size = Math.min(max, w / Math.max(.2, plan.wide + .06), h / (n * lh));
    if (!best || size > best.size * 1.12) best = { size, rows: plan.rows };
  }
  return { size: Math.max(min, Math.floor(best.size)), rows: best.rows };
}

// Rows of words, each word in its own window so it can rise out of the baseline.
// `mark(i, n)` returns a class for the i-th word of n, for instance to color the last one.
export function typeRows(rows, { cls = '', mark = () => '', e = esc } = {}) {
  const total = rows.reduce((n, r) => n + pieces(r).length, 0);
  let i = 0;
  return rows.map(row => {
    const j = joiner(row);
    return `<span class="ck-row">${pieces(row).map(word => {
      const extra = mark(i, total);
      return `<span class="ck-win"><span class="ck-word ${cls} ${extra}" data-word="${i++}">${e(word)}</span></span>`;
    }).join(j ? '<i class="ck-sp"></i>' : '')}</span>`;
  }).join('');
}
export const lastWords = n => (i, total) => (i >= total - n ? 'is-key' : '');

// Place footage inside a w by h window so the focus point (fractions of the source) lands on the target.
export function place(size, w, h, focus = { x: .5, y: .33 }, { x = .5, y = .4, zoom = 1 } = {}) {
  const z = size?.width ? size : { width: 1920, height: 1080 };
  const s = Math.max(w / z.width, h / z.height) * zoom, sw = z.width * s, sh = z.height * s;
  const l = Math.min(0, Math.max(w - sw, w * x - sw * focus.x)), t = Math.min(0, Math.max(h - sh, h * y - sh * focus.y));
  return { l, t, w: sw, h: sh, faceX: l + sw * focus.x, faceY: t + sh * focus.y, css: `left:${l.toFixed(1)}px;top:${t.toFixed(1)}px;width:${sw.toFixed(1)}px;height:${sh.toFixed(1)}px;` };
}

export function takeTag({ src, poster = '', id, css = '', cls = 'ck-take', track = 0, attrs = '' }) {
  if (!src) return poster ? `<img id="${id}" class="${cls}" src="${esc(poster)}" alt="" style="${css}">` : '';
  return isVideo(src)
    ? `<video id="${id}" class="${cls}" src="${esc(src)}"${poster ? ` poster="${esc(poster)}"` : ''} muted playsinline loop preload="auto" data-start="0" data-track-index="${track}"${attrs} style="${css}"></video>`
    : `<img id="${id}" class="${cls}" src="${esc(src)}" alt="" style="${css}">`;
}

// Hand-drawn marks. Stroke them on with a `draw` channel.
export const stroke = (d, { cls = '', w = 100, h = 100, sw = 8 } = {}) =>
  `<svg class="ck-ink ${cls}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}" pathLength="1" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
export const INK = {
  check: 'M12 55 C22 62 30 72 36 84 C48 54 66 32 90 14',
  cross: 'M20 18 C40 40 60 60 82 84 M82 16 C62 38 42 60 18 86',
  shield: 'M50 10 L84 24 V48 C84 70 70 84 50 92 C30 84 16 70 16 48 V24 Z M34 50 L46 62 L68 38',
};

// Hiding a clip: set opacity 0 as well as visibility. The renderer draws video frames as visible images, which ignore a hidden parent.
export const cutCSS = `
.ck{position:absolute;inset:0;overflow:hidden;color:var(--canvas-ink);font-family:'Smiley Sans',var(--display),sans-serif;font-synthesis:none;font-kerning:normal;--dark:#07090b;--on-film:#fff;}
.ck *{box-sizing:border-box}
.ck-abs{position:absolute}
.ck-type,.ck-tag{font-family:'Smiley Sans',var(--display),sans-serif;font-weight:400;font-style:normal;font-synthesis:none;letter-spacing:-.002em;line-height:1.04;font-feature-settings:"kern" 1;}
.ck-row{display:block;white-space:nowrap}
.ck-win{display:inline-block;vertical-align:top;clip-path:inset(-14% -40% -24% -40%)}
.ck-word{display:inline-block;will-change:transform}
.ck-sp{display:inline-block;width:.19em}
.ck .is-key{color:var(--accent)}
.ck-film{position:absolute;overflow:hidden;background:#0b0d10}
.ck-take{position:absolute;display:block;max-width:none;object-fit:cover}
.ck-tag{display:inline-block;position:relative;isolation:isolate;padding:.17em .52em .2em .46em;color:var(--accent-ink);white-space:nowrap}
.ck-tag::before{content:'';position:absolute;inset:0;z-index:-1;background:var(--accent);transform:skewX(-${SLANT}deg)}
.ck-plate{position:absolute;inset:0;background:var(--accent);transform:skewX(-${SLANT}deg)}
.ck-ink{display:block;overflow:visible}
.ck-ink path{stroke-dasharray:1.02 1.5;stroke-dashoffset:1.03}
.ck-shade{position:absolute;pointer-events:none}
`;

// Serialized into the project. Everything a layer does is readable in index.html as [time, value, ease] rows.
function engine(D, SHUTTER) {
  const cubic = (x1, y1, x2, y2) => p => {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    let lo = 0, hi = 1, u = p;
    for (let i = 0; i < 26; i++) {
      const v = 1 - u, x = 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u;
      if (Math.abs(x - p) < 1e-6) break;
      if (x < p) lo = u; else hi = u;
      u = (lo + hi) / 2;
    }
    const v = 1 - u;
    return 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u;
  };
  const E = {
    lin: p => p,
    out: cubic(.12, .84, .2, 1),
    soft: cubic(.32, 0, .16, 1),
    io: cubic(.72, 0, .2, 1),
    whip: cubic(.86, 0, .08, 1),
    in: cubic(.66, 0, .92, .42),
    drop: cubic(.55, 0, .95, .55),
    over: cubic(.2, 1.32, .36, 1),
    hold: p => (p < 1 ? 0 : 1),
  };
  const keyed = (k, t) => {
    if (t <= k[0][0]) return k[0][1];
    for (let i = 1; i < k.length; i++) if (t < k[i][0]) {
      const a = k[i - 1], b = k[i];
      return a[1] + (b[1] - a[1]) * E[b[2] || 'io']((t - a[0]) / (b[0] - a[0]));
    }
    return k[k.length - 1][1];
  };
  const read = (v, t, d) => v === undefined ? d : typeof v === 'function' ? v(t) : Array.isArray(v) ? keyed(v, t) : v;
  // A contact: the frame jumps, then rings down.
  const hit = (at, amp, freq = 7.5, decay = 8.5) => t => t < at ? 0 : amp * Math.exp(-(t - at) * decay) * Math.cos((t - at) * freq * 6.2832);
  const sum = (...f) => t => f.reduce((n, g) => n + (typeof g === 'function' ? g(t) : read(g, t, 0)), 0);
  // Handheld drift. Two slow sines that never line up inside a shot.
  const drift = (amp, seed = 0, rate = .23) => t => amp * (Math.sin((t * rate + seed) * 6.2832) * .62 + Math.sin((t * rate * 1.71 + seed * 2.3) * 6.2832) * .38);

  const NS = 'http://www.w3.org/2000/svg';
  const defs = document.createElementNS(NS, 'svg');
  defs.setAttribute('width', '0'); defs.setAttribute('height', '0'); defs.setAttribute('aria-hidden', 'true');
  defs.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none';
  document.getElementById('cm-stage').append(defs);
  const layers = [];
  let ready = false, serial = 0;
  const pose = (p, t) => ({
    x: read(p.x, t, 0) + read(p.dx, t, 0), y: read(p.y, t, 0) + read(p.dy, t, 0),
    s: read(p.s, t, 1) * (1 + read(p.ds, t, 0)), sx: read(p.sx, t, 1), sy: read(p.sy, t, 1),
    r: read(p.r, t, 0) + read(p.dr, t, 0), k: read(p.k, t, 0), ry: read(p.ry, t, 0), rx: read(p.rx, t, 0),
  });
  const add = (target, make) => {
    const nodes = typeof target === 'string' ? [...document.querySelectorAll(target)] : [target];
    nodes.forEach((el, i) => {
      if (!el) return;
      const p = typeof make === 'function' ? make(el, i, nodes.length) : make;
      layers.push({ el, p, moves: ['x', 'y', 's', 'sx', 'sy', 'r', 'k', 'dx', 'dy', 'ds', 'dr', 'ry', 'rx'].some(k => p[k] !== undefined), blur: p.shutter !== 0 });
    });
  };
  const lens = layer => {
    if (layer.f) return layer.f;
    const f = document.createElementNS(NS, 'filter'), g = document.createElementNS(NS, 'feGaussianBlur'), id = 'ck-mb-' + serial++;
    f.setAttribute('id', id); f.setAttribute('color-interpolation-filters', 'sRGB');
    g.setAttribute('in', 'SourceGraphic'); f.append(g); defs.append(f);
    return layer.f = { f, g, url: 'url(#' + id + ')' };
  };
  const show = (layer, t) => {
    const { el, p } = layer;
    const o = p.o === undefined ? 1 : Math.max(0, Math.min(1, read(p.o, t, 1)));
    if (p.o !== undefined) { el.style.opacity = o < .999 ? o.toFixed(4) : '1'; el.style.visibility = o < .002 ? 'hidden' : 'visible'; }
    let mx = 0, my = 0;
    if (layer.moves) {
      const q = pose(p, t);
      el.style.transform = (q.ry || q.rx ? 'perspective(' + (p.lens || 1600) + 'px) ' : '') + 'translate(' + q.x.toFixed(2) + 'px,' + q.y.toFixed(2) + 'px)' +
        (q.rx ? ' rotateX(' + q.rx.toFixed(3) + 'deg)' : '') + (q.ry ? ' rotateY(' + q.ry.toFixed(3) + 'deg)' : '') +
        (q.r ? ' rotate(' + q.r.toFixed(3) + 'deg)' : '') + (q.k ? ' skewX(' + q.k.toFixed(3) + 'deg)' : '') +
        (q.s * q.sx !== 1 || q.s * q.sy !== 1 ? ' scale(' + (q.s * q.sx).toFixed(5) + ',' + (q.s * q.sy).toFixed(5) + ')' : '');
      if (layer.blur && o > .002) {
        const h = SHUTTER * (p.shutter || 1) / 2, a = pose(p, t - h), b = pose(p, t + h);
        if (!layer.w || !ready) { layer.w = el.offsetWidth || 200; layer.h = el.offsetHeight || 200; }
        const grow = Math.abs(b.s - a.s) * .17;
        // A box of travel this long has a standard deviation of length / sqrt(12).
        mx = (Math.abs(b.x - a.x) + grow * layer.w) / 3.46; my = (Math.abs(b.y - a.y) + grow * layer.h) / 3.46;
      }
    }
    if (p.mb) { const v = p.mb(t); mx = Math.max(mx, v[0]); my = Math.max(my, v[1]); }
    const soft = read(p.blur, t, 0);
    mx = Math.min(90, mx) + soft; my = Math.min(90, my) + soft;
    if (mx > .7 || my > .7) {
      const l = lens(layer), w = layer.w || el.offsetWidth || 200, hh = layer.h || el.offsetHeight || 200;
      const px = Math.min(300, 3 * mx / w * 100 + 2), py = Math.min(300, 3 * my / hh * 100 + 2);
      l.f.setAttribute('x', -px + '%'); l.f.setAttribute('width', 100 + 2 * px + '%');
      l.f.setAttribute('y', -py + '%'); l.f.setAttribute('height', 100 + 2 * py + '%');
      l.g.setAttribute('stdDeviation', mx.toFixed(2) + ' ' + my.toFixed(2));
      el.style.filter = l.url;
    } else if (layer.f) el.style.filter = 'none';
    if (p.wipe !== undefined) {
      const w = Math.max(0, Math.min(1, read(p.wipe, t, 1))), H = el.offsetHeight * .1405, from = read(p.from, t, 0);
      // The leading edge leans with the letters.
      const X = v => 'calc(' + (v * 100).toFixed(3) + '% + ' + (v * H).toFixed(2) + 'px';
      el.style.clipPath = w >= 1 && !from ? 'none' : 'polygon(' + X(from) + ') 0%,' + X(w) + ') 0%,' + X(w) + ' - ' + H.toFixed(2) + 'px) 100%,' + X(from) + ' - ' + H.toFixed(2) + 'px) 100%)';
    }
    if (p.draw !== undefined) {
      const v = Math.max(0, Math.min(1, read(p.draw, t, 1)));
      for (const path of el.tagName === 'path' ? [el] : el.querySelectorAll('path')) path.style.strokeDashoffset = (1.03 * (1 - v)).toFixed(4);
    }
    if (p.text) { const s = p.text(t); if (el.textContent !== s) el.textContent = s; }
    if (p.each) p.each(el, t);
  };
  let now = 0;
  const render = t => { now = t; for (const layer of layers) show(layer, t); };
  const clock = { get seconds() { return now; }, set seconds(t) { render(t); } };
  const roll = () => { tl.fromTo(clock, { seconds: 0 }, { seconds: D, duration: D, ease: 'none', lazy: false, immediateRender: false }, 0); render(0); };
  document.fonts.ready.then(() => { ready = true; layers.forEach(l => { l.w = l.h = 0; }); render(now); });
  // Words rise out of their baseline one after another. Later words travel a little further and arrive a little softer.
  const rise = (sel, at, { gap = .055, dur = .52, y = 1.36, out = null } = {}) => add(sel, (el, i) => {
    const h = parseFloat(getComputedStyle(el).fontSize) || 80, a = at + i * gap;
    const k = [[a, h * y], [a + dur, 0, 'out']];
    if (out !== null) k.push([out + i * .02, 0], [out + i * .02 + .26, -h * y, 'in']);
    return { y: k, k: [[a, -9], [a + dur * 1.15, 0, 'out']], o: [[a - .001, 0], [a, 1, 'hold'], ...(out !== null ? [[out + i * .02 + .25, 1], [out + i * .02 + .26, 0, 'hold']] : [])] };
  });
  return { add, hit, sum, drift, roll, rise, read, keyed, E, layers, render };
}

export const cutJS = (duration, body, shutter = 1 / 50) => `
/* Layers: edit the [seconds, value, ease] rows. x/y in pixels, s is scale, r in degrees, wipe and draw run 0 to 1. */
const CUT=(${engine.toString()})(${duration},${shutter.toFixed(5)});
{const {add,hit,sum,drift,rise}=CUT;
${body}
CUT.roll();}
`;

// The usual face line sits at a third of a wide take and a little above the middle of a tall one.
export const faceOf = (focus, size) => (focus && !(focus.x === .5 && focus.y === .32) ? focus : { x: .5, y: size && size.height > size.width ? .44 : .31 });

// ---- Shared objects --------------------------------------------------------------------------------
// Rolling figure. Every digit is a wheel, separators and units are fixed, and the last pose is the literal value.
export const parseFigure = s => {
  const m = String(s ?? '').match(/^(\D*?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(\D*)$/);
  if (!m || m[2].replaceAll(',', '').length > 14 || (m[3] || '').length > 9) return null;
  return { pre: m[1], body: m[2] + (m[3] || ''), num: Number(m[2].replace(/,/g, '') + (m[3] || '')), dec: m[3] ? m[3].length - 1 : 0, suf: m[4] };
};
export function reel(value, size, { id = 'reel', from = 0, e = esc } = {}) {
  const p = parseFigure(value), line = Math.round(size * .98), cell = Math.floor(size * .468), chars = Array.from(p ? p.pre + p.body + p.suf : String(value ?? ''));
  const width = chars.reduce((n, c) => n + (p && /\d/.test(c) ? cell : widthOf(c) * size), 0);
  if (!p) return { width, html: `<span class="ck-type ck-reel" id="${id}" data-roll style="font-size:${size}px;height:${line}px;line-height:${line}px">${e(value)}</span>`, js: () => '' };
  let power = p.body.replace(/\D/g, '').length - 1 - p.dec;
  const strip = Array.from({ length: 11 }, (_, i) => `<b>${i % 10}</b>`).join('');
  const html = `<span class="ck-type ck-reel" id="${id}" data-roll aria-label="${esc(value)}" style="font-size:${size}px;height:${line}px;line-height:${line}px">${chars.map((c, i) => {
    const body = i >= p.pre.length && i < p.pre.length + p.body.length;
    if (!body || !/\d/.test(c)) return `<span class="ck-fix" data-gate="${body && c === ',' ? power + 1 : ''}">${e(c)}</span>`;
    return `<span class="ck-wheel" data-power="${power--}" data-last="${c}" style="width:${cell}px"><span class="ck-strip" style="--line:${line}px">${strip}</span></span>`;
  }).join('')}</span>`;
  // `at` starts the count, `stop` is the frame the last wheel seats.
  const js = (at, stop) => `
{const to=${p.num},from=${from},dec=${p.dec},line=${line},go=${at},end=${stop},K=CUT.keyed,root=document.getElementById('${id}');
const val=t=>from+(to-from)*K([[go,0],[end-Math.min(.16,(end-go)*.2),1.004,'soft'],[end,1,'io']],t);
const turn=(t,p)=>{const v=Math.min(Math.max(val(t),0),Math.max(to,from)*1.004)/10**p;if(p<=-dec)return v;const low=v-Math.floor(v),step=10**-(p+dec);return Math.floor(v+1e-9)+Math.max(0,(low-(1-step))/step);};
root.querySelectorAll('.ck-wheel').forEach(el=>{const p=+el.dataset.power,last=+el.dataset.last,strip=el.firstElementChild,pos=t=>t>=end?last:((turn(t,p)%10)+10)%10;
 add(el,{y:[[go-.22,line*.9],[go+.24,0,'out']],o:t=>t<go-.22?0:p<=0||t>=end?1:Math.min(1,Math.max(0,(val(t)/10**p-.9)*10))});
 add(strip,{y:t=>-pos(t)*line,shutter:0,mb:t=>[0,t>=end?0:Math.min(46,Math.abs(turn(t+.01,p)-turn(t-.01,p))*line/3.46)]});});
root.querySelectorAll('.ck-fix').forEach(el=>add(el,{o:t=>t<go-.1?0:t>=end||!el.dataset.gate?1:val(t)>=10**+el.dataset.gate?1:0}));
}`;
  return { width, html, js, line };
}

// Pointer with its hot spot at the element's top left corner.
export const cursor = (id = 'ck-cursor', size = 74) => `<svg id="${id}" class="ck-cursor" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true"><path d="M4 3 L41 26 L24 29 L15.5 44 Z" fill="#fff" stroke="#0b0d10" stroke-width="2.6" stroke-linejoin="round"/></svg>`;

// Metal phone. Put screen content in `screen`. Anything that breaks the edge goes next to the phone, not inside it.
export const phone = ({ id = 'ck-phone', w = 540, h = 1080, l = 0, t = 0, screen = '', over = '' } = {}) => `
<div class="ck-abs ck-phone" id="${id}" style="left:${l}px;top:${t}px;width:${w}px;height:${h}px;--r:${Math.round(w * .13)}px"><div class="ck-shell"><div class="ck-screen">${screen}</div></div>${over}</div>`;

export const objectCSS = `
.ck-reel{display:inline-flex;white-space:nowrap}
.ck-wheel{display:block;height:100%;-webkit-mask:linear-gradient(transparent,#000 9%,#000 91%,transparent) 0 0/100% 100% repeat-x;mask:linear-gradient(transparent,#000 9%,#000 91%,transparent) 0 0/100% 100% repeat-x}
.ck-strip{display:block;will-change:transform}.ck-strip b{display:block;font-weight:400;height:var(--line);text-align:center}
.ck-cursor{position:absolute;left:0;top:0;overflow:visible;filter:drop-shadow(0 8px 12px rgb(0 0 0/.45));z-index:40}
.ck-shell{position:absolute;inset:0;border-radius:var(--r);padding:12px;background:linear-gradient(150deg,#f4f6f8,#9da4ae 38%,#666d78 62%,#cfd4da);box-shadow:0 60px 90px -30px rgb(0 0 0/.7),0 16px 34px -12px rgb(0 0 0/.5)}
.ck-screen{position:relative;height:100%;border-radius:calc(var(--r) - 11px);overflow:hidden;background:var(--surface);color:var(--ink);box-shadow:0 0 0 5px #0a0c0f}
.ck-print{position:absolute;inset:0;overflow:hidden;background:#0b0d10;box-shadow:0 0 0 1px rgb(255 255 255/.13) inset,0 40px 60px -30px rgb(0 0 0/.66),0 8px 18px -8px rgb(0 0 0/.42)}
`;
