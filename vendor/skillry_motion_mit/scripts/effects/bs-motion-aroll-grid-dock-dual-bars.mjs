import {emptyCopy} from '../content.mjs';
// #118 Presenter Grid Dock Bars: a race. Two tracks run across the speaker's chest neck and neck, one stops, the other keeps going, and the axis stretches with it until the gap is wide enough to stamp.
import { cutCSS, cutJS, setType, typeRows, widthOf, takeTag, place, faceOf, TAN, esc } from './_cut-kit.mjs';

export const meta = {
  slug: 'bs-motion-aroll-grid-dock-dual-bars',
  name: 'Presenter Grid Dock Bars',
  category: 'overlay',
  duration: 6.2,
  defaultStyle: 'pitch-neon-lime',
  needsPresenter: true,
};

export const defaults = {
  kicker: 'Organic traffic share',
  deltaBadge: '3.4× higher',
  bars: [
    { label: 'Human-edited pages', pct: 27.4, display: '27.4%' },
    { label: 'Raw AI pages', pct: 8.1, display: '8.1%' },
  ],
};

const splitNum = raw => {
  const m = String(raw ?? '').match(/^(.*?)(\d[\d,]*(?:\.\d+)?)(.*)$/);
  if (!m) return null;
  const n = Number(m[2].replace(/,/g, ''));
  return Number.isFinite(n) ? { pre: m[1], n, post: m[3], dec: (m[2].split('.')[1] || '').length, sep: m[2].includes(',') } : null;
};

