import {emptyCopy} from '../content.mjs';
// #009 KPI Quad Strip: the first number owns the frame until the title comes down on it like a press and flattens it into a full-width band. The band is cut in proportion, and every other number stands up on its own slab at the size its share allows.
import { cutCSS, cutJS, objectCSS, reel, setType, widthOf, esc } from './_cut-kit.mjs';
import { lmBrand } from './_lm-kit.mjs';

export const meta = {
  slug: 'bs-motion-clean-kpi-quad-strip',
  name: 'KPI Quad Strip',
  category: 'data',
  duration: 6.6,
  defaultStyle: 'pitch-neon-lime',
  needsPresenter: false,
};

export const defaults = {
  titleLine1: '149 videos.',
  titleLine2: 'Four signals.',
  kpis: [
    { prefix: '', num: '149', unit: '', desc: 'Claude', brand: 'claude-color' },
    { prefix: '', num: '42', unit: '%', desc: 'OpenAI', brand: 'openai' },
    { prefix: '', num: '28', unit: '%', desc: 'Gemini', brand: 'gemini-color' },
    { prefix: '', num: '16', unit: '%', desc: 'DeepSeek', brand: 'deepseek-color' },
  ],
  sectionTitle: 'Share',
  segments: [
    { label: 'Claude', pct: 42 },
    { label: 'OpenAI', pct: 24 },
    { label: 'Gemini', pct: 18 },
    { label: 'DeepSeek', pct: 16 },
  ],
};

