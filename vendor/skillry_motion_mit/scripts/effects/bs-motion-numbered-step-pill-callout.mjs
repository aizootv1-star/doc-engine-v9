import {emptyCopy} from '../content.mjs';
// #072 Numbered Step Pill: a frame-high step number stands on the progress rule. It rolls over, the take cuts closer on the landing, then the line comes up out of the rule and lifts the number into its seat.
import { cutCSS, cutJS, setType, typeRows, widthOf, takeTag, place, faceOf, TAN, esc } from './_cut-kit.mjs';

export const meta = {
  slug: 'bs-motion-numbered-step-pill-callout',
  name: 'Numbered Step Pill',
  category: 'flow',
  duration: 6.4,
  defaultStyle: 'pitch-neon-lime',
  needsPresenter: true,
};

export const defaults = {
  stepNum: '02',
  calloutText: 'Refine the visuals',
  subTag: 'NEXT STEP',
  totalSteps: 4,
};

// Smiley Sans figures. Left bearing per digit, for optical alignment.
const CELL = .486;
const ADV = [.49, .286, .416, .432, .444, .432, .475, .389, .469, .475], LSB = [.046, .063, -.004, .007, -.004, .007, .044, .049, .027, .041];

export default function build({ data: raw = {}, media, poster, mediaSize, focus, esc: e = esc, width: W = 1920, height: H = 1080, portrait, safe }) {
  const defaults = arguments[0].authored ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) };
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5;
  const S = safe || (P ? { top: 168, bottom: 380, side: 56 } : { top: 68, bottom: 168, side: 80 });

  // Ink of the number inside a one-em line. Full-width characters are taller than the figures.
  const cur = String(d.stepNum ?? defaults.stepNum).trim().slice(0, 4) || defaults.stepNum;
  const full = /[^\x00-\x7f]/, INK_T = full.test(cur) ? -.03 : .092, INK_H = full.test(cur) ? .985 : .808;
  const m = cur.match(/^(\D*)(\d+)(\D*)$/), n = m ? parseInt(m[2], 10) : 0;
  const prev = m && n > 1 ? `${m[1]}${String(n - 1).padStart(m[2].length, '0')}${m[3]}` : '';
  const total = Math.max(0, parseInt(d.totalSteps ?? defaults.totalSteps, 10) || 0), showBar = n >= 1 && total >= n && total <= 24;
  const kick = d.subTag === undefined ? defaults.subTag : String(d.subTag), call = String(d.calloutText || defaults.calloutText);

  // Two framings of one take: the open shot, and the closer one it cuts to when the number lands.
  const size = mediaSize || { width: 1920, height: 1080 }, up = size.height > size.width, f = faceOf(focus, size);
  const A = place(size, W, H, f, P ? { x: .5, y: tall ? .36 : .285, zoom: tall ? 1.16 : 1.02 } : { x: slim ? .67 : .59, y: .34, zoom: up ? 1 : slim ? 1.02 : 1.15 });
  const B = place(size, W, H, f, P ? { x: .5, y: tall ? .3 : .255, zoom: tall ? 1.4 : 1.12 } : { x: slim ? .71 : .67, y: .36, zoom: up ? 1.12 : slim ? 1.36 : 1.55 });
  const k = A.w / B.w;

  // Everything stands on one rule. The number starts as tall as the space above it.
  const rule = H - S.bottom - (P ? 6 : 2), side = S.side, thick = P ? 14 : 13;
  const tag = kick ? setType(kick, { w: P ? W * .62 : W * .4, max: P ? 52 : 54, lines: 1 }).size : 0, tagH = tag ? tag * 1.41 : 0, tagGap = tag ? (P ? 26 : 30) : 0;
  const roof = (P ? (tall ? 936 : 676) : 58) + tagH + tagGap;
  const chars = Array.from(cur), was = Array.from(prev), em = chars.map(c => /\d/.test(c) ? CELL : widthOf(c) + .02), wide = em.reduce((a, b) => a + b, 0);
  const big = Math.min(rule - roof, (P ? W - side * 2 : W * .465) / wide * INK_H), fs = big / INK_H, seatTop = rule - big;
  const firstD = /\d/.test(chars[0]) ? +chars[0] : -1, nudge = firstD < 0 ? 0 : (CELL - ADV[firstD]) / 2 + LSB[firstD];
  // The line. Descenders get their own room above the rule.
  const line = setType(call, { w: W - side * 2 - (P ? 0 : 20), h: P ? (tall ? 292 : 240) : 296, max: P ? 210 : 264, lines: 2, lh: .98 });
  const drop = /[gjpqy,;()@]|[^\x00-\x7f]/.test(line.rows[line.rows.length - 1] || '') ? .27 : .13;
  const lead = line.size * .98, lineH = lead * (line.rows.length - 1) + line.size * ((full.test(line.rows[0] || '') ? .92 : .8) + drop), air = P ? 34 : 40;
  const small = Math.min(big, rule - lineH - air - roof), q = small / big, lift = (rule - lineH - air - small) - seatTop;
  const base = i => rule - line.size * drop - lead * (line.rows.length - 1 - i);
  const words = []; line.rows.forEach((r, i) => { const count = (typeRows([r]).match(/data-word/g) || []).length; for (let j = 0; j < count; j++) words.push(+(rule - base(i) + line.size * .97).toFixed(1)); });

  const go = prev ? 1.62 : .74, land = +(go + .54).toFixed(2), push = +(land + (prev ? 1.4 : 1.7)).toFixed(2), seat = +(push + .54).toFixed(2), pace = Math.min(.17, .8 / Math.max(1, words.length));
  const travel = P ? big * 1.16 : rule + 24;
  const seg = (cls, id) => `<div class="ck-abs ns-segs ${cls}" id="${id}">${Array.from({ length: showBar ? total : 1 }, () => '<i></i>').join('')}</div>`;
  const glyph = (c, i, kind) => `<span class="ns-g is-${kind}" data-i="${i}">${e(c)}</span>`;

  return {
    duration: 6.4,
    noAutocentre: true,
    wrapContent: true,
    html: `
<div class="ck nsp-root">
  <div class="ck-abs ns-shake" id="ns-shake">
    <div class="ck-abs ns-cam" id="ns-cam" style="width:${W}px;height:${H}px"><div class="ck-abs ns-in" id="ns-in" style="transform-origin:${B.faceX.toFixed(0)}px ${B.faceY.toFixed(0)}px">${media || poster ? takeTag({ src: media, poster, id: 'nsp-pres', css: B.css }) : '<i class="ns-none"></i>'}</div></div>
  </div>
  <i class="ck-shade ns-side" id="ns-side"></i><i class="ck-shade ns-foot" id="ns-foot"></i>
  <div class="ck-abs ns-well" style="height:${rule}px">
    <div class="ck-abs ns-gate"><div class="ck-abs ck-type ns-num" id="ns-num" data-roll style="left:${(side - nudge * fs).toFixed(1)}px;top:${(seatTop - INK_T * fs).toFixed(1)}px;font-size:${fs.toFixed(1)}px;transform-origin:${(nudge * fs).toFixed(1)}px ${(INK_T * fs).toFixed(1)}px">${chars.map((c, i) => `<span class="ns-cell" style="width:${(em[i] * fs).toFixed(1)}px">${prev && was[i] !== c ? glyph(was[i], i, 'was') + glyph(c, i, 'now') : glyph(c, i, 'keep')}</span>`).join('')}</div></div>
    <h1 class="ck-type ns-line" style="font-size:${line.size}px">${line.rows.map((r, i) => `<span class="ck-abs ns-row" style="left:${side - 4}px;top:${(base(i) - line.size * .87).toFixed(1)}px">${typeRows([r], { cls: 'ns-w', e })}</span>`).join('')}</h1>
  </div>
  ${kick ? `<span class="ck-abs ck-tag ns-tag" id="ns-tag" style="left:${side + 6}px;top:${(seatTop - tagGap - tagH).toFixed(1)}px;font-size:${tag}px">${e(kick)}</span>` : ''}
  <div class="ck-abs ns-rule" id="ns-rule" style="top:${rule}px;height:${thick}px">${seg('is-todo', 'ns-todo')}${showBar ? seg('is-done', 'ns-done') : ''}</div>
</div>`,
    css: `${cutCSS}
.nsp-root{background:var(--dark)}
.ns-shake,.ns-in{inset:0}.ns-cam{left:0;top:0;transform-origin:0 0}
.ns-none{position:absolute;inset:0;background:radial-gradient(60% 70% at 70% 36%,color-mix(in srgb,var(--accent) 14%,var(--dark)),var(--dark))}
.ns-side{inset:0;background:${P ? `linear-gradient(180deg,rgb(5 7 9/.1) 34%,rgb(5 7 9/.52) ${(seatTop / H * 100).toFixed(0)}%,rgb(5 7 9/.72) 84%)` : 'linear-gradient(90deg,rgb(5 7 9/.8),rgb(5 7 9/.52) 34%,rgb(5 7 9/.06) 62%)'}}
.ns-foot{left:0;right:0;bottom:0;height:${P ? 40 : 56}%;background:linear-gradient(180deg,transparent,rgb(5 7 9/.6) 46%,rgb(5 7 9/.8))}
.ns-well{left:0;top:0;width:100%;overflow:hidden}
.ns-gate{left:0;top:0;width:100%;height:100%;${P ? `clip-path:inset(${(seatTop - big * .05).toFixed(0)}px 0 0 0)` : ''}}
.ns-num{display:flex;line-height:1;color:#fff;white-space:nowrap}
.ns-cell{position:relative;display:block;height:1em}
.ns-g{position:absolute;left:-10%;right:-10%;top:0;text-align:center}
.ns-line{margin:0;color:#fff;font-weight:400}.ns-row{line-height:1;white-space:nowrap}.ns-row .ck-row{line-height:1}.ns-row .ck-win{clip-path:none}
.ns-tag{line-height:1.04;white-space:nowrap}
.ns-rule{left:0;right:0}
.ns-segs{inset:0;display:flex;gap:9px}.ns-segs i{flex:1;background:rgb(255 255 255/.36)}
.ns-segs.is-done i{background:var(--accent)}
`,
    js: cutJS(6.4, `
const far=${travel.toFixed(1)},lean=${TAN.toFixed(5)},K=CUT.keyed;
// Open shot, then a hard cut to the closer framing on the frame the number lands.
add('#ns-cam',{x:[[0,${(A.l - B.l * k).toFixed(1)}],[${land},0,'hold']],y:[[0,${(A.t - B.t * k).toFixed(1)}],[${land},0,'hold']],s:[[0,${k.toFixed(5)}],[${land},1,'hold']],shutter:0});
add('#ns-in',{s:[[0,1.07],[.9,1,'out'],[${land - .01},1.02,'lin'],[${land},1.055,'hold'],[${(land + .5).toFixed(2)},1,'out'],[${push},1.012,'lin'],[${seat},1.045,'io'],[6.4,1.075,'lin']],shutter:0});
add('#ns-shake',{y:hit(${land},9,7,9),x:0,shutter:0});
add('#ns-side',{o:[[0,0],[.7,1,'soft']]});
add('#ns-foot',{o:[[0,.35],[${push},.35],[${seat},1,'soft']]});
// Figures travel along the slant of the lettering, out of the rule and off the top.
const slide=y=>({y,x:t=>-K(y,t)*lean});
add('.ns-g',(el)=>{const i=+el.dataset.i,late=(${chars.length - 1}-i)*.06;
 if(el.classList.contains('is-was'))return {...slide([[.12+i*.07,far],[.68+i*.07,0,'out'],[${(go - .2).toFixed(2)}+late,0],[${go}+late,far*.03,'soft'],[${land}+late,-far*1.32,'whip']]),o:[[${land}+late+.02,1],[${land}+late+.03,0,'hold']]};
 if(el.classList.contains('is-now'))return {...slide([[${go}+late,far],[${land}+late,0,'whip']]),o:[[${go}+late-.01,0],[${go}+late,1,'hold']]};
 return slide(${prev ? `[[.12+i*.07,far],[.68+i*.07,0,'out']]` : `[[${go}+i*.05,far],[${land}+i*.05,0,'whip']]`});});
${kick ? `add('#ns-tag',{wipe:[[${prev ? .86 : .3},0],[${prev ? 1.2 : .62},1,'soft']],y:[[${push},0],[${seat},${lift.toFixed(1)},'io']]});` : ''}
// The rule carries the same move as the roll and stops on its fraction.
add('#ns-todo',{each(el,t){el.style.clipPath='inset(0 '+(100-100*K([[.04,0],[.74,1,'soft']],t)).toFixed(3)+'% 0 0)';}});
${showBar ? `add('#ns-done',{each(el,t){el.style.clipPath='inset(0 '+(100-100*K([[.3,0],[.92,${prev ? ((n - 1) / total).toFixed(5) : 0},'soft'],[${go},${prev ? ((n - 1) / total).toFixed(5) : 0}],[${land},${(n / total).toFixed(5)},'whip']],t)).toFixed(3)+'% 0 0)';}});` : ''}
add('#ns-rule',{y:sum(hit(${land},10,7,9),hit(${seat - .12},5,7,11)),shutter:0});
// One curve lifts the line out of the rule and the number off it, so they stay in contact.
add('#ns-num',{y:[[${push},0],[${seat},${lift.toFixed(1)},'io']],s:[[${push},1],[${seat},${q.toFixed(5)},'io']],dy:hit(${land},-12,6,9)});
const deep=${JSON.stringify(words)};
add('.ns-w',(el,i)=>{const a=${push}+i*${pace.toFixed(3)},b=a+${(seat - push).toFixed(2)};return {y:[[a,deep[i]],[b,0,'io']],x:[[a,-deep[i]*lean],[b,0,'io']],o:[[a-.01,0],[a,1,'hold']]};});
`),
  };
}

export const inputs = {
  "required": [
    "stepNum",
    "calloutText",
    "subTag",
    "totalSteps"
  ],
  "copyFields": [],
  "extra": [],
  "limits": {},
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
  "id": 72,
  "portrait": "native",
  "anchor": "nsp-root",
  "media": true,
  "light": {
    "wide": "e",
    "tall": "s",
    "cue": 0.32,
    "span": 5.18,
    "action": "progress reaches the checked step"
  },
  "note": "The number is the event. It stands on the progress rule at nearly full frame height, rolls over along the slant of the lettering, and the take cuts closer on the frame it lands. The rule moves with the roll and stops on the true fraction. Then the line rises out of the rule and lifts the number into its final seat. The first step has no earlier number, so it arrives once and does not roll. Above twenty-four steps the fraction is left out.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "imageSlots": [],
  "clipOpen": {}
};