export default function build({ data: raw = {}, esc: e = esc, media, poster, mediaSize, focus, width: W = 1920, height: H = 1080, portrait, safe }) {
  const isAuthor = arguments[0].authored, defaults = isAuthor ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) };
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5;
  const S = safe || (P ? { top: 168, bottom: 380, side: 56 } : { top: 68, bottom: 168, side: 80 });
  const bars = (Array.isArray(d.bars) && d.bars.length ? d.bars : defaults.bars).slice(0, 2).map(b => {
    const shown = String(b?.display ?? `${b?.pct}%`).trim();
    return { label: String(b?.label ?? '').trim(), pct: Math.max(0, Number(b?.pct) || 0), shown, num: splitNum(shown) };
  });
  const n = bars.length, hi = Math.max(...bars.map(b => b.pct), 0) || 1, ratio = bars.map(b => b.pct / hi);
  const kicker = String(d.kicker ?? defaults.kicker ?? '').trim(), delta = String(d.deltaBadge ?? '').trim();
  const lead = ratio.indexOf(1) < 0 ? 0 : ratio.indexOf(1), slow = n > 1 ? 1 - lead : 0;

  const x0 = P ? S.side : slim ? 54 : 76, edge = W - (P ? 40 : slim ? 44 : 64), gap = P ? 20 : 14, foot = H - S.bottom + (P ? 0 : 30);
  // Two ways to carry a label: on the track itself, or as a line above it when the track is too short.
  const plan = (above, low) => {
    const lh = above ? (P ? (tall ? (low ? 66 : 78) : low ? 56 : 66) : 68) : 0, rowH = low ? (P ? (tall ? 122 : 104) : 114) : 0;
    const rh = P ? (tall ? (low ? 122 : 150) : low ? 98 : 122) : low && above ? 104 : low || above ? 128 : 162;
    const total = n * (rh + lh) + (n - 1) * gap + rowH, top = foot - total;
    const vs = Math.min(rh * .97, ...bars.map(b => (W * (P ? .4 : .34)) / widthOf(b.shown))), vw = bars.map(b => widthOf(b.shown.replace(/\d/g, '8')) * vs), pad = vs * .17 + rh * TAN / 2;
    const Lmax = Math.min(n > 1 ? 1e5 : W * .62, ...bars.map((b, i) => (ratio[i] ? (edge - pad - vw[i]) / ratio[i] : 1e5)));
    const len = ratio.map(r => r * Lmax);
    let ls, where = bars.map(() => 'above');
    if (above) ls = Math.min(lh * .84, ...bars.map(b => (W - x0 * 2) / Math.max(1, widthOf(b.label))));
    else {
      const opt = bars.map((b, i) => { const w = Math.max(.6, widthOf(b.label)), inside = (len[i] - x0 - rh * .3) / w, after = (edge - len[i] - pad - vw[i] - vs * .3) / w; return inside >= Math.min(74, after) ? ['inside', inside] : ['after', after]; });
      ls = Math.min(rh * .6, ...opt.map(o => o[1])); where = opt.map(o => o[0]);
    }
    const y = bars.map((_, i) => top + i * (rh + lh + gap) + lh);
    const free = len[slow] + pad + vw[slow] + (where[slow] === 'after' ? vs * .3 + widthOf(bars[slow].label) * ls : 0) + (P ? 26 : 44);
    const bw = edge - free, big = delta ? setType(delta, { w: bw - rh * .5, h: rh * .98, max: rh * .8, lines: 2, lh: 1 }) : null;
    return { above, low, rh, lh, top, y, vs, vw, pad, Lmax, len, ls, where, free, big };
  };
  let G = plan(P, false);
  if (!P) { const alt = plan(true, false); if (G.ls < 50 || (delta && n > 1 && G.big.rows.length > 1 && alt.big.rows.length === 1 && alt.big.size >= 80)) G = alt; }
  if (delta && (n < 2 || G.big.size < (P ? 54 : 60) || edge - G.free < 200)) G = plan(G.above, true);
  const { rh, y, vs, vw, pad, Lmax, len, ls, where } = G;

  // Badge on the free stretch between the two front ends.
  const tag = delta ? (G.low ? setType(delta, { w: W * (P ? .8 : .5), h: P ? 100 : 92, max: P ? 100 : 92, lines: 1 }) : G.big) : null;
  const tagW = tag ? Math.max(...tag.rows.map(widthOf)) * tag.size + tag.size * .62 : 0, tagH = tag ? tag.rows.length * tag.size + tag.size * .3 : 0;
  const tagX = tag ? (G.low ? edge - tagW - 10 : Math.min(edge - tagW, Math.max(G.free, (G.free + Math.max(Lmax, G.free + tagW)) / 2 - tagW / 2))) : 0;
  const tagY = tag ? (G.low ? y[n - 1] + rh + 22 : y[slow] + rh / 2 - tagH / 2) : 0;

  const size = mediaSize?.width ? mediaSize : { width: 1920, height: 1080 }, up = size.height > size.width, foc = faceOf(focus, size);
  const zoom = P ? (tall ? (up ? 1.12 : 1.04) : 1) : up ? 1.02 : slim ? 1.14 : 1.36, high = Math.max(W / size.width, H / size.height) * zoom * size.height;
  // The chin stays above the first line of the dock.
  const cam = place(size, W, H, foc, { x: P ? .5 : .69, y: Math.min(P ? .37 : .315, (G.top - 8 - high * (up ? .15 : .125)) / H), zoom });
  const from = Math.max(W - cam.w - cam.l, Math.min(-cam.l, W * (P ? .5 : .53) - cam.faceX));
  const faceW = up ? cam.w * .2 : cam.w * .092;
  const kw = P ? W - x0 * 2 : Math.max(W * .34, cam.faceX - faceW - x0 - 30), kt = P ? (tall ? 156 : 60) : S.top + 6, kh = P ? (tall ? 230 : 150) : G.top - kt - 40;
  const kick = setType(kicker, { w: kw, h: kh, max: P ? 150 : 176, lines: P ? 2 : 3, lh: 1 });

  const start = 1.02, end = 3.56, stamp = 3.98;
  return {
    duration: 6.2,
    noAutocentre: true,
    wrapContent: true,
    html: `
<div class="ck gd-root" id="gd-world">
  <div class="ck-abs gd-bg" id="gd-bg"><div class="ck-abs gd-bg" id="gd-lean" style="transform-origin:${cam.faceX.toFixed(0)}px ${cam.faceY.toFixed(0)}px">${media || poster ? takeTag({ src: media, poster, id: 'gd-pres', css: cam.css }) : ''}</div></div>
  <i class="ck-shade gd-dim" id="gd-dim"></i>
  ${kicker ? `<h1 class="ck-abs ck-type gd-kicker" style="left:${x0}px;top:${kt}px;font-size:${kick.size}px">${typeRows(kick.rows, { cls: 'gd-kw', e })}</h1>` : ''}
  ${bars.map((b, i) => `
  ${where[i] === 'above' && b.label ? `<div class="ck-abs gd-over" id="gd-lbl-${i}" style="left:${x0}px;top:${(y[i] - G.lh).toFixed(1)}px;height:${G.lh}px;font-size:${ls.toFixed(1)}px"><span class="ck-type">${e(b.label)}</span></div>` : ''}
  <div class="ck-abs gd-rail${i ? '' : ' is-lead'}" id="gd-row-${i}" style="top:${y[i].toFixed(1)}px;height:${rh}px">
    <div class="ck-abs gd-floor">${Array.from({ length: Math.ceil(W / (Lmax / 8)) }, (_, j) => `<i class="gd-tick" data-j="${j + 1}"></i>`).join('')}</div>
    <div class="ck-abs gd-bar" id="gd-bar-${i}">${where[i] === 'inside' && b.label ? `<span class="ck-type gd-in" style="left:${x0}px;font-size:${ls.toFixed(1)}px">${e(b.label)}</span>` : ''}</div>
    <div class="ck-abs gd-front" id="gd-pct-${i}" style="font-size:${vs.toFixed(1)}px"><span class="ck-type" data-roll id="gd-pv-${i}">${e(b.shown)}</span></div>
    ${where[i] === 'after' && b.label ? `<div class="ck-abs gd-front" id="gd-tail-${i}" style="font-size:${ls.toFixed(1)}px"><span class="ck-type gd-name">${e(b.label)}</span></div>` : ''}
  </div>`).join('')}
  ${tag ? `<div class="ck-abs gd-delta" id="gd-delta" style="left:${tagX.toFixed(1)}px;top:${tagY.toFixed(1)}px;width:${tagW.toFixed(1)}px;height:${tagH.toFixed(1)}px;font-size:${tag.size}px"><i></i><span class="ck-type">${tag.rows.map(r => `<span class="ck-row">${e(r)}</span>`).join('')}</span></div>` : ''}
</div>`,
    css: `${cutCSS}
.gd-root{background:var(--dark);transform-origin:50% 60%}
.gd-bg{inset:0}
.gd-dim{inset:0;background:${P ? `linear-gradient(180deg,rgb(5 7 9/.8),rgb(5 7 9/.34) ${tall ? 17 : 14}%,transparent ${tall ? 27 : 24}%,transparent 48%,rgb(5 7 9/.72) ${((G.top - 10) / H * 100).toFixed(0)}%,rgb(5 7 9/.22))` : `linear-gradient(90deg,rgb(5 7 9/.84),rgb(5 7 9/.6) 32%,transparent 58%)`}}
.gd-kicker{margin:0;color:#fff;line-height:1;white-space:nowrap}
.gd-over{display:flex;align-items:center;color:#fff}.gd-over .ck-type{line-height:1;white-space:nowrap}
.gd-rail{left:-4px;width:${W + 8}px;color:var(--ink)}
.gd-floor{inset:0;overflow:hidden;background:color-mix(in srgb,var(--surface) 90%,transparent);box-shadow:0 26px 44px -18px rgb(0 0 0/.6)}
.gd-tick{position:absolute;left:4px;top:0;bottom:0;width:3px;background:color-mix(in srgb,var(--ink) 15%,transparent)}
.gd-bar{left:4px;top:0;width:${W}px;height:100%;background:color-mix(in srgb,var(--ink) 38%,var(--surface));color:var(--ink)}
.is-lead .gd-bar{background:var(--accent);color:var(--accent-ink)}
.gd-in{position:absolute;top:0;height:100%;display:flex;align-items:center;line-height:1;white-space:nowrap}
.gd-front{left:4px;top:0;height:100%;display:flex;align-items:center}.gd-front .ck-type{line-height:1;white-space:nowrap}
.gd-delta{display:grid;place-items:center;text-align:center;color:var(--surface);transform-origin:50% 50%}
.gd-delta i{position:absolute;inset:0;background:var(--ink);transform:skewX(-8deg)}.gd-delta .ck-type{position:relative;line-height:1;margin-top:-.05em}
`,
    js: cutJS(6.2, `
const K=CUT.keyed,TAN=${TAN.toFixed(5)},n=${n},hi=${hi},pct=${JSON.stringify(bars.map(b => b.pct))},Lmax=${Lmax.toFixed(1)},rh=${rh},pad=${pad.toFixed(1)};
// The race runs in real values. Both bars always share one scale, and that scale shrinks while the leader pulls away.
const run=t=>K([[${start},0],[${end},1,'io']],t),reach=u=>Math.pow(u,.56);
const worth=(i,t)=>{const v=hi*run(t),lo=pct[i];if(lo>=hi)return v;if(!lo||!v)return 0;const p=Math.max(5,Math.log(.01)/Math.log(lo/hi)),q=x=>x/Math.pow(1+Math.pow(x/lo,p),1/p);return t>=${end}?lo:Math.min(lo,q(v)*lo/q(hi))};
const px=(i,t)=>{const u=run(t);return u<=0?0:Lmax*reach(u)*worth(i,t)/(hi*u)};
const tip=(L,h)=>L<=0?'polygon(0 0,0 0,0 0)':'polygon(0 0,'+(L+h/2*TAN).toFixed(1)+'px 0,'+(L-h/2*TAN).toFixed(1)+'px 100%,0 100%)';
const fmt=${JSON.stringify(bars.map(b => (b.num ? b.num : null)))},shown=${JSON.stringify(bars.map(b => b.shown))};
const say=(i,t)=>{const f=fmt[i];if(!f||t>=${end}||!pct[i])return shown[i];let s=(f.n*worth(i,t)/pct[i]).toFixed(f.dec);if(f.sep)s=s.replace(/\\B(?=(\\d{3})+(?!\\d))/g,',');return f.pre+s+f.post};
for(let i=0;i<n;i++){const a=.5+i*.13,side=i?1:-1;
 add('#gd-row-'+i,{x:[[a,side*${W + 40}],[a+.5,0,'out']],o:[[a-.01,0],[a,1,'hold']],dx:i===${slow}?hit(${stamp},7,7,10):0});
 add('#gd-bar-'+i,{each(el,t){el.style.clipPath=tip(px(i,t),rh)}});
 add('#gd-pct-'+i,{x:t=>Math.max(px(i,t)+pad,${(x0 * .6).toFixed(0)}),o:[[${start - .14},0],[${start},1,'lin']]});
 add('#gd-pv-'+i,{text:t=>say(i,t)});
}
${bars.map((b, i) => (where[i] === 'above' ? `add('#gd-lbl-${i}',{wipe:[[${(.78 + i * .13).toFixed(2)},0],[${(1.2 + i * .13).toFixed(2)},1.02,'soft']]});` : where[i] === 'after' ? `add('#gd-tail-${i}',{x:t=>px(${i},t)+pad+${(vw[i] + vs * .2).toFixed(1)},o:[[${start},0],[${start + .16},1,'lin']]});` : '')).join('\n')}
// Lines on the floor belong to the scale, so they stream past while it shrinks.
add('.gd-tick',el=>{const j=+el.dataset.j;return {x:t=>{const u=Math.max(.004,run(t));return Math.min(${W + 60},j*Lmax/8*reach(u)/u)},k:-8,o:[[${end - .3},1],[${end + .4},.45,'soft']]}});
rise('.gd-kw',.2,{gap:.075,dur:.6});
add('#gd-dim',{o:[[.05,0],[.8,1,'soft']]});
add('#gd-bg',{x:[[0,${from.toFixed(1)}],[.95,0,'soft']],shutter:.5});
add('#gd-lean',{s:[[0,1],[${start},1.012,'lin'],[${end},1.035,'io'],[${stamp},1.038,'lin'],[${stamp + .16},1.075,'out'],[6.2,1.1,'lin']],shutter:0});
${tag ? `add('#gd-delta',{s:[[${stamp - .17},2.3],[${stamp},1,'drop']],o:[[${stamp - .18},0],[${stamp - .17},1,'hold']],r:[[${stamp - .17},-15],[${stamp},-3.4,'drop']],ds:hit(${stamp},-.06,6,10)});` : ''}
const thud=hit(${stamp},${tag ? 9 : 0},7,9);
add('#gd-world',{s:t=>1+.016*t/6.2+Math.abs(thud(t))*2.3/${H},dy:thud,shutter:0});
`),
  };
}

export const inputs = {
  "required": [
    "kicker",
    "deltaBadge",
    "bars"
  ],
  "copyFields": [],
  "extra": [],
  "limits": {
    "bars": [
      1,
      2
    ]
  },
  "source": "presenter",
  "cutout": false,
  "imageSlots": [],
  "requiredImages": [],
  "optionalImages": [],
  "guidance": null
};

const stockDefaults=defaults;

// Stable art direction for this shot. Camera timing, copy and media remain editable.
export const design = {
  "role": "sequence",
  "base": "dots",
  "alternate": "linen",
  "frame": "rail",
  "id": 118,
  "portrait": "native",
  "anchor": "gd-root",
  "media": true,
  "light": {
    "wide": "e",
    "tall": "s",
    "cue": 0.62,
    "span": 5.02,
    "action": "speaker makes space for the comparison"
  },
  "note": "Two tracks cross the frame in front of the speaker's chest and race on one shared scale. Both run together, the smaller value stops, the larger keeps going and the scale stretches with it. The figure rides the front end of its bar. Stamp the supplied difference into the gap last. Never give the shorter bar a false minimum.",
  "css": "",
  "tallCSS": "",
  "set": "grid",
  "imageSlots": []
};
