import {emptyCopy} from '../content.mjs';
// #160 Year Pill Era Ruler: the year stands across the whole sky and rolls like an odometer while a ruler of years runs under one fixed mark. Both brake together. Then the ruler draws back to the full era, and the caption comes in without a sound.
import { cutCSS, cutJS, setType, typeRows, widthOf, takeTag, place, esc } from './_cut-kit.mjs';

export const meta = {
  slug: 'bs-motion-aerial-year-pill-stamp',
  name: 'Year Pill Era Ruler',
  category: 'overlay',
  duration: 6.0,
  defaultStyle: 'pitch-neon-lime',
  needsPresenter: true,
};

export const defaults = {
  startYear: 2004,
  targetYear: 2011,
  yearSuffix: '',
  coordTag: '34.6°N · 135.2°E',
  archiveTag: 'ARCHIVE',
  spanStart: '2000',
  spanEnd: '2030',
  caption: 'The sea bridge opens',
};

export default function build({ data: raw = {}, esc: e = esc, media, poster, mediaSize, focus, width: W = 1920, height: H = 1080, portrait, safe }) {
  const authored = arguments[0].authored, defaults = authored ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) };
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5;
  const S = safe || (P ? { top: 168, bottom: 380, side: 56 } : { top: 68, bottom: 168, side: 80 });
  const yr = (v, f) => (v !== '' && v != null && Number.isFinite(Number(v)) ? Math.round(Number(v)) : f);
  const y0 = yr(d.startYear, stockDefaults.startYear), y1 = yr(d.targetYear, y0), suffix = String(d.yearSuffix ?? ''), str = k => String(d[k] ?? '').trim();
  const s0txt = str('spanStart'), s1txt = str('spanEnd'), s0 = s0txt === '' ? NaN : Number(s0txt), s1 = s1txt === '' ? NaN : Number(s1txt), era = Number.isFinite(s0) && Number.isFinite(s1) && s1 > s0;
  const coord = str('coordTag'), arch = str('archiveTag'), cap = str('caption');

  // Ruler along the top edge, the year right under it, the picture below.
  const side = P ? 48 : 70, labF = P ? 56 : 58, rulerY = P ? (tall ? 276 : 132) : 130, markB = rulerY + (P ? 34 : 30);
  const places = Math.max(String(Math.abs(y0)).length, String(Math.abs(y1)).length), minus = y0 < 0 || y1 < 0, sufEm = suffix ? widthOf(suffix) * .4 + .04 : 0, em = places + (minus ? .7 : 0);
  const capTop = markB + (P ? 48 : 38), capH = P ? (tall ? 470 : 380) : slim ? 470 : 508;
  const F = Math.floor(Math.min(capH / .768, (W - side * 2) / (em * .47 + sufEm))), cell = Math.floor(Math.min(F * .6, (W - side * 2 - sufEm * F) / em)), yearW = cell * em + sufEm * F, yearL = (W - yearW) / 2, line = Math.round(F * 1.02), yearT = Math.round(capTop - F * .11);
  const yearB = capTop + F * .768;

  // The take is set lower than usual. Its own top edge, stretched and blurred, continues the sky behind the figure.
  const size = mediaSize || { width: 1920, height: 1080 }, drop = Math.round(P ? H * (tall ? .22 : .17) : H * .26);
  const scale = Math.max(W / size.width, (H - drop) / size.height) * 1.03, fw = size.width * scale, fh = size.height * scale, fx = authored ? focus?.x ?? .5 : P ? .55 : .5;
  const fl = Math.min(0, Math.max(W - fw, W / 2 - fw * fx)), film = `left:${fl.toFixed(1)}px;top:${drop}px;width:${fw.toFixed(1)}px;height:${fh.toFixed(1)}px;`;

  const tagF = Math.floor(Math.min(P ? 48 : 46, (W - side * 2 - 50) / Math.max(1, widthOf(coord) + widthOf(arch) + .2))), floor = H - S.bottom + (P ? -4 : 6), tagsW = (widthOf(coord) + widthOf(arch)) * tagF + 60, beside = !P && cap && widthOf(cap) * 90 + tagsW + side * 2 + 90 < W;
  const capOne = P ? setType(cap, { w: W - side * 2, max: 132, lines: 1 }) : null;
  const capT = capOne?.size >= 92 ? capOne : setType(cap, { w: beside ? W - side * 2 - tagsW - 90 : W - side * 2, h: P ? (tall ? 330 : 230) : beside ? 150 : 110, max: P ? 150 : 108, lines: P ? 2 : beside ? 1 : 1, lh: 1.04 });
  const capY = P ? yearB + (tall ? 56 : 40) : beside ? floor - capT.size * 1.08 * capT.rows.length : floor - capT.size * 1.08 * capT.rows.length - tagF * 1.35, tagY = floor - tagF * 1.12;

  // Every year between the two ends gets a tick. Long eras are thinned out so that no tick is lost in the next one.
  const T = v => +v.toFixed(3), js = v => JSON.stringify(v), mid = W / 2, go = .82, stop = 3.34, gap = Math.abs(y1 - y0) || 1;
  const lo = era ? s0 : Math.min(y0, y1), hi = era ? s1 : Math.max(y0, y1), grid = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find(v => (hi - lo) / v <= 160) || 2000;
  const seat = Math.max(lo, Math.min(hi, y1)), room = [seat > lo ? (mid - side - 40) / (seat - lo) : 1e9, hi > seat ? (mid - side - 40) / (hi - seat) : 1e9];
  const fit = era ? Math.min(...room) : 0, run = Math.max(Math.min(420, 3400 / gap), fit, 4), ticks = [];
  if (era) for (let y = Math.ceil(lo / grid) * grid; y <= hi; y += grid) ticks.push(y);
  const level = y => [1000, 500, 100, 50, 10, 5, 1].find(v => y % v === 0) || 1;
  return {
    duration: 6.0,
    noAutocentre: true,
    wrapContent: true,
    html: `
<div class="ck ys-stage"><div class="ck-abs ys-all" id="ys-all">
  <div class="ck-abs ys-cam" id="ys-cam">
    ${media || poster ? `<div class="ck-abs ys-sky">${takeTag({ src: media, poster, id: 'ys-air', css: `left:${fl.toFixed(0)}px;top:0;width:${fw.toFixed(0)}px;height:${fh.toFixed(0)}px;`, track: 1 })}</div><div class="ck-abs ys-film">${takeTag({ src: media, poster, id: 'ys-take', css: film })}</div>` : '<i class="ck-abs ys-none"></i>'}
  </div>
  <i class="ck-abs ys-shade"></i><i class="ck-abs ys-foot" id="ys-foot"></i>
  <div class="ck-abs ys-ruler" id="ys-ruler"><i class="ck-abs ys-base" id="ys-base"></i><i class="ck-abs ys-base is-past" id="ys-past"></i>
    ${ticks.map(y => `<i class="ck-abs ys-tick" data-y="${y}" data-l="${level(y)}"></i>`).join('')}
    ${ticks.filter(y => y !== lo && y !== hi).map(y => `<span class="ck-abs ck-type ys-lab" data-roll data-y="${y}" data-l="${level(y)}">${y}</span>`).join('')}
    ${s0txt ? `<span class="ck-abs ck-type ys-lab is-end" data-roll data-y="${lo}" data-end="0">${e(s0txt)}</span>` : ''}${s1txt ? `<span class="ck-abs ck-type ys-lab is-end" data-roll data-y="${hi}" data-end="1">${e(s1txt)}</span>` : ''}
  </div>
  <i class="ck-abs ys-mark" id="ys-mark"></i>
  <div class="ck-abs ys-year ck-reel" id="ys-year" aria-label="${e(String(y1) + suffix)}">
    ${minus ? `<b class="ck-abs ck-type" id="ys-minus" data-last="${y1 < 0 ? '-' : ''}" style="left:0">-</b>` : ''}
    ${Array.from({ length: places }, (_, i) => `<span class="ck-abs ys-wheel" data-p="${places - 1 - i}" data-last="${String(Math.abs(y1)).padStart(places, ' ')[i].trim()}" style="left:${((minus ? .7 : 0) + i) * cell}px"><span class="ck-type ck-strip ys-strip">${Array.from({ length: 11 }, (_, k) => `<b>${k % 10}</b>`).join('')}</span></span>`).join('')}
    ${suffix ? `<span class="ck-abs ck-type ys-suf" id="ys-suf" style="left:${(cell * em + F * .02).toFixed(0)}px">${e(suffix)}</span>` : ''}
  </div>
  ${cap ? `<h1 class="ck-abs ck-type ys-cap" id="ys-cap" style="left:${side}px;top:${capY.toFixed(0)}px;font-size:${capT.size}px">${typeRows(capT.rows, { cls: 'ys-w', e })}</h1>` : ''}
  ${coord || arch ? `<div class="ck-abs ck-type ys-tags" id="ys-tags" style="${beside ? `right:${side}px` : `left:${side}px${P ? `;right:${side}px;justify-content:space-between` : ''}`};top:${(beside ? tagY - capT.size * .1 : tagY).toFixed(0)}px">${arch ? `<span>${e(arch)}</span>` : ''}${coord ? `<span>${e(coord)}</span>` : ''}</div>` : ''}
</div></div>`,
    css: `${cutCSS}
.ys-stage{background:#07090c;color:#fff}.ys-all,.ys-cam{inset:0}
.ys-cam{transform-origin:50% 72%}
.ys-sky{left:-60px;right:-60px;top:-80px;height:${drop + 240}px;overflow:hidden;filter:blur(26px)}
.ys-sky .ck-take{transform-origin:0 0;transform:translateY(${drop + 180}px) scaleY(-7)}
.ys-film{left:0;top:0;width:${W}px;height:${H}px;-webkit-mask:linear-gradient(180deg,transparent ${drop + 4}px,#000 ${drop + 96}px);mask:linear-gradient(180deg,transparent ${drop + 4}px,#000 ${drop + 96}px)}
.ys-none{inset:0;background:linear-gradient(180deg,#0a0d11,color-mix(in srgb,var(--accent) 26%,#10151b) 78%,#090c10)}
.ys-shade{left:0;right:0;top:0;height:${Math.round(yearB + 90)}px;background:linear-gradient(180deg,rgb(4 7 11/.78),rgb(4 7 11/.34) 46%,transparent)}
.ys-foot{left:0;right:0;bottom:0;height:${P ? 1 : 460}px;background:linear-gradient(0deg,rgb(4 7 11/.74),rgb(4 7 11/.42) 46%,transparent)}
${P ? `.ys-foot{height:${H - Math.round(yearB) + 60}px;background:linear-gradient(180deg,transparent,rgb(4 7 11/.38) 10%,rgb(4 7 11/.22) 26%,transparent 46%,rgb(4 7 11/.5) ${tall ? 80 : 84}%,transparent)}` : ''}
.ys-ruler{left:0;top:0;width:${W}px;height:${rulerY + 20}px}
.ys-base{left:0;top:${rulerY}px;width:100px;height:6px;background:rgb(255 255 255/.55);transform-origin:0 0}.ys-base.is-past{background:var(--accent);height:10px;top:${rulerY - 2}px}
.ys-tick{left:-2.5px;top:${rulerY - 40}px;width:5px;height:40px;background:#fff;transform-origin:50% 100%}
.ys-lab{left:0;top:${rulerY - 52 - labF}px;font-size:${labF}px;line-height:1;white-space:nowrap}
.ys-mark{left:${mid - 8}px;top:0;width:16px;height:${markB}px;background:var(--accent);transform-origin:50% 0}
.ys-year{display:block;left:${yearL.toFixed(0)}px;top:${yearT}px;width:${yearW.toFixed(0)}px;height:${line}px;font-size:${F}px;line-height:${line}px}
.ys-wheel{top:0;width:${cell}px;height:${line}px;overflow:hidden;-webkit-mask:linear-gradient(transparent,#000 7%,#000 95%,transparent);mask:linear-gradient(transparent,#000 7%,#000 95%,transparent)}
.ys-strip{display:block;line-height:${line}px}.ys-strip b{display:block;height:${line}px;text-align:center;font-weight:400;margin:0 -20%}
.ys-suf{top:${(F * .87 - F * .4 * .87).toFixed(0)}px;font-size:${(F * .4).toFixed(0)}px;line-height:1}
.ys-cap{margin:0;white-space:nowrap}
.ys-tags{display:flex;gap:46px;font-size:${tagF}px;white-space:nowrap}
`,
    js: cutJS(6, `
const K=CUT.keyed,y0=${y0},y1=${y1},go=${go},stop=${stop},mid=${mid},ring=hit(stop,${T(Math.min(.16, gap * .02) * (y1 >= y0 ? 1 : -1))},3.6,6);
// One value drives the wheels and the ruler: it speeds up, runs, and brakes hard.
const ran=t=>{const u=Math.max(0,Math.min(1,(t-go)/(stop-go))),a=.3,b=.2,v=1/(1-a/2-b/2);return u<a?v*u*u/(2*a):u<1-b?v*(u-a/2):1-v*(1-u)*(1-u)/(2*b);};
const year=t=>t>=stop+.9?y1:y0===y1?y1:y0+(y1-y0)*ran(t)+ring(t);
const turn=(v,p)=>{const q=Math.abs(v)/10**p;if(!p)return q;const low=q-Math.floor(q),step=10**-p;return Math.floor(q+1e-9)+Math.max(0,(low-(1-step))/step);};
add('.ys-wheel',(el)=>{const p=+el.dataset.p,i=${places - 1}-p,strip=el.firstElementChild,line=${line},spin=t=>K([[.06+i*.07,-1.4],[.62+i*.09,0,'out']],t),pos=t=>{const v=((turn(year(t),p)%10)+10)%10;return t>=stop+.9?(el.dataset.last===''?0:+el.dataset.last):v;};
 add(strip,{y:t=>-pos(t)*line-spin(t)*line,shutter:0,mb:t=>{const a=pos(t+.01)-pos(t-.01);return [0,Math.min(60,Math.abs((Math.abs(a)>5?0:a)+spin(t+.01)-spin(t-.01))*line/3)];}});
 return {o:t=>t<.06+i*.07||(p>0&&Math.abs(year(t))<10**p-.5)?0:1};});
add('#ys-year',{y:hit(stop,16,5,7),s:[[.1,1.05],[go,1,'soft'],[stop,1.012,'lin'],[stop+.5,1,'soft'],[6,1.012,'lin']],shutter:.4});
${suffix ? `add('#ys-suf',{o:[[.5,0],[.7,1,'lin']]});` : ''}${minus ? `add('#ys-minus',{o:t=>year(t)<-.5?1:0});` : ''}
// The ruler. Labels appear when their neighbours are far enough apart, so it can be read at every zoom.
const px=t=>K([[0,${T(run * 1.5)}],[go,${T(run)},'soft'],[stop+.3,${T(run)}],[stop+1.02,${T(fit || run)},'io']],t),lo=${lo},hi=${hi},at=(y,t)=>mid+(y-year(t))*px(t),slide=t=>K([[.04,${W + 200}],[.6,0,'out']],t);
${era ? `add('.ys-tick',(el)=>{const y=+el.dataset.y,l=+el.dataset.l,size=t=>Math.min(1,.42+.2*Math.log10(l*px(t)/16+1));return {x:t=>at(y,t)+slide(t),sy:size,shutter:.6,o:t=>{const x=at(y,t)+slide(t);return x<-40||x>${W + 40}?0:Math.max(0,Math.min(1,(l*px(t)-7)/6))*.9;}};});
add('.ys-lab',(el)=>{const y=+el.dataset.y,l=+el.dataset.l||1,end=el.dataset.end,w=el.offsetWidth;return {x:t=>at(y,t)+slide(t)-w/2,shutter:.6,o:t=>{const x=at(y,t)+slide(t),p=px(t);if(x<-200||x>${W + 200})return 0;if(end!==undefined)return 1;const far=Math.min((y-lo)*p,(hi-y)*p);return Math.max(0,Math.min(1,(l*p-${T(labF * 2.6)})/50))*Math.max(0,Math.min(1,(far-${T(labF * 2.4)})/40))*Math.max(0,Math.min(1,t<stop+.5?1:(Math.abs(x-mid)-${T(labF * 1.5)})/30));}};});
const from=t=>Math.max(-60,at(lo,t)+slide(t)),upto=(v,t)=>Math.max(from(t),Math.min(${W + 60},v));
add('#ys-base',{x:from,sx:t=>(upto(at(hi,t)+slide(t),t)-from(t))/100,shutter:0});
add('#ys-past',{x:from,sx:t=>(upto(Math.min(at(hi,t),mid),t)-from(t))/100,o:[[stop+.02,0],[stop+.2,1,'lin']],shutter:0});` : `add('#ys-base',{x:0,sx:${W / 100},shutter:0});add('#ys-past',{x:0,sx:[[.2,0],[stop,${mid / 100},'soft']],shutter:0});
add('.ys-lab',(el)=>{const w=el.offsetWidth;return {x:el.dataset.end==='0'?${side}:${W - side}-w,o:[[.4,0],[.6,1,'lin']]};});`}
// The mark drops in, holds, and bites when the year stops.
add('#ys-mark',{sy:[[.3,0],[.62,1,'over'],[stop-.05,1],[stop+.05,1.16,'out'],[stop+.4,1,'soft']],sx:[[stop-.05,1],[stop+.05,1.7,'out'],[stop+.5,1,'soft']],shutter:0});
add('#ys-cam',{s:[[0,1.1],[go,1.05,'out'],[stop,1.075,'lin'],[stop+.5,1.03,'soft'],[6,1.055,'lin']],dy:hit(stop,-10,5,7),shutter:.4});
add('#ys-all',{dx:hit(stop,${P ? -8 : -12},6,8),s:1.012,shutter:0});
add('#ys-foot',{o:[[${P ? 'stop+.2' : .2},0],[${P ? 'stop+.8' : .8},1,'soft']]});
${coord || arch ? `add('#ys-tags',{o:[[.7,0],[1.2,1,'lin']]});` : ''}
${cap ? `add('.ys-w',(el,i)=>({o:[[stop+.44+i*.13,0],[stop+1.1+i*.13,1,'soft']],x:[[stop+.44+i*.13,26],[stop+1.24+i*.13,0,'out']],blur:[[stop+.44+i*.13,9],[stop+1+i*.13,0,'soft']],shutter:0}));` : ''}
`),
  };
}

export const inputs = {
  "required": [
    "startYear",
    "targetYear",
    "coordTag",
    "archiveTag",
    "spanStart",
    "spanEnd",
    "caption"
  ],
  "copyFields": [],
  "extra": [],
  "limits": {},
  "source": "take",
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
  "frame": "canvas",
  "id": 160,
  "portrait": "native",
  "anchor": "ys-coord",
  "media": false,
  "light": {
    "wide": "e",
    "tall": "e",
    "cue": 0.58,
    "span": 4.86,
    "action": "target year reaches the notch"
  },
  "note": "Set the year across the whole sky and roll it with one value that also drives the ruler. Brake both hard under the fixed mark, then draw the ruler back until the full era is in frame. The caption stays quiet: no strike, only a slow arrival.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "imageSlots": [],
  "clipOpen": {}
};