export default function build({ data: d = {}, esc: e = esc, theme, width: W = 1920, height: H = 1080, portrait, safe }) {
  const isAuthor = arguments[0].authored, defaults = isAuthor ? emptyCopy(stockDefaults) : stockDefaults, D = 6.6;
  const P = portrait ?? (H > W), tall = H / W > 1.6;
  const S = safe || { top: 68, bottom: 168, side: 80 }, foot = H - S.bottom, L = P ? 52 : 70;
  const txt = v => String(v ?? '').trim(), n3 = v => +v.toFixed(2), js = JSON.stringify;
  const kpi = (Array.isArray(d.kpis) && d.kpis.length ? d.kpis : defaults.kpis).slice(0, 4).map(k => ({ fig: (String(k?.prefix ?? '') + txt(k?.num) + String(k?.unit ?? '')).trim(), desc: txt(k?.desc), brand: txt(k?.brand) })), n = kpi.length;
  const seg = (Array.isArray(d.segments) && d.segments.length ? d.segments : defaults.segments).slice(0, 5).map(s => ({ label: txt(s?.label), v: Math.max(0, Number(s?.pct) || 0), pct: txt(s?.pct) + '%' })), m = seg.length;
  const title = [txt(d.titleLine1 ?? defaults.titleLine1), txt(d.titleLine2 ?? defaults.titleLine2)].filter(Boolean), section = txt(d.sectionTitle ?? defaults.sectionTitle);
  const logo = (name, size, on) => { if (!name) return ''; const s = lmBrand(name, { size, theme, onAccent: on }); return s.includes('M12 3l1.9 5.8') ? '' : s; };
  const sum = seg.reduce((a, s) => a + s.v, 0) || 1, paired = n === m && (!P || Math.min(...seg.map(s => s.v)) / sum > (tall ? .1 : .13));

  // The jaw carries the title. Its resting height is the header of the last frame.
  const fitT = rows => Math.floor(Math.min(P ? 208 : rows.length > 1 ? 96 : 138, ...rows.map(r => (W - L * 2) / (widthOf(r) + .06)))), over = P && fitT(title) < 116;
  const tRows = over ? setType(title.join(' '), { w: W - L * 2, h: H * .2, max: 150, lines: 3, lh: .98 }).rows : P || widthOf(title.join(' ')) * 96 > W - L * 2 ? title : [title.join('\u00a0 ')];
  const ts = fitT(tRows), tTop = P ? (tall ? 148 : 44) : 34, jaw = Math.round(tTop + tRows.length * ts * .98 + (P ? 34 : 26));

  // Slabs keep their true share of the band: widths in a wide frame, heights in a tall one.
  const gap = P ? 8 : 9, band = P ? (paired ? { y: jaw + (tall ? 26 : 18), h: foot + 14 - jaw - (tall ? 26 : 18) } : { y: jaw + (foot - jaw) * .52, h: (foot - jaw) * .48 + 10 }) : { y: H * (P ? 0 : .665), h: H - H * .665 + 20 };
  let run = 0;
  const slab = seg.map((s, i) => { const span = (P ? band.h : W) - gap * (m - 1), size = Math.max(2, span * s.v / sum), at = run; run += size + gap; return P ? { x: 0, y: band.y + at, w: W, h: size } : { x: at, y: band.y, w: size, h: band.h }; });

  // Each number is as large as its place allows. Very small shares keep a readable minimum and lean over their neighbour.
  const label = P ? 58 : 60, pad = P ? 16 : 26;
  let cols;
  if (P && paired) cols = slab.map(s => ({ x: L, y: s.y, w: W * .56 - L, h: s.h }));
  else if (P) { const rh = (band.y - jaw - 40) / Math.ceil(n / 2); cols = kpi.map((_, i) => ({ x: L + (i % 2) * (W - L * 2) / 2, y: jaw + 20 + Math.floor(i / 2) * rh, w: n === 1 ? W - L * 2 : (W - L * 2) / 2 - 24, h: rh })); }
  else { const w0 = paired ? slab.map(s => s.w) : kpi.map((k, i) => (widthOf(k.fig) + .25) * [1, .84, .76, .7][i]), t0 = w0.reduce((a, b) => a + b, 0), least = W * .135, w1 = w0.map(w => Math.max(least, w / t0 * W)), over = w1.reduce((a, b) => a + b, 0) - W, slack = w1.reduce((a, w) => a + w - least, 0) || 1; let x = 0; cols = w1.map(w => { const c = w - over * (w - least) / slack, v = { x: x + (x ? 14 : L), y: jaw, w: c - (x ? 26 : L + 14) - (x + c > W - 4 ? 34 : 0), h: band.y - jaw }; x += c; return v; }); }
  const cap = .76, fig = kpi.map((k, i) => { const c = cols[i], em = Array.from(k.fig).reduce((a, q) => a + (/\d/.test(q) ? .468 : widthOf(q)), 0) || 1, room = P && paired ? c.h * .98 : c.h - (k.desc || k.brand ? label * 1.5 : 0) - 24; return Math.floor(Math.min(c.w / em, room / (P && paired ? 1 : cap + .06), P ? 420 : 620)); });
  const reels = kpi.map((k, i) => reel(k.fig, fig[i], { id: 'kq-n' + i, e }));
  // The digits sit on the slab: the font keeps about an eighth of its size under the baseline.
  const base = kpi.map((_, i) => P && paired ? cols[i].y + (cols[i].h - fig[i] * .98) / 2 : (P ? cols[i].y + cols[i].h : band.y) - fig[i] * (/[,$\u20ac\u00a5()\u2e80-\u9fff]/.test(kpi[i].fig) ? .97 : .882));
  const gEm = Array.from(kpi[0].fig).reduce((a, q) => a + (/\d/.test(q) ? .468 : widthOf(q)), 0) || 1, gs = Math.floor(Math.min((W - L * (P ? 1.4 : 2)) / gEm, H * (P ? .5 : 1.13))), giant = reel(kpi[0].fig, gs, { id: 'kq-g', e });
  const gy = P ? jaw + (foot - jaw - gs * .98) * .5 : (H - gs * .98) * .5 - gs * .01, gx = (W - giant.width) / 2;
  // While the number still stands, the pressed band is lower than the final one in a tall frame.
  const flat = P ? { y: foot + 14 - 250, h: 250 } : band;

  // In a tall frame the heading of the split shares the largest slab with that slab's own two lines.
  const wide = slab.reduce((a, s, i) => (s.w * s.h > slab[a].w * slab[a].h ? i : a), 0), share = P && paired && section && slab[wide].h > 290 ? Math.min(100, slab[wide].h * .26, W * .4 / (widthOf(section) + .1)) : 0, sink = i => (share && i === wide ? share * .56 : 0);
  // Thin slabs keep a readable line. Lines that would touch are pushed up, never down into the captions.
  const lines = P ? slab.map((s, i) => ({ y: s.y + s.h / 2, a: Math.max(paired ? 26 : 38, Math.min(paired ? 82 : 84, s.h * (paired ? .36 : .72), (paired ? W * .4 : W * .5) / (widthOf(seg[i].label + ' ' + seg[i].pct) + .1))) })) : [];
  for (let i = lines.length - 1; i > 0 && !paired; i--) { if (i === lines.length - 1) lines[i].y = Math.min(lines[i].y, foot + 14 - lines[i].a * .5); lines[i - 1].y = Math.min(lines[i - 1].y, lines[i].y - (lines[i].a + lines[i - 1].a) * .52); }
  const say = slab.map((s, i) => {
    const on = i === 0, up = !P && s.w < 150, t = up ? Math.min(54, s.w * .74, (foot - band.y - 30) / (widthOf(seg[i].label + ' ' + seg[i].pct) + .2)) : 0;
    if (up) return { up, html: `<div class="ck-abs ck-type kq-up" style="left:${Math.min(s.x + s.w / 2, W - Math.max(24, t) * .7 - 6).toFixed(0)}px;top:${(foot - 14).toFixed(0)}px;font-size:${Math.max(24, t).toFixed(0)}px">${e(seg[i].label)} ${e(seg[i].pct)}</div>` };
    if (P) { const a = lines[i].a; return { html: `<div class="ck-abs ck-type kq-say is-p" style="right:${L}px;top:${(paired ? s.y + s.h / 2 + 4 + sink(i) : lines[i].y - a * .52).toFixed(0)}px;font-size:${a.toFixed(0)}px">${e(seg[i].label)} <b>${e(seg[i].pct)}</b></div>` }; }
    const w = s.w - pad * 1.5 - (i === m - 1 ? 24 : 0), a = Math.min(66, w / (widthOf(seg[i].label) + .05)), b = Math.min(136, w / (widthOf(seg[i].pct) + .05));
    return { html: `<div class="ck-abs ck-type kq-say" style="left:${(s.x + (i ? pad : L)).toFixed(0)}px;top:${(band.y + 22).toFixed(0)}px"><span style="font-size:${a.toFixed(0)}px">${e(seg[i].label)}</span><b style="font-size:${b.toFixed(0)}px">${e(seg[i].pct)}</b></div>` };
  });
  // The heading of the split takes the widest slab, against its right edge.
  const room = P ? (paired && !share ? 0 : W * .4) : slab[wide].w - L - Math.max(widthOf(seg[wide].pct) * 136, widthOf(seg[wide].label) * 66) - 70;
  const sf = section ? Math.min(P ? share || slab[wide].h * .5 : 112, room / (widthOf(section) + .1)) : 0, secOK = sf >= 34;
  const secPos = P ? { r: paired ? L : W - L - (widthOf(section) + .06) * sf, y: paired ? slab[wide].y + slab[wide].h / 2 - Math.min(82, slab[wide].h * .36) * 1.24 - sf * .5 : slab[wide].y + slab[wide].h / 2 - sf * .54 } : { r: W - slab[wide].x - slab[wide].w + 34, y: foot - sf * 1.14 };

  const spin = P ? 1.22 : 1.18, slam = 1.66, open = slam + .3, cut0 = P ? 2.2 : 2.02, cut = slab.slice(1).map((_, i) => +(cut0 + [0, .5, 1.06, 1.42][i]).toFixed(2)), stand = kpi.map((_, i) => +(cut0 + (P ? .12 : .1) + [0, .56, 1.12, 1.6][i]).toFixed(2)), last = Math.max(stand[n - 1] + .62, 4.2);
  const tone = i => i === 0 ? 'var(--accent)' : `color-mix(in srgb,var(--canvas-ink) ${[0, 36, 27, 19, 13][i]}%,var(--bg))`;
  const desc = kpi.map((k, i) => { if (!k.desc && !k.brand) return ''; const c = cols[i], on = P && paired && i === 0, big = P && paired ? Math.min(82, c.h * .36) : label, wmax = P && paired ? W * .4 : c.w, f0 = Math.min(big, wmax / (widthOf(k.desc) + (logo(k.brand, 9) ? 1.35 : 0) + .05)), pos = P && paired ? `right:${L}px;top:${(c.y + c.h / 2 - f0 * 1.14 + sink(i)).toFixed(0)}px` : `left:${c.x.toFixed(0)}px;top:${(base[i] + fig[i] * .98 * .1 - f0 * 1.36).toFixed(0)}px`; return `<div class="ck-abs ck-type kq-desc${on ? ' is-on' : ''}" data-i="${i}" style="${pos};font-size:${f0.toFixed(0)}px">${logo(k.brand, Math.round(f0 * 1.02), on)}<span>${e(k.desc)}</span></div>`; });
  return {
    duration: D,
    noAutocentre: true,
    wrapContent: true,
    ...(d.surface && d.surface !== 'auto' ? {} : { shot: { surface: 'plain' } }),
    html: `
<div class="ck kq-root" id="kq-root">
  ${slab.map((s, i) => `<i class="ck-abs kq-slab" data-i="${i}" style="left:${s.x.toFixed(2)}px;top:${s.y.toFixed(2)}px;width:${s.w.toFixed(2)}px;height:${s.h.toFixed(2)}px;background:${tone(i)}"></i>`).join('')}
  ${say.map((s, i) => `<div class="kq-txt${i ? '' : ' is-on'}" data-i="${i}">${s.html}</div>`).join('')}
  ${secOK ? `<div class="ck-abs ck-type kq-sec${wide === 0 ? ' is-on' : ''}" id="kq-sec" style="right:${secPos.r.toFixed(0)}px;top:${secPos.y.toFixed(0)}px;font-size:${sf.toFixed(0)}px">${e(section)}</div>` : ''}
  <i class="ck-abs kq-whole" id="kq-whole" style="top:${band.y.toFixed(1)}px;height:${band.h.toFixed(1)}px"></i>
  <div class="ck-abs kq-giant" id="kq-giant" style="left:${gx.toFixed(0)}px;top:${gy.toFixed(0)}px;width:${giant.width.toFixed(0)}px;height:${(gs * .98).toFixed(0)}px">${giant.html}</div>
  ${kpi.map((k, i) => `<div class="ck-abs kq-fig${P && paired && i === 0 ? ' is-on' : ''}" data-i="${i}" style="left:${cols[i].x.toFixed(0)}px;top:${base[i].toFixed(0)}px;width:${reels[i].width.toFixed(0)}px;height:${(fig[i] * .98).toFixed(0)}px">${reels[i].html}</div>`).join('')}
  ${desc.join('')}
  <div class="ck-abs kq-jaw" id="kq-jaw" style="height:${H}px;top:${jaw - H}px"><i class="ck-abs kq-lip"></i><h1 class="ck-abs ck-type kq-title" style="left:${L}px;bottom:${P ? 30 : 20}px;font-size:${ts}px">${tRows.map(r => `<span class="ck-row">${e(r)}</span>`).join('')}</h1></div>
  ${cut.map((_, i) => `<i class="ck-abs kq-knife" data-i="${i}" style="${P ? `left:0;top:${(slab[i + 1].y - gap / 2 - 6).toFixed(1)}px;width:${W}px;height:12px` : `left:${(slab[i + 1].x - gap / 2 - 6).toFixed(1)}px;top:0;width:12px;height:${H}px`}"></i>`).join('')}
</div>`,
    css: `${cutCSS}${objectCSS}
#kq-root .ck-fix{white-space:pre}
.kq-giant{color:var(--accent);transform-origin:50% 100%}
.kq-slab{transform-origin:${P ? '0 50%' : '50% 100%'}}
.kq-whole{left:0;width:${W}px;background:var(--accent);transform-origin:50% 100%}
.kq-fig{color:var(--canvas-ink);transform-origin:0 86%}.kq-fig.is-on,.kq-desc.is-on,.kq-txt.is-on,.kq-sec.is-on{color:var(--accent-ink)}
.kq-desc{display:flex;align-items:center;gap:.24em;white-space:nowrap;color:var(--canvas-ink);line-height:1.1}.kq-desc span{white-space:nowrap}
.kq-txt{color:var(--canvas-ink)}.kq-say{white-space:nowrap;line-height:1}.kq-say span,.kq-say b{display:block;font-weight:400;white-space:nowrap}.kq-say.is-p b{display:inline}
.kq-up{transform:rotate(-90deg) translateY(-54%);transform-origin:0 0;white-space:nowrap;line-height:1.04}
.kq-sec{white-space:nowrap;line-height:1.04}
.kq-jaw{left:0;width:${W}px;background:color-mix(in srgb,var(--canvas-ink) 11%,var(--bg));color:var(--canvas-ink)}
.kq-lip{left:0;right:0;bottom:0;height:7px;background:color-mix(in srgb,var(--canvas-ink) 46%,var(--bg))}
.kq-title{margin:0;line-height:.98;white-space:nowrap}
.kq-knife{background:${'var(--canvas-ink)'}}
`,
    js: cutJS(D, `
const K=CUT.keyed,W=${W},H=${H},band=${js({ y: n3(band.y), h: n3(band.h) })},flat=${js({ y: n3(flat.y), h: n3(flat.h) })};
${giant.js(P ? .12 : .02, spin)}
// The jaw: rests above the frame, comes down on the number, bounces and withdraws to the header.
const jaw=t=>K([[0,${P ? 0 : n3(-jaw - 30)}],[${slam - .26},${P ? 0 : n3(-jaw - 30)}],[${slam - .16},${P ? -34 : n3(-jaw - 60)},'soft'],[${slam},${n3(flat.y - jaw)},'drop'],[${slam + .13},${n3(flat.y - jaw)}],[${open + .24},0,'${P ? 'io' : 'soft'}']],t);
add('#kq-jaw',{y:jaw,shutter:.45});
const top0=${n3(gy + gs * .14)},bot0=${n3(gy + gs * .87)};
// The number can only go down and sideways: its top edge is wherever the jaw is.
add('#kq-giant',{each(el,t){const edge=${jaw}+jaw(t),press=Math.max(0,Math.min(1,(edge-top0)/(flat.y-top0))),bot=bot0+(flat.y+flat.h-bot0)*press,sy=Math.max(.02,(bot-Math.max(top0,edge))/(bot0-top0)),sx=1+${n3(W / giant.width * 1.05 - 1)}*press*press;
 el.style.transform='translate(0px,'+(bot-${n3(gy + gs * .98)}+${n3(gs * .11)}*sy).toFixed(1)+'px) scale('+sx.toFixed(4)+','+sy.toFixed(4)+')';},o:[[${slam - .005},1],[${slam + .005},0,'hold']]});
add('#kq-whole',{each(el,t){const p=K([[${slam + .1},0],[${slam + .5},1,'over']],t),y=flat.y+(band.y-flat.y)*p,h=flat.h+(band.h-flat.h)*p;el.style.top=y.toFixed(1)+'px';el.style.height=h.toFixed(1)+'px';},sx:[[${slam},.97],[${slam + .1},1,'out']],o:[[${slam - .005},0],[${slam + .005},1,'hold'],[${cut[0] ?? slam + .52},1],[${(cut[0] ?? slam + .52) + .005},0,'hold']]});
const cut=${js(cut)},stand=${js(stand)};
// A cut colors everything behind the blade. The next one takes the rest of it.
add('.kq-slab',(el)=>{const i=+el.dataset.i,t0=i?cut[i-1]:cut[0]??${slam + .52},next=cut[i];return {o:t=>t<t0?0:1,shutter:0,
 each(e,t){const more=i&&next!==undefined&&t<next;${P ? `e.style.height=(more?${n3(band.y + band.h)}-parseFloat(e.style.top):${js(slab.map(s => n3(s.h)))}[i]).toFixed(1)+'px'` : `e.style.width=(more?W-parseFloat(e.style.left)+4:${js(slab.map(s => n3(s.w)))}[i]+(i===${m - 1}?4:0)).toFixed(1)+'px'`};if(!i&&next!==undefined&&t<next)e.style.opacity=0;},
 dx:t=>${P ? '0' : `i?CUT.hit(t0,14,4,9)(t):CUT.hit(cut[0]??9,-8,4,9)(t)`},dy:t=>${P ? `i?CUT.hit(t0,12,4,9)(t):CUT.hit(cut[0]??9,-8,4,9)(t)` : `stand[i]!==undefined&&${paired}?CUT.hit(stand[i]+.16,12,4.5,8)(t):0`}};});
add('.kq-knife',(el)=>{const i=+el.dataset.i,c=cut[i];return ${P ? `{x:[[c-.12,-W-40],[c,0,'in'],[c+.02,0],[c+.14,W+40,'out']],o:[[c-.13,0],[c-.12,1,'hold'],[c+.14,1],[c+.15,0,'hold']]}` : `{y:[[c-.12,-H-40],[c,0,'in'],[c+.03,0],[c+.18,-H-40,'soft']],o:[[c-.13,0],[c-.12,1,'hold'],[c+.18,1],[c+.19,0,'hold']]}`};});
add('.kq-txt',(el)=>{const i=+el.dataset.i,a=(i?cut[i-1]:${(cut[0] ?? slam + .5)})+${P ? '.3' : '.22'}+i*.05;return {o:[[a,0],[a+.12,1,'lin']],y:[[a,${P ? 0 : 46}],[a+.4,0,'out']],x:[[a,${P ? 90 : 0}],[a+.4,0,'out']]};});
// Numbers stand up out of the slab and it gives under them.
add('.kq-fig',(el)=>{const i=+el.dataset.i,a=stand[i];return {sy:[[a,.03],[a+.4,1,'over']],sx:[[a,1.12],[a+.34,1,'out']],o:[[a-.01,0],[a,1,'hold']],shutter:0};});
add('.kq-desc',(el)=>{const i=+el.dataset.i,a=stand[i]+.26;return {${P && paired ? `x:[[a,120],[a+.42,0,'out']]` : `y:[[a,70],[a+.42,0,'out']]`},o:[[a,0],[a+.12,1,'lin']]};});
${secOK ? `add('#kq-sec',{x:[[${n3(last)},${P ? 200 : 160}],[${n3(last + .4)},0,'out']],o:[[${n3(last)},0],[${n3(last + .12)},1,'lin']]});` : ''}
add('#kq-root',{dy:sum(hit(${slam},${P ? 22 : 26},6,7),${cut.map(c => `hit(${c},5,8,12)`).concat('0').join(',')}),shutter:0});
${reels.map((r, i) => r.js(i ? stand[i] - .1 : stand[0] - .5, i ? stand[i] + .62 : stand[0] - .1)).join('')}
`),
  };
}

export const inputs = {
  "required": [
    "titleLine1",
    "titleLine2",
    "kpis",
    "sectionTitle",
    "segments"
  ],
  "copyFields": [],
  "extra": [],
  "limits": {
    "kpis": [
      1,
      4
    ],
    "segments": [
      1,
      5
    ]
  },
  "source": "none",
  "cutout": false,
  "imageSlots": [],
  "requiredImages": [],
  "optionalImages": [],
  "guidance": "Use sectionTitle as the key for the segmented total. The four readings above retain their own units."
};

const stockDefaults=defaults;

// Stable art direction for this shot. Camera timing, copy and media remain editable.
export const design = {
  "role": "readout",
  "base": "rules",
  "alternate": "grid",
  "frame": "canvas",
  "id": 9,
  "portrait": "native",
  "anchor": "kq-root",
  "media": false,
  "light": {
    "wide": "i",
    "tall": "i",
    "cue": 0.6,
    "span": 5.35,
    "action": "readings reconcile with the whole"
  },
  "note": "Give the first number the whole frame. Bring the title down on it like a press so it is flattened into one full-width band, then cut the band in true proportion. Every other number stands up on its own slab, as large as its share allows, and the slab gives under it.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "imageSlots": [],
  "clipOpen": {}
};
