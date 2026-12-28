import {emptyCopy} from '../content.mjs';
// #098 Two-Column Comment Wall: two columns of comments run past each other on a tilted wall behind a rolling total. They brake, the wall turns to face us, and the featured comments step out of it with their real faces.
import { cutCSS, cutJS, objectCSS, reel, parseFigure, setType, widthOf, place, slotMedia, esc } from './_cut-kit.mjs';

export const meta = {
  slug: 'bs-motion-two-column-comment-montage',
  name: 'Two-Column Comment Wall',
  category: 'evidence',
  duration: 6.6,
  defaultStyle: 'pitch-neon-lime',
  needsPresenter: false,
};

export const defaults = {
  badge: '1,400+ comments',
  comments: [
    { author: 'Maya Ross', text: 'Saved me hours.', likes: '184', featured: true },
    { author: 'Leo Kim', text: 'Watched it twice.', likes: '92' },
    { author: 'Ana Pires', text: 'Pure gold.', likes: '247' },
    { author: 'Sam Tran', text: 'Finally, no hype.', likes: '131' },
    { author: 'Jo Walsh', text: 'Instant bookmark.', likes: '316', featured: true },
    { author: 'Ravi Das', text: 'Changed my workflow.', likes: '168' },
  ],
};

const HEART = '<svg class="cw-heart" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.6S4.3 15.8 4.3 10.2A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 7.7 2.8c0 5.6-7.7 10.4-7.7 10.4z" fill="currentColor"/></svg>';
const SEAT = { av0: [.57, .27], av4: [.372, .27] };
const initialsOf = c => String(c.initials || String(c.author || '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => Array.from(w)[0]).join('') || '').toUpperCase().slice(0, 2);
const splitBadge = b => { const m = String(b ?? '').trim().match(/^(\D{0,3}?\d[\d,]*(?:\.\d+)?[^\s\d]*)\s*(.*)$/u); return m && parseFigure(m[1]) ? { fig: m[1], label: m[2] } : null; };

export default function build({ data: d = {}, images = {}, esc: e = esc, width: W = 1920, height: H = 1080, portrait, safe, imageSize = () => null }) {
  const isAuthor = arguments[0].authored, defaults = isAuthor ? emptyCopy(stockDefaults) : stockDefaults;
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5;
  const S = safe || (P ? { top: 168, bottom: 380, side: 56 } : { top: 68, bottom: 168, side: 80 });
  const list = (Array.isArray(d.comments) && d.comments.length ? d.comments : defaults.comments).slice(0, 6).map((c, i) => ({ ...c, i, author: String(c?.author ?? ''), text: String(c?.text ?? ''), likes: String(c?.likes ?? ''), src: images[`av${i}`] || c?.avatar || '' })), n = list.length;
  const flagged = list.filter(c => c.featured), front = (flagged.length ? flagged : list.filter(c => c.src).length ? list.filter(c => c.src) : list).slice(0, 2);
  const whole = String(d.badge ?? defaults.badge ?? ''), badge = splitBadge(whole);

  const face = (c, w, h, zoom = 1) => { if (!c.src) return `<b class="ck-type cw-ini" style="font-size:${(h * .44).toFixed(0)}px">${e(initialsOf(c))}</b>`; const key = `av${c.i}`, given = d.positions?.[key], s = isAuthor || given !== undefined ? [Number(given ?? 50) / 100, .33] : SEAT[key] || [.5, .33]; return slotMedia(c.src, { cls: 'ck-take', key, alt: c.author || 'Viewer', style: place(imageSize(key), w, h, { x: s[0], y: s[1] }, { x: .5, y: .44, zoom }).css }); };

  // The wall. At rest its supplied comments sit under the total, two columns half a card apart.
  const side = P ? 40 : slim ? 50 : 84, gx = P ? 18 : 28, gy = P ? 18 : 24, cw = (W - side * 2 - gx) / 2, cols = [list.filter((_, i) => !(i % 2)), list.filter((_, i) => i % 2)], most = Math.max(cols[0].length, 1);
  const zone = P ? { t: tall ? 590 : 372, b: H - S.bottom + 14 } : { t: slim ? 280 : 326, b: H - S.bottom + 34 }, ch = Math.min(P ? 270 : 212, (zone.b - zone.t - gy * (most - .5)) / (most + .32)), pitch = ch + gy, av = P ? Math.min(92, ch * .38) : ch * .62;
  const lkS = P ? 34 : 42, lkW = Math.max(...list.map(c => (c.likes ? (widthOf(c.likes) + .95) * lkS + 12 : 0)));
  const tw = P ? cw - 56 : cw - av - ch * .53 - lkW - 44, sizes = list.map(c => setType(c.text, { w: tw, max: P ? 62 : 74, lines: 2, h: P ? ch - av - 44 : ch * .56, lh: 1.02 })), as = P ? 32 : 36;
  const wallH = most * pitch, midY = (zone.t + zone.b) / 2;
  const card = (c, real) => { const t = setType(c.text, { w: tw, max: Math.min(...sizes.map(x => x.size)) * 1.12, lines: 2, h: P ? ch - av - 44 : ch * .56, lh: 1.02 }), who = `<span class="cw-av">${face(c, av, av, 1.7)}</span>`, name = `<span class="ck-type cw-author">${e(c.author)}</span>`, like = c.likes ? `<span class="cw-like">${HEART}<b class="ck-type" data-roll>${e(c.likes)}</b></span>` : '', body = `<span class="ck-type cw-text" style="font-size:${t.size}px">${t.rows.map(r => `<span class="ck-row">${e(r)}</span>`).join('')}</span>`;
    return `<div class="cw-card${real ? '' : ' is-echo'}"${real ? ` id="cw-c-${c.i}"` : ' aria-hidden="true"'}>${P ? `<div class="cw-top">${who}${name}${like}</div>${body}` : `${who}<div class="cw-mid">${body}${name}</div>${like}`}</div>`; };
  const V = P ? 1050 : 1000, brake = 2.02, slow = .92, travel = V * (brake + slow / 2);
  // Copies of the same comments fill the run. They fade as the wall stops, so only the supplied ones remain.
  const column = (k) => { const own = cols[k].length ? cols[k] : [], src = own.length ? own : list, h = src.length * pitch, more = Math.ceil((travel + H * .9) / h), few = Math.ceil(H * .8 / h), echo = m => Array.from({ length: m }, () => src.map(c => card({ ...c, src: '' }, false)).join('')).join(''); const lead = k ? few : more, tail = k ? more : few;
    return `<div class="ck-abs cw-col" id="cw-col-${k}" style="left:${(side + k * (cw + gx)).toFixed(1)}px;width:${cw.toFixed(1)}px;top:${(midY - wallH / 2 + k * pitch * .32 - lead * h - pitch * .1).toFixed(1)}px">${echo(lead)}${own.map(c => card(c, true)).join('')}${echo(tail)}</div>`; };

  // The total starts across the frame and docks above the wall.
  const f0 = badge ? badge.fig : whole, unit = Math.max(.6, Array.from(f0).reduce((w, c) => w + (/\d/.test(c) ? .47 : widthOf(c)), 0));
  const ns = Math.floor(Math.min(P ? 420 : 520, (W - (P ? 110 : 260)) / unit)), fig = badge ? reel(f0, ns, { id: 'cw-num', e }) : null, nl = Math.round(ns * .98), label = badge ? badge.label : '';
  const ls0 = label ? setType(label, { w: W - 160, max: ns * .44, lines: 1 }).size : 0, dockW = W - side * 2;
  const k1 = P ? Math.min(.62, dockW / (unit * ns), (zone.t - (tall ? 158 : 66)) * .66 / nl) : Math.min(.62, 262 / nl, dockW * .5 / (unit * ns)), dn = { x: side, y: P ? (tall ? 150 : 58) : 50 }, big = { x: (W - unit * ns) / 2, y: H * (P ? .4 : .47) - nl * (label ? .72 : .5) };
  const inline = !P, lx = inline ? dn.x + unit * ns * k1 + 34 : dn.x + 4, lw = inline ? W - side - lx : dockW, l1 = label ? setType(label, { w: lw, max: inline ? ns * k1 * .8 : tall ? 140 : 92, lines: 1 }).size : 0, ly = inline ? dn.y + nl * k1 * .86 - l1 * .86 : dn.y + nl * k1 + 2;
  const lb = { x: (W - widthOf(label) * ls0) / 2, y: big.y + nl * .98 };

  // Featured comments, seen close.
  const solo = front.length === 1, fh = (P ? (tall ? 428 : 330) : slim ? 256 : 280) * (solo ? (P ? 1.25 : 1.4) : 1), fw = P ? W - 80 : W * (solo ? (slim ? .93 : .86) : slim ? .82 : .66), gap = P ? 26 : 26, fy0 = (zone.t + zone.b - (P ? 0 : -14) - fh * front.length - gap * (front.length - 1)) / 2, fa = P ? fh * .9 : fh * 1.06;
  const spot = c => { const k = c.i % 2, r = Math.floor(c.i / 2); return { x: side + k * (cw + gx) + cw / 2, y: midY - wallH / 2 + k * pitch * .32 - pitch * .1 + r * pitch + ch / 2 }; };
  const step = 4.12, r2 = v => +v.toFixed(2);
  return {
    duration: 6.6,
    noAutocentre: true,
    html: `
<div class="ck cw-wrap" id="cw-world">
  <div class="ck-abs cw-haze" id="cw-haze"><div class="ck-abs cw-plane" id="cw-plane">${column(0)}${column(1)}</div></div>
  ${badge ? `<span class="ck-abs ck-type cw-read" style="left:${r2(dn.x)}px;top:${r2(dn.y)}px">${e(whole)}</span>` : ''}
  <i class="ck-shade cw-scrim" id="cw-scrim"></i>
  <div class="ck-abs cw-head" id="cw-head" style="left:0;top:0">${fig ? fig.html : `<span class="ck-type" style="font-size:${ns}px;line-height:1;white-space:nowrap">${e(whole)}</span>`}</div>
  ${label ? `<span class="ck-abs ck-type cw-lbl" id="cw-lbl" style="left:0;top:0;font-size:${r2(ls0)}px">${e(label)}</span>` : ''}
  ${front.map((c, j) => { const y = fy0 + j * (fh + gap), x = P ? 40 : front.length === 1 ? (W - fw) / 2 : j ? W - side - fw : side, pad = P ? 40 : 54, w = fw - fa - pad - (P ? 34 : 60), t = setType(c.text, { w, max: P ? 104 : 142, lines: solo || P ? 4 : 2, h: fh * .66, lh: 1 }), a = setType(c.author, { w: w - (P ? 150 : 210), max: P ? 44 : 52, lines: 1 }).size;
      return `<article class="ck-abs cw-front" id="cw-f-${j}" style="left:${r2(x)}px;top:${r2(y)}px;width:${r2(fw)}px;height:${fh}px"><div class="cw-face" style="width:${r2(fa)}px">${face(c, fa, fh, P ? 1.25 : 1.3)}</div><div class="cw-say" style="padding-left:${pad}px"><span class="ck-type" style="font-size:${t.size}px;line-height:1">${t.rows.map(r => `<span class="ck-row">${e(r)}</span>`).join('')}</span><div class="cw-sign" style="font-size:${a}px"><span class="ck-type">${e(c.author)}</span>${c.likes ? `<span class="cw-like is-front">${HEART}<b class="ck-type" data-roll>${e(c.likes)}</b></span>` : ''}</div></div></article>`; }).join('')}
</div>`,
    css: `${cutCSS}${objectCSS}
.cw-wrap{transform-origin:50% 55%}
.cw-haze,.cw-plane{inset:0}.cw-plane{transform-origin:50% ${r2(midY / H * 100)}%}
.cw-col{display:flex;flex-direction:column}
.cw-card{flex:none;position:relative;height:${r2(ch)}px;margin-bottom:${gy}px;padding:${P ? '22px 26px 18px 28px' : `0 34px 0 ${r2(ch * .19)}px`};display:flex;${P ? 'flex-direction:column;justify-content:space-between' : `align-items:center;gap:${r2(ch * .17)}px`};background:color-mix(in srgb,var(--canvas-ink) 11%,var(--bg));color:var(--canvas-ink);white-space:nowrap}
.cw-top{display:flex;align-items:center;gap:18px}.cw-top .cw-like{margin-left:auto}
.cw-av{position:relative;flex:none;width:${r2(av)}px;height:${r2(av)}px;border-radius:50%;overflow:hidden;background:color-mix(in srgb,var(--canvas-ink) 22%,var(--bg))}
.cw-ini{position:absolute;inset:0;display:grid;place-items:center;line-height:1}
.cw-mid{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}.cw-text{display:block;line-height:1.02}
.cw-author{font-size:${as}px;line-height:1.1;color:color-mix(in srgb,var(--canvas-ink) 66%,var(--bg))}
.cw-like{flex:none;display:inline-flex;align-items:center;gap:9px;font-size:${lkS}px;color:color-mix(in srgb,var(--canvas-ink) 66%,var(--bg))}.cw-like b{font-weight:400;line-height:1}.cw-heart{width:.86em;height:.86em}
.cw-scrim{left:${r2(W * .5 - W * (P ? .78 : .56))}px;width:${r2(W * (P ? 1.56 : 1.12))}px;top:${r2(big.y - nl * .42)}px;height:${r2(nl * (label ? 2.3 : 1.84))}px;background:radial-gradient(closest-side,color-mix(in srgb,var(--bg) 92%,transparent) 34%,color-mix(in srgb,var(--bg) 62%,transparent) 66%,transparent)}
.cw-read{font-size:60px;color:transparent;white-space:nowrap}
.cw-head{color:var(--canvas-ink);transform-origin:0 0}.cw-lbl{color:var(--canvas-ink);line-height:1;white-space:nowrap;transform-origin:0 0}
.cw-front{display:flex;background:var(--canvas-ink);color:var(--bg);transform-origin:50% 50%;box-shadow:0 50px 70px -34px rgb(0 0 0/.66)}
.cw-face{position:relative;flex:none;height:100%;overflow:hidden;background:color-mix(in srgb,var(--bg) 26%,var(--canvas-ink))}
.cw-say{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:${P ? 16 : 14}px;white-space:nowrap}
.cw-sign>*{white-space:nowrap}.cw-sign{display:flex;align-items:center;gap:.7em;line-height:1.1}.cw-sign>.ck-type{color:color-mix(in srgb,var(--bg) 68%,var(--canvas-ink))}
.cw-like.is-front{font-size:1em;color:var(--bg);padding:.06em .5em .1em .36em;position:relative;isolation:isolate;color:var(--accent-ink)}.cw-like.is-front::before{content:'';position:absolute;inset:0;z-index:-1;background:var(--accent);transform:skewX(-8deg)}
`,
    js: cutJS(6.6, `
const K=CUT.keyed,V=${V},tb=${brake},sl=${slow},step=${step};
// Constant speed, then a brake with a short recoil. The two columns mirror each other.
const run=t=>t<tb?V*(sl/2+tb-t):t<tb+sl?V*sl/2*(1-(t-tb)/sl)**2:-9*Math.exp(-(t-tb-sl)*7)*Math.sin((t-tb-sl)*17);
add('#cw-col-0',{y:t=>run(t)});add('#cw-col-1',{y:t=>-run(t)});
add('#cw-plane',{rx:[[0,${P ? 44 : 50}],[1.9,${P ? 40 : 44},'lin'],[3.1,${P ? 7 : 9},'io'],[6.6,${P ? 4 : 5},'lin']],r:[[0,${P ? -17 : -15}],[1.9,${P ? -14 : -12},'lin'],[3.1,-2.2,'io'],[6.6,-1.4,'lin']],s:[[0,${P ? 1.34 : 1.2}],[1.9,${P ? 1.26 : 1.14},'lin'],[3.1,1,'io'],[step,1.012,'lin'],[step+.6,.95,'soft'],[6.6,.94,'lin']],y:[[0,-60],[3.1,0,'io']],lens:${P ? 1900 : 2000},shutter:0});
add('#cw-haze',{o:[[0,0],[.3,.5,'lin'],[2.1,.42,'lin'],[2.44,.24,'soft'],[3.02,.24],[3.36,1,'soft'],[step,1],[step+.5,.26,'soft']],blur:[[0,2],[2.1,3],[2.44,6,'soft'],[3.0,6],[3.32,0,'soft'],[step,0],[step+.6,5,'soft']],shutter:0});
add('.is-echo',{o:[[2.3,1],[2.96,0,'soft']]});
// The wall only turns sharp once the total has reached its seat.
add('#cw-scrim',{o:[[.12,0],[.4,1,'lin'],[2.46,1],[2.84,0,'soft']]});
// The total rolls while the wall runs and seats itself as the wall stops.
${fig ? fig.js(.34, 2.4) : ''}
add('#cw-head',{x:[[2.42,${r2(big.x)}],[2.88,${r2(dn.x)},'whip']],y:[[.12,${r2(big.y + 60)}],[.7,${r2(big.y)},'out'],[2.42,${r2(big.y - 8)},'lin'],[2.88,${r2(dn.y)},'whip']],s:[[.12,1.06],[.7,1,'out'],[2.42,1.02,'lin'],[2.88,${k1.toFixed(4)},'whip']],o:[[.12,0],[.3,1,'lin']]});
${label ? `add('#cw-lbl',{x:[[2.42,${r2(lb.x)}],[2.86,${r2(lx)},'whip']],y:[[.66,${r2(lb.y + 90)}],[1.16,${r2(lb.y)},'out'],[2.6,${r2(lb.y - 6)},'lin'],[3.04,${r2(ly)},'whip']],s:[[2.42,1],[2.9,${(l1 / ls0).toFixed(4)},'whip']],o:[[.66,0],[.86,1,'lin']]});` : ''}
${front.map((c, j) => { const p = spot(c), x = P ? 40 : front.length === 1 ? (W - fw) / 2 : j ? W - side - fw : side, y = fy0 + j * (fh + gap), a = r2(step + j * .26);
      return `add('#cw-c-${c.i}',{o:[[${a - .01},1],[${a},0,'hold']]});
add('#cw-f-${j}',{o:[[${a - .01},0],[${a},1,'hold']],x:[[${a},${r2(p.x - x - fw / 2)}],[${r2(a + .62)},0,'over']],y:[[${a},${r2(p.y - y - fh / 2)}],[${r2(a + .62)},0,'over']],sx:[[${a},${(cw / fw).toFixed(4)}],[${r2(a + .56)},1,'over']],sy:[[${a},${(ch / fh).toFixed(4)}],[${r2(a + .6)},1,'over']],r:[[${a},-2.2],[${r2(a + .7)},${j ? .7 : -.9},'over'],[6.6,${j ? .3 : -.4},'lin']]});`; }).join('\n')}
add('#cw-world',{s:[[0,1],[6.6,1.014,'lin']],dy:sum(hit(2.42,7,6.5,9)${front.map((_, j) => `,hit(${r2(step + j * .26 + .34)},4,7,11)`).join('')}),shutter:0});
`),
  };
}

export const inputs = {
  "required": [
    "badge",
    "comments"
  ],
  "copyFields": [],
  "extra": [
    "positions"
  ],
  "limits": {
    "comments": [
      1,
      6
    ]
  },
  "source": "none",
  "cutout": false,
  "imageSlots": [
    "av0",
    "av4",
    "av1",
    "av2",
    "av3",
    "av5",
    "av6",
    "av7",
    "av8",
    "av9",
    "av10",
    "av11"
  ],
  "requiredImages": [],
  "repeat": [
    "comments",
    "av",
    0,
    12
  ],
  "optionalImages": [
    "av0",
    "av4",
    "av1",
    "av2",
    "av3",
    "av5",
    "av6",
    "av7",
    "av8",
    "av9",
    "av10",
    "av11"
  ],
  "guidance": "Use av0 onward in displayed comment order. Initials appear where no portrait is supplied. Mark up to two comments as featured. When a face is off center, set positions such as {\"av4\":57} as a percentage of the source width."
};

const stockDefaults=defaults;

// Stable art direction for this shot. Camera timing, copy and media remain editable.
export const design = {
  "role": "dialogue",
  "base": "glass",
  "alternate": "plain",
  "frame": "window",
  "id": 98,
  "portrait": "native",
  "anchor": "cw-head",
  "media": false,
  "light": {
    "wide": "p",
    "tall": "p",
    "cue": 0.6,
    "span": 5.35,
    "action": "both columns become legible"
  },
  "note": "Open on the wall in motion: two columns run past each other at an angle while the total rolls in front. When the columns brake, the wall turns to face the camera and every supplied comment can be read. The featured comments then step out of their own places in the wall and grow, with real faces.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "clipOpen": {
    "av0": 0,
    "av4": 0
  },
  "imageSlots": [
    "av0",
    "av4",
    "av1",
    "av2",
    "av3",
    "av5",
    "av6",
    "av7",
    "av8",
    "av9",
    "av10",
    "av11"
  ]
};
